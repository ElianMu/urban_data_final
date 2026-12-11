# %% [markdown]
# # Can City Data Reflect Real Walking? — a STROLLANE proof of concept for Manhattan
# **PLA6619 Urban Data · Term Project · Yizhang Mu (ym3178)**
#
# STROLLANE (my capstone) scores every Manhattan street from NYC open data and recommends walking
# routes. This notebook is the proof of concept the instructor approved: Manhattan only, and graded
# on **data extraction, cleaning and analysis**. It asks whether the city data behind those scores
# matches what people actually do on the street.
#
# **Research question.** Can NYC city data reflect how people really walk on a street?
#
# **Main hypothesis.** Partly: data on what is *built* can; data on what is only *listed* cannot.
#
# | Hypothesis | City data (predictor) | STROLLANE quality it feeds | Test |
# |---|---|---|---|
# | **H1 · Built.** Subway entrances track how many people walk on a street. | MTA subway entrances that allow entry, within 400 m | Transit Connectivity | Spearman ρ vs DOT pedestrian counts, n = 36 |
# | **H2 · Listed.** Mapped shops and venues do not. | OpenStreetMap places within 150 m (number × variety) | Urban Vibrancy | same |
#
# **Ground truth.** NYC DOT Bi-Annual Pedestrian Counts: people counted by hand at 36 Manhattan
# sites. They are the only observed footfall in the pipeline and are never used in any score, so they
# can test the scores without circularity.
#
# **What "real walking" means here.** How many people walk on the street (people per hour). It is
# not how the walk feels: no open dataset records that street by street. This limit is stated again
# in §6.
#
# **To run:** the street scores come from the STROLLANE pipeline (github.com/ElianMu/strollane). Set
# `STROLLANE_SRC` to the `src/` folder of a clone; the two raw tables this notebook cleans itself are
# saved in `data/external/`.

# %%
import json, os, pathlib, urllib.request
import numpy as np
import pandas as pd
import geopandas as gpd
import shapely
from shapely.geometry import shape
from scipy import stats
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
import matplotlib.ticker

HERE = pathlib.Path.cwd()
REPO = HERE if (HERE / 'web').exists() else HERE.parent           # works from repo root or analysis/
SRC = pathlib.Path(os.environ.get('STROLLANE_SRC', REPO.parent / 'strollane-live' / 'src'))
EXT = REPO / 'data' / 'external'; FIG = REPO / 'figures'
FIG.mkdir(exist_ok=True)
M = 'EPSG:32618'                                                  # UTM 18N: distances in metres
PINK, GREY, INK = '#e8507a', '#b9b9b9', '#222222'
rng = np.random.default_rng(6619)                                 # fixed seed: permutation / bootstrap are reproducible
print('STROLLANE source folder found:', (SRC / 'data/dimensions/manhattan/segments.geojson').exists())

# %% [markdown]
# ## 1. Extraction
# Three inputs, each cited with its retrieval date:
#
# | Source | Publisher | ID / URL | Retrieved | Used for |
# |---|---|---|---|---|
# | Bi-Annual Pedestrian Counts | NYC DOT | data.cityofnewyork.us/d/cqsj-cfgu | 2026-11-10 | ground truth |
# | Subway Entrances and Exits: 2024 | MTA | data.ny.gov/d/i9wp-a4ja | 2026-12-10 (re-downloaded here) | H1 |
# | STROLLANE street segments, indicators and 12 qualities | built from NYC LION, OpenStreetMap and 15 more sources | manifest below | build manifest | H2, street geometry |
#
# **1a. Street segments.** 10,533 Manhattan segments (NYC LION centrelines without highways, ramps,
# bridges and ferry lines) with the raw indicators the pipeline computed.

# %%
seg = json.load(open(SRC / 'data/dimensions/manhattan/segments.geojson'))
ind = json.load(open(SRC / 'data/dimensions/manhattan/indicators.json'))
manifest = json.load(open(SRC / 'data/dimensions/manhattan/manifest.json'))
streets = gpd.GeoDataFrame([f['properties'] for f in seg['features']],
                           geometry=[shape(f['geometry']) for f in seg['features']], crs='EPSG:4326').to_crs(M)
raw = pd.DataFrame(ind['raw']); raw['id'] = ind['ids']
streets = streets.merge(raw[['id', 'sub_n', 'vibr_idx', 'ped_flow_observed']], on='id', how='left', validate='one_to_one')
for k, e in ind['extras'].items():                                # poi_n = place count, diversity_h = variety (0–1)
    if k in ('poi_n', 'diversity_h'): streets[k] = e
DIMS = [d['label'] for d in manifest['dimensions']]
print(len(streets), 'segments ·', round(streets.length.sum() / 1000), 'km of street ·', len(DIMS), 'qualities')
pd.DataFrame([{'source': k, 'label': s['label'], 'url': s.get('url'), 'retrieved': (s.get('qa') or {}).get('file_retrieved_at', '')[:10],
               'records kept': (s.get('qa') or {}).get('records_kept')} for k, s in manifest['sources'].items()
              if k in ('lion', 'osm', 'subway', 'ped_counts')])

# %% [markdown]
# **1b. Pedestrian counts (raw).** One row per count site; twelve period totals across four survey
# rounds (Oct 2024, May 2025, Oct 2025, May 2026), three periods each.

# %%
pc = json.load(open(EXT / 'dot_bi_annual_ped_counts_manhattan.json'))
cols = pc['cols']
counts = pd.DataFrame([r[:7] + r[7:] for r in pc['rows']], columns=['loc', 'street', 'from', 'to', 'mmr', 'lon', 'lat'] + cols)
print(pc['name'], '·', pc['publisher'], '·', pc['source_url'], '· retrieved', pc['retrieved_at'])
print('periods:', {k: v['label'] for k, v in pc['periods'].items()})
counts.head()

# %% [markdown]
# **1c. Subway entrances (raw).** Downloaded from the MTA's open-data API for Manhattan (borough
# = M). The saved copy in `data/external/` is used if the API cannot be reached.

# %%
URL = 'https://data.ny.gov/resource/i9wp-a4ja.json?$limit=5000&borough=M'
cache = EXT / 'mta_subway_entrances_2024_manhattan.json'
try:
    ent = json.load(urllib.request.urlopen(URL, timeout=30))
except Exception as e:                                            # offline: fall back to the saved download
    print('API not reached, using saved copy:', type(e).__name__); ent = json.load(open(cache))
ent = pd.DataFrame(ent)
print(len(ent), 'Manhattan entrance records')
ent['entry_allowed'].value_counts()

# %% [markdown]
# ## 2. Cleaning
# **2a. Counts → people per hour.** Periods have different lengths (weekday AM 2 h, weekday PM 3 h,
# Saturday midday 2 h), so each total is divided by its hours. Zero or missing totals mean the site
# was not counted that period and are dropped, not treated as zero people. Each site's value is the
# **median** of its valid periods, so one unusual day (a parade, rain) cannot dominate.

# %%
hours = {k: v['hours'] for k, v in pc['periods'].items()}
rate = counts[cols].astype(float).where(counts[cols].astype(float) > 0)       # 0 / missing → NaN (not counted)
rate = rate / [hours[c.rsplit('_', 1)[1]] for c in cols]                       # total ÷ hours in that period
counts['per_hour'] = rate.median(axis=1)
counts['n_periods'] = rate.notna().sum(axis=1)
print('valid periods per site:', counts.n_periods.value_counts().sort_index().to_dict())
print('people per hour: min', round(counts.per_hour.min()), '· median', round(counts.per_hour.median()), '· max', round(counts.per_hour.max()))

# %% [markdown]
# **2b. Sites → streets.** Each count is a mid-block screenline, so it is attached to the nearest
# street segment within 30 m. A larger snap could attach a count to a cross street.

# %%
sites = gpd.GeoDataFrame(counts, geometry=gpd.points_from_xy(counts.lon, counts.lat), crs='EPSG:4326').to_crs(M)
j = gpd.sjoin_nearest(sites, streets[['id', 'geometry']], max_distance=30, distance_col='snap_m')
print('sites snapped:', j['loc'].nunique(), 'of', len(sites), '· largest snap', round(j.snap_m.max(), 1), 'm')
sites = sites.merge(j[['loc', 'id', 'snap_m']].drop_duplicates('loc'), on='loc', how='left')

# %% [markdown]
# **Check against the pipeline.** STROLLANE ran the same steps when it built `ped_flow_observed`;
# recomputing here should reproduce it.

# %%
chk = sites.merge(streets[['id', 'ped_flow_observed']], on='id')
print('max difference, people/hour:', round(float((chk.per_hour - chk.ped_flow_observed).abs().max()), 6))

# %% [markdown]
# **2c. Subway entrances.** Keep only entrances where passengers can **enter** (exit-only stairs do
# not bring people to a street). Coordinates are checked for missing values; exact duplicate
# coordinates are kept, because two stairs can share a geocoded point, but counted.

# %%
ent['lon'] = pd.to_numeric(ent.entrance_longitude, errors='coerce')
ent['lat'] = pd.to_numeric(ent.entrance_latitude, errors='coerce')
print('missing coordinates:', int(ent[['lon', 'lat']].isna().any(axis=1).sum()))
entry = ent[(ent.entry_allowed == 'YES') & ent.lon.notna()].copy()
print(len(entry), 'entry-allowed entrances kept,', len(ent) - len(entry), 'exit-only dropped;',
      int(entry.duplicated(['lon', 'lat']).sum()), 'duplicate coordinates kept')
entry = gpd.GeoDataFrame(entry, geometry=gpd.points_from_xy(entry.lon, entry.lat), crs='EPSG:4326').to_crs(M)

# %% [markdown]
# ## 3. The two predictors, street by street
# **H1 · built:** entrances within 400 m (about a five-minute walk) of each segment's midpoint,
# recomputed here from the cleaned download. **H2 · listed:** the pipeline's vibrancy index:
# OpenStreetMap places within 150 m, grouped into activity types, `index = H × ln(1 + n)` where *n*
# is the number of places and *H* their normalised Shannon diversity (0–1). The raw OSM extract
# (76,712 places) is not re-downloaded here; its count (`poi_n`) and diversity (`diversity_h`) are
# carried so each half can be tested separately.

# %%
mid = shapely.line_interpolate_point(streets.geometry.values, 0.5, normalized=True)
tree = shapely.STRtree(entry.geometry.values)
streets['sub_n_here'] = [len(tree.query(p, predicate='dwithin', distance=400)) for p in mid]
print('subway count reproduces pipeline on', int((streets.sub_n_here == streets.sub_n).sum()), 'of', len(streets), 'segments')
v = sites.merge(streets.drop(columns='geometry'), on='id')        # the 36 test sites with every street value
v[['loc', 'street', 'from', 'to', 'per_hour', 'sub_n_here', 'vibr_idx', 'poi_n']].sort_values('per_hour', ascending=False).head(8)

# %% [markdown]
# ## 4. Analysis
# **Spearman ρ** (rank correlation): does a street that ranks higher on the data also rank higher on
# people counted? Ranks are used because counts are skewed (341 to 5,464 people/hour) and the
# relationship need not be a straight line. With only 36 sites, two extra checks are reported:
# - **permutation p**: shuffle the counts 10,000 times; how often is a ρ this far from 0 produced by chance?
# - **bootstrap 95 % interval**: resample the 36 sites 10,000 times; the middle 95 % of ρ values.

# %%
def test(x, y, n=10_000):
    x, y = np.asarray(x, float), np.asarray(y, float)
    r = stats.spearmanr(x, y).statistic
    perm = np.array([stats.spearmanr(x, rng.permutation(y)).statistic for _ in range(n)])
    idx = rng.integers(0, len(x), (n, len(x)))
    boot = np.array([stats.spearmanr(x[i], y[i]).statistic for i in idx])
    return {'rho': round(float(r), 3), 'p_spearman': round(float(stats.spearmanr(x, y).pvalue), 4),
            'p_perm': round(float((np.abs(perm) >= abs(r)).mean()), 4),
            'ci95': [round(float(np.nanpercentile(boot, 2.5)), 2), round(float(np.nanpercentile(boot, 97.5)), 2)], 'n': len(x)}

H1 = test(v.sub_n_here, v.per_hour)
H2 = test(v.vibr_idx, v.per_hour)
pd.DataFrame({'H1 · subway entrances (built)': H1, 'H2 · vibrancy index (listed)': H2}).T

# %% [markdown]
# **Reading.** H1: ρ is positive, unlikely by chance, and its interval stays above zero, so
# **H1 is supported**. H2: ρ is about zero and its interval spans zero, so mapped places give no
# information about footfall at these sites; **H2 is supported**. (A ρ of zero is what H2 predicts:
# "does not reflect", not "reflects the opposite".)
#
# **4b. Robustness.** Is H1 an artefact of the 400 m radius, and is H2 hidden by mixing count and
# variety? Re-run with other radii and with each half of the vibrancy index.

# %%
rob = {}
for r_m in (200, 400, 800):
    n_r = [len(tree.query(mid[streets.index[streets.id == i][0]], predicate='dwithin', distance=r_m)) for i in v.id]
    rob[f'subway entrances within {r_m} m'] = test(n_r, v.per_hour, 2000)
rob['OSM place count (poi_n)'] = test(v.poi_n, v.per_hour, 2000)
rob['OSM place variety (diversity_h)'] = test(v.diversity_h, v.per_hour, 2000)
robust = pd.DataFrame(rob).T[['rho', 'p_perm', 'ci95']]
robust

# %% [markdown]
# **4c. The whole quality, not just one indicator.** STROLLANE turns indicators into 12 quality
# scores (0–100 percentiles). The same test on every quality, with a Benjamini–Hochberg correction
# because twelve tests are run at once. Only Transit Connectivity (H1) and Urban Vibrancy (H2) are
# hypotheses; the other ten are shown as supporting context, not as findings.

# %%
qual = []
for i, name in enumerate(DIMS):
    x = v[f'd{i}']
    ok = x.notna() & (x >= 0)                                      # -1 marks "no data" in the export
    r = stats.spearmanr(x[ok], v.per_hour[ok])
    qual.append({'quality': name, 'rho': round(float(r.statistic), 3), 'p': float(r.pvalue), 'n': int(ok.sum())})
qual = pd.DataFrame(qual)
qual['p_bh'] = stats.false_discovery_control(qual.p).round(4)
qual.sort_values('rho')

# %% [markdown]
# Access & Safety has a strong *negative* ρ: crashes and crime reports are counted where people are,
# so busy streets score as "less safe". That is the same lesson as H2 from the other side (records
# follow people), and it is a reason to test safety with ratings, not counts. It was not a hypothesis
# here and is reported only as context.
#
# ## 5. Figures
# Figures 1–3 and 5 tell the story; Figure 4 is context only (two of its twelve bars are hypotheses).

# %%
def style(ax):
    for s in ('top', 'right'): ax.spines[s].set_visible(False)
    ax.tick_params(colors=INK, labelsize=9)

# Figure 1 · where the truth is: 36 count sites on the street network
fig, ax = plt.subplots(figsize=(5.5, 9))
streets.plot(ax=ax, color=GREY, linewidth=0.3)
entry.plot(ax=ax, color=INK, markersize=1.5, label='subway entrance (entry allowed)')
s = ax.scatter(sites.geometry.x, sites.geometry.y, c=sites.per_hour, cmap='RdPu', s=60, edgecolor=INK, linewidth=0.5, zorder=3)
plt.colorbar(s, ax=ax, shrink=0.4, label='people per hour (DOT count)')
ax.set_axis_off(); ax.legend(loc='upper left', fontsize=8, frameon=False)
ax.set_title('Fig. 1 · 36 DOT pedestrian count sites, Manhattan', fontsize=11, loc='left')
fig.savefig(FIG / 'ym3178_fig1_count_sites.png', dpi=200, bbox_inches='tight')

# Figures 2–3 · the two tests
for k, (col, lab, res, title) in enumerate([
        ('sub_n_here', 'subway entrances within 400 m', H1, 'Fig. 2 · H1 built: subway entrances vs people counted'),
        ('vibr_idx', 'vibrancy index (OSM places within 150 m)', H2, 'Fig. 3 · H2 listed: mapped places vs people counted')], start=2):
    fig, ax = plt.subplots(figsize=(6, 4.2))
    ax.scatter(v[col], v.per_hour, color=PINK, s=36, edgecolor=INK, linewidth=0.4)
    ax.set_yscale('log'); ax.set_yticks([500, 1000, 2000, 5000]); ax.yaxis.set_major_formatter(matplotlib.ticker.FuncFormatter(lambda t, _: f'{t:,.0f}'))
    ax.yaxis.set_minor_formatter(matplotlib.ticker.NullFormatter()); ax.set_xlabel(lab); ax.set_ylabel('people per hour (log scale)'); style(ax)
    ax.set_title(title, fontsize=11, loc='left')
    ax.text(0.98, 0.04, f"Spearman ρ = {res['rho']:+.2f}\npermutation p = {res['p_perm']:.3f}\n95% CI {res['ci95'][0]:+.2f} to {res['ci95'][1]:+.2f}",
            transform=ax.transAxes, ha='right', va='bottom', fontsize=9)
    fig.savefig(FIG / f'ym3178_fig{k}_{"h1_subway" if k == 2 else "h2_vibrancy"}.png', dpi=200, bbox_inches='tight')

# Figure 4 · every quality vs counts (context)
q = qual.sort_values('rho')
fig, ax = plt.subplots(figsize=(6, 4.6))
ax.barh(q.quality, q.rho, color=[PINK if n in ('Transit Connectivity', 'Urban Vibrancy') else GREY for n in q.quality])
ax.axvline(0, color=INK, linewidth=0.6); ax.set_xlabel('Spearman ρ with people counted (n = 36)'); style(ax)
ax.set_title('Fig. 4 · All 12 STROLLANE qualities vs DOT counts (pink = tested)', fontsize=11, loc='left')
fig.savefig(FIG / 'ym3178_fig4_all_qualities.png', dpi=200, bbox_inches='tight')

# Figure 5 · the two hypotheses side by side: the same rho as Figures 2–3, with bootstrap 95 % intervals
fig, ax = plt.subplots(figsize=(6.4, 2.6))
rows = [('H1 · Subway entrances within 400 m\n(built, feeds Transit Connectivity)', H1),
        ('H2 · Mapped places within 150 m\n(listed, feeds Urban Vibrancy)', H2)]
for y, (lab, res) in zip((1, 0), rows):
    ax.barh(y, res['rho'], color=PINK, height=0.5)
    ax.errorbar(res['rho'], y, xerr=[[res['rho'] - res['ci95'][0]], [res['ci95'][1] - res['rho']]], color=INK, capsize=4, linewidth=1)
    ax.text(res['ci95'][1] + 0.03, y, f"ρ {res['rho']:+.2f}".replace('-', '−'), va='center', fontsize=11, color=INK)
ax.set_yticks([1, 0], [r[0] for r in rows], fontsize=9)
ax.axvline(0, color=INK, linewidth=0.8); ax.set_xlim(-0.6, 0.95); style(ax)
ax.set_xlabel('Spearman ρ with people counted (n = 36 DOT sites)\nbar = estimate · line = 95% bootstrap interval', fontsize=8)
ax.set_title('Fig. 5 · Built data tracks footfall; listed data does not', fontsize=11, loc='left')
fig.text(0.01, -0.25, 'Source: NYC DOT Bi-Annual Pedestrian Counts (Oct 2024 – May 2026); MTA Subway Entrances 2024;\n'
         'OpenStreetMap via STROLLANE. Calculated in ym3178_final.ipynb.', fontsize=7, color='#666666')
fig.savefig(FIG / 'ym3178_fig5_h1_h2_summary.png', dpi=200, bbox_inches='tight')
print(sorted(p.name for p in FIG.glob('ym3178_fig*.png')))

# %% [markdown]
# ## 6. Conclusion and limitations
# **Answer: partly.** Data on what is built (subway entrances) tracks how many people walk; data on
# what is listed (mapped shops and venues) does not. For STROLLANE this means: lean on built data, and
# rebuild Urban Vibrancy from activity data such as MTA subway ridership instead of shop listings.
#
# **Limitations.**
# - **36 sites.** Enough to detect a moderate relationship (H1), not to rule out a weak one (H2's interval).
# - **Busy streets.** DOT chose the sites to monitor corridors, so quiet residential streets are missing.
# - **Counts ≠ experience.** A count says how many people walk, not how pleasant it is. Ten of the
#   twelve qualities (trees, quiet, safety …) have no ground truth in open data; the next step is
#   ratings from app users.
# - **No re-fitting on the same sites.** Trying predictors until one matches these 36 counts would
#   overfit; a rebuilt Vibrancy must be tested on new count rounds or on user ratings.
# - **Manhattan only**, as scoped for the proof of concept.

# %%
out = {'H1': H1, 'H2': H2, 'robustness': robust.reset_index().rename(columns={'index': 'test'}).to_dict('records'),
       'qualities': qual.to_dict('records'), 'sites': int(len(v)), 'entrances_entry': int(len(entry)),
       'entrances_all': int(len(ent)), 'people_per_hour': [int(round(v.per_hour.min())), int(round(v.per_hour.median())), int(round(v.per_hour.max()))]}
json.dump(out, open(REPO / 'analysis' / 'ym3178_final_results.json', 'w'), indent=1, default=str)
print(json.dumps({k: out[k] for k in ('H1', 'H2', 'sites', 'entrances_entry', 'people_per_hour')}, indent=1))
