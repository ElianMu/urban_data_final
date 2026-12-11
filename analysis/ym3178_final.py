# %% [markdown]
# # Can City Data Measure the Walking Experience? — a STROLLANE proof of concept for Manhattan
# **PLA6619 Urban Data · Term Project · Yizhang Mu (ym3178)**
#
# STROLLANE (my capstone) uses NYC open data to score the walking experience of every Manhattan
# street on twelve qualities, and recommends routes from those scores. This notebook is the proof of
# concept the instructor approved: Manhattan only, graded on **data extraction, cleaning and
# analysis**. It checks whether two of those scores match what people actually do.
#
# **Research question.** Can city data measure the walking experience? Two parts of it:
# 1. Can **subway entrance** data measure **transit convenience**?
# 2. Can **mapped shops and venues** measure **street vibrancy**?
#
# **Hypotheses.** Both can. Each is then checked against its own real-world data.
#
# | Hypothesis | STROLLANE score (city data behind it) | Experience it claims to measure | Observed truth | Test |
# |---|---|---|---|---|
# | **H1 · Transit:** streets with a high score sit by stations people use more | Transit Connectivity (MTA subway entrances: count within 400 m, walking distance to the nearest) | how well a street connects to the subway | MTA subway ridership, one week, 121 stations | Spearman ρ, station level |
# | **H2 · Vibrancy:** streets with a high score have more people walking | Urban Vibrancy (OpenStreetMap places within 150 m: number × variety) | how lively a street is | NYC DOT pedestrian counts, 36 sites | Spearman ρ, site level |
#
# **Why only these two.** Of the twelve qualities, these are the two with observed behaviour in open
# data to compare against. Neither truth is used in any score, so the tests are not circular.
#
# **What "experience" means here.** Behaviour, not feelings: whether people actually use the
# subway, and how many people actually walk. How a walk *feels* is not recorded street by street in
# open data; see the limitations in §6.
#
# **To run:** the street scores come from the STROLLANE pipeline (github.com/ElianMu/strollane). Set
# `STROLLANE_SRC` to the `src/` folder of a clone. The three raw tables this notebook cleans itself
# are saved in `data/external/` and re-downloaded when the API can be reached.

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
EXT = REPO / 'data' / 'external'; FIG = REPO / 'figures'; WEB = REPO / 'web' / 'data'
FIG.mkdir(exist_ok=True)
M = 'EPSG:32618'                                                  # UTM 18N: distances in metres
PINK, GREY, INK = '#e8507a', '#b9b9b9', '#222222'
rng = np.random.default_rng(6619)                                 # fixed seed: permutation / bootstrap are reproducible
print('STROLLANE source folder found:', (SRC / 'data/dimensions/manhattan/segments.geojson').exists())

def fetch(url, cache, timeout=180):
    """Download from the open-data API; fall back to the saved copy in data/external/ when offline."""
    try:
        return json.load(urllib.request.urlopen(url, timeout=timeout))
    except Exception as e:
        print('API not reached, using saved copy', cache.name, '·', type(e).__name__)
        return json.load(open(cache))

# %% [markdown]
# ## 1. Extraction
#
# | Source | Publisher | ID / URL | Retrieved | Used for |
# |---|---|---|---|---|
# | Subway Hourly Ridership: Beginning 2025 | MTA | data.ny.gov/d/5wq4-mkjj | 2026-12-11 | H1 truth |
# | Subway Entrances and Exits: 2024 | MTA | data.ny.gov/d/i9wp-a4ja | 2026-12-10 | stations ↔ streets |
# | Bi-Annual Pedestrian Counts | NYC DOT | data.cityofnewyork.us/d/cqsj-cfgu | 2026-11-10 | H2 truth |
# | STROLLANE street segments and quality scores | built from NYC LION, OpenStreetMap and 15 more sources | manifest below | build manifest | both scores, street geometry |
#
# **1a. Street segments.** 10,533 Manhattan segments (NYC LION centrelines without highways, ramps,
# bridges and ferry lines). Each carries the twelve quality scores (0–100 percentiles) and the raw
# indicators behind them.

# %%
# Load the STROLLANE street layer: one row per street segment, with its 12 quality scores (d0–d11, 0–100).
seg = json.load(open(SRC / 'data/dimensions/manhattan/segments.geojson'))
ind = json.load(open(SRC / 'data/dimensions/manhattan/indicators.json'))
manifest = json.load(open(SRC / 'data/dimensions/manhattan/manifest.json'))
streets = gpd.GeoDataFrame([f['properties'] for f in seg['features']],
                           geometry=[shape(f['geometry']) for f in seg['features']], crs='EPSG:4326').to_crs(M)
# Raw inputs behind the scores, kept to test them on their own in the robustness checks.
raw = pd.DataFrame(ind['raw']); raw['id'] = ind['ids']
streets = streets.merge(raw[['id', 'sub_n', 'vibr_idx', 'ped_flow_observed']], on='id', how='left', validate='one_to_one')
for k, e in ind['extras'].items():                                # poi_n = place count, diversity_h = variety (0–1)
    if k in ('poi_n', 'diversity_h'): streets[k] = e
# Column names of the two scores under test.
DIMS = [d['label'] for d in manifest['dimensions']]
TRANSIT, VIBRANCY = f"d{DIMS.index('Transit Connectivity')}", f"d{DIMS.index('Urban Vibrancy')}"
print(len(streets), 'segments ·', round(streets.length.sum() / 1000), 'km of street · scores tested:', TRANSIT, VIBRANCY)
# Where the two scores come from (for the citation table).
pd.DataFrame([{'source': k, 'label': s['label'], 'url': s.get('url'), 'retrieved': (s.get('qa') or {}).get('file_retrieved_at', '')[:10],
               'records kept': (s.get('qa') or {}).get('records_kept')} for k, s in manifest['sources'].items()
              if k in ('lion', 'osm', 'subway', 'ped_counts')])

# %% [markdown]
# **1b. Subway ridership (raw).** The hourly ridership table has one row per station complex, hour,
# payment method and fare class, tens of millions of rows a year. A proof of concept does not need
# all of it: one ordinary week, **6–12 October 2025** (Monday to Sunday, no holiday), in the same month
# as a DOT count round. The API sums the week per station complex on the server, so only one row per
# station comes back.

# %%
# EXTRACTION 1 · MTA subway ridership. A proof of concept needs a sample, not a year: one week (Mon–Sun),
# summed on the server by station complex so only ~120 rows come back.
WEEK = ('2025-10-06T00:00:00', '2025-10-13T00:00:00')
URL = ('https://data.ny.gov/resource/5wq4-mkjj.json?$select=station_complex_id,station_complex,sum(ridership)%20as%20riders'
       f"&$where=borough=%27Manhattan%27%20AND%20transit_timestamp%3E=%27{WEEK[0]}%27%20AND%20transit_timestamp%3C%27{WEEK[1]}%27"
       '&$group=station_complex_id,station_complex&$limit=5000')
rid = pd.DataFrame(fetch(URL, EXT / 'mta_subway_ridership_2025-10-06_to_12_manhattan.json'))
rid['riders'] = rid.riders.astype(float)                          # the API returns numbers as text
print(len(rid), 'Manhattan station complexes ·', f'{rid.riders.sum():,.0f} entries in the week')
rid.sort_values('riders', ascending=False).head(5)

# %% [markdown]
# **Is one week enough?** A second ordinary week, **5–11 May 2025**, is downloaded the same way. If
# stations rank the same in both weeks, one week is a fair sample (checked in §4b).

# %%
# Is one week enough? Pull a second week in another season and compare station rankings.
WEEK2 = ('2025-05-05T00:00:00', '2025-05-12T00:00:00')
rid2 = pd.DataFrame(fetch(URL.replace(WEEK[0], WEEK2[0]).replace(WEEK[1], WEEK2[1]).replace(',station_complex,', ',').replace(',station_complex&', '&'),
                          EXT / 'mta_subway_ridership_2025-05-05_to_11_manhattan.json'))
rid2['riders'] = rid2.riders.astype(float)
w = rid.merge(rid2, on='station_complex_id', suffixes=('_oct', '_may'))   # same stations, both weeks
week_rho = round(float(stats.spearmanr(w.riders_oct, w.riders_may).statistic), 3)
print(len(w), 'stations in both weeks · rank correlation between the two weeks:', week_rho)

# %% [markdown]
# **1c. Subway entrances (raw).** Needed to place each station on the street network, and behind the
# Transit Connectivity score.

# %%
# EXTRACTION 2 · MTA subway entrances (Manhattan): the raw data behind the Transit score.
ent = pd.DataFrame(fetch('https://data.ny.gov/resource/i9wp-a4ja.json?$limit=5000&borough=M',
                         EXT / 'mta_subway_entrances_2024_manhattan.json', 30))
print(len(ent), 'Manhattan entrance records')
ent['entry_allowed'].value_counts()

# %% [markdown]
# **1d. Pedestrian counts (raw).** One row per count site; twelve period totals across four survey
# rounds (Oct 2024, May 2025, Oct 2025, May 2026), three periods each.

# %%
# EXTRACTION 3 · NYC DOT bi-annual pedestrian counts: hand counts at fixed sites, several rounds.
pc = json.load(open(EXT / 'dot_bi_annual_ped_counts_manhattan.json'))
cols = pc['cols']
counts = pd.DataFrame([r[:7] + r[7:] for r in pc['rows']], columns=['loc', 'street', 'from', 'to', 'mmr', 'lon', 'lat'] + cols)
print(pc['name'], '·', pc['publisher'], '·', pc['source_url'], '· retrieved', pc['retrieved_at'])
print('periods:', {k: v['label'] for k, v in pc['periods'].items()})
counts.head()

# %% [markdown]
# ## 2. Cleaning
# **2a. Entrances.** Keep only entrances where passengers can **enter** (exit-only stairs bring no
# one in). Coordinates are checked; exact duplicate coordinates are kept, because two stairs can share
# a geocoded point, but counted.

# %%
# CLEANING · entrances: coordinates arrive as text; keep only entrances people can enter by (drop exit-only),
# then project to metres so 400 m buffers are real distances.
ent['lon'] = pd.to_numeric(ent.entrance_longitude, errors='coerce')
ent['lat'] = pd.to_numeric(ent.entrance_latitude, errors='coerce')
print('missing coordinates:', int(ent[['lon', 'lat']].isna().any(axis=1).sum()))
entry = ent[(ent.entry_allowed == 'YES') & ent.lon.notna()].copy()
print(len(entry), 'entry-allowed entrances kept,', len(ent) - len(entry), 'exit-only dropped;',
      int(entry.duplicated(['lon', 'lat']).sum()), 'duplicate coordinates kept;', entry.complex_id.nunique(), 'station complexes')
entry = gpd.GeoDataFrame(entry, geometry=gpd.points_from_xy(entry.lon, entry.lat), crs='EPSG:4326').to_crs(M)

# %% [markdown]
# **2b. Ridership ↔ stations.** The two MTA tables share the station complex ID. Rows that match no
# subway entrance are not subway stations (the Roosevelt Island Tramway is reported in the same
# table) and are dropped.

# %%
# CLEANING · join ridership to entrances on the station complex id; rows with no entrance (e.g. the tramway) are dropped.
rid = rid.rename(columns={'station_complex_id': 'complex_id'})
drop = rid[~rid.complex_id.isin(entry.complex_id)]
print('dropped, no subway entrance:', drop.station_complex.tolist())
rid = rid[rid.complex_id.isin(entry.complex_id)].copy()
print(len(rid), 'stations kept; all', entry.complex_id.nunique(), 'entrance complexes matched:',
      set(entry.complex_id) == set(rid.complex_id))

# %% [markdown]
# **2c. Counts → people per hour.** Periods have different lengths (weekday AM 2 h, weekday PM 3 h,
# Saturday midday 2 h), so each total is divided by its hours. Zero or missing totals mean "not
# counted" and are dropped, not treated as zero people. Each site's value is the **median** of its
# valid periods, so one unusual day cannot dominate.

# %%
# CLEANING · counts: turn each round's total into people per hour, then take the median across rounds
# so one unusual day does not decide a site's value.
hours = {k: v['hours'] for k, v in pc['periods'].items()}
rate = counts[cols].astype(float).where(counts[cols].astype(float) > 0)       # 0 / missing → NaN (not counted)
rate = rate / [hours[c.rsplit('_', 1)[1]] for c in cols]                       # total ÷ hours in that period
counts['per_hour'] = rate.median(axis=1)
counts['n_periods'] = rate.notna().sum(axis=1)                    # how many valid rounds each site has
print('valid periods per site:', counts.n_periods.value_counts().sort_index().to_dict())
print('people per hour: min', round(counts.per_hour.min()), '· median', round(counts.per_hour.median()), '· max', round(counts.per_hour.max()))

# %% [markdown]
# **2d. Count sites → streets.** Each count is a mid-block screenline, so it is attached to the
# nearest street segment within 30 m (a larger snap could pick a cross street). The pipeline ran the
# same steps when it built `ped_flow_observed`; recomputing here should reproduce it.

# %%
# GEOSPATIAL · snap each count site to the nearest street segment (within 30 m) so it gets that street's scores.
sites = gpd.GeoDataFrame(counts, geometry=gpd.points_from_xy(counts.lon, counts.lat), crs='EPSG:4326').to_crs(M)
j = gpd.sjoin_nearest(sites, streets[['id', 'geometry']], max_distance=30, distance_col='snap_m')
print('sites snapped:', j['loc'].nunique(), 'of', len(sites), '· largest snap', round(j.snap_m.max(), 1), 'm')
sites = sites.merge(j[['loc', 'id', 'snap_m']].drop_duplicates('loc'), on='loc', how='left')
# Check: my cleaned counts should equal the copy already stored in the pipeline.
chk = sites.merge(streets[['id', 'ped_flow_observed']], on='id')
print('max difference from pipeline, people/hour:', round(float((chk.per_hour - chk.ped_flow_observed).abs().max()), 6))
v = sites.merge(streets.drop(columns='geometry'), on='id')        # the 36 sites with every street value

# %% [markdown]
# ## 3. Linking each station to the streets it serves
# Transit Connectivity is a street score, ridership a station total. A station serves the streets
# within 400 m (about a five-minute walk) of any of its entry entrances; its **Transit score** is the
# mean Transit Connectivity of those streets. Recomputing the pipeline's entrance count from the
# cleaned download checks that the entrances match.

# %%
# GEOSPATIAL · each street is represented by its midpoint. Check: counting entrances within 400 m of each
# midpoint should reproduce the pipeline's own count, which shows the entrance cleaning matches it.
mid = shapely.line_interpolate_point(streets.geometry.values, 0.5, normalized=True)
etree = shapely.STRtree(entry.geometry.values)
streets['sub_n_here'] = [len(etree.query(p, predicate='dwithin', distance=400)) for p in mid]
print('entrance count reproduces pipeline on', int((streets.sub_n_here == streets.sub_n).sum()), 'of', len(streets), 'segments')

mtree = shapely.STRtree(mid)
def served(points, r):                                            # street indices within r metres of any point
    return sorted(set(np.concatenate([mtree.query(p, predicate='dwithin', distance=r) for p in points])))

# One row per station: the streets within 400 m of any of its entrances, and their mean Transit score.
sta = []
for cid, g in entry.groupby('complex_id'):
    idx = served(g.geometry.values, 400)
    cen = shapely.centroid(shapely.multipoints(g.geometry.values))
    sta.append({'complex_id': cid, 'name': g.stop_name.iloc[0], 'entrances': len(g), 'streets': len(idx),
                'transit': float(streets[TRANSIT].iloc[idx].mean()),
                'seg': int(mtree.query_nearest(cen)[0]),            # street nearest the station: its dot on the web map
                'x': cen.x, 'y': cen.y})
sta = pd.DataFrame(sta).merge(rid[['complex_id', 'station_complex', 'riders']], on='complex_id')
print(len(sta), 'stations ·', 'streets served per station: median', int(sta.streets.median()))
sta.sort_values('riders', ascending=False).head(6)[['station_complex', 'entrances', 'streets', 'transit', 'riders']]

# %% [markdown]
# ## 4. Analysis
# **Spearman ρ** (rank correlation): does a station or site that ranks higher on the score also rank
# higher on observed behaviour? Ranks suit skewed counts and need no straight-line assumption. Each ρ
# carries two checks:
# - **permutation p**: shuffle the observed values 10,000 times; how often is a ρ this far from 0 produced by chance?
# - **bootstrap 95 % interval**: resample the stations or sites 10,000 times; the middle 95 % of ρ values.

# %%
# ANALYSIS · Spearman rank correlation (no assumption of a straight line or normal data), plus
# a permutation p-value (how often 10,000 random shufflings do as well) and a bootstrap 95% interval.
def test(x, y, n=10_000):
    x, y = np.asarray(x, float), np.asarray(y, float)
    r = stats.spearmanr(x, y).statistic
    perm = np.array([stats.spearmanr(x, rng.permutation(y)).statistic for _ in range(n)])   # shuffle y: no real link
    # resample the pairs with replacement to see how much rho moves
    idx = rng.integers(0, len(x), (n, len(x)))
    boot = np.array([stats.spearmanr(x[i], y[i]).statistic for i in idx])
    return {'rho': round(float(r), 3), 'p_spearman': float(f'{stats.spearmanr(x, y).pvalue:.3g}'),
            'p_perm': round(float((np.abs(perm) >= abs(r)).mean()), 4),
            'ci95': [round(float(np.nanpercentile(boot, 2.5)), 2), round(float(np.nanpercentile(boot, 97.5)), 2)], 'n': len(x)}

H1 = test(sta.transit, sta.riders)                                # Transit score vs weekly subway entries, 121 stations
H2 = test(v[VIBRANCY], v.per_hour)                                # Vibrancy score vs people per hour, 36 sites
pd.DataFrame({'H1 · Transit Connectivity vs subway ridership': H1, 'H2 · Urban Vibrancy vs pedestrian counts': H2}).T

# %% [markdown]
# **Reading.** H1: ρ is positive, a permutation never produced one this large, and the interval stays
# well above zero: stations serving streets STROLLANE rates as better connected are used by more
# people. **H1 is supported.** H2: ρ is about zero and its interval spans zero: the Vibrancy score
# says nothing about how many people walk at these sites. **H2 is not supported.**
#
# **4b. Robustness.** Is H1 an artefact of the 400 m catchment, or of averaging scores over streets?
# Is H2 hidden by the percentile step or by mixing count with variety? The same tests on variants
# (2,000 resamples each).

# %%
# ROBUSTNESS · does H1 depend on the 400 m radius or on the week chosen? Does H2 fail for every part of
# the Vibrancy score, or only the combined one? (2,000 shuffles each to keep the run short.)
rob = {}
for r_m in (200, 800):
    t = [float(streets[TRANSIT].iloc[served(g.geometry.values, r_m)].mean()) for _, g in entry.groupby('complex_id')]
    tt = pd.DataFrame({'complex_id': [c for c, _ in entry.groupby('complex_id')], 't': t}).merge(rid, on='complex_id')
    rob[f'H1 · Transit score, streets within {r_m} m'] = test(tt.t, tt.riders, 2000)
may = sta[['complex_id', 'transit']].merge(rid2.rename(columns={'station_complex_id': 'complex_id'}), on='complex_id')
rob['H1 · second week (5–11 May 2025)'] = test(may.transit, may.riders, 2000)
rob['H1 · raw input: entry entrances per station'] = test(sta.entrances, sta.riders, 2000)
rob['H2 · raw input: vibrancy index'] = test(v.vibr_idx, v.per_hour, 2000)
rob['H2 · OSM place count only'] = test(v.poi_n, v.per_hour, 2000)
rob['H2 · OSM place variety only'] = test(v.diversity_h, v.per_hour, 2000)
robust = pd.DataFrame(rob).T[['rho', 'p_perm', 'ci95', 'n']]
robust

# %% [markdown]
# H1 is the same in a second week (stations rank almost identically week to week) and holds within
# 200 m. At 800 m it weakens and is no longer clear: each catchment then spans much of Midtown or
# Downtown, so the station averages converge. H1 is strongest on the raw entrance count, the input the
# score is built from (partly because big, busy stations have many entrances). H2 stays near zero however the vibrancy data is cut.
#
# ## 5. Figures

# %%
# FIGURES · small helpers so the four PNGs share one look.
def style(ax):
    for s in ('top', 'right'): ax.spines[s].set_visible(False)
    ax.tick_params(colors=INK, labelsize=9)

def note(res):
    return (f"Spearman ρ = {res['rho']:+.2f}\npermutation p {'< 0.0001' if res['p_perm'] == 0 else '= ' + format(res['p_perm'], '.3f')}"
            f"\n95% CI {res['ci95'][0]:+.2f} to {res['ci95'][1]:+.2f}").replace('-', '−')

def logy(ax, ticks):
    ax.set_yscale('log'); ax.set_yticks(ticks)
    ax.yaxis.set_major_formatter(matplotlib.ticker.FuncFormatter(lambda t, _: f'{t:,.0f}'))
    ax.yaxis.set_minor_formatter(matplotlib.ticker.NullFormatter())

# Figure 1 · where the two truths are: 121 stations (size = weekly entries) and 36 count sites
# Fig. 1 · map of the two observed truths.
fig, ax = plt.subplots(figsize=(5.5, 9))
streets.plot(ax=ax, color=GREY, linewidth=0.3)
ax.scatter(sta.x, sta.y, s=sta.riders / sta.riders.max() * 220, color=PINK, alpha=0.55, edgecolor='none', label='subway station (size = entries, 6–12 Oct 2025)')
ax.scatter(sites.geometry.x, sites.geometry.y, s=28, color='white', edgecolor=INK, linewidth=0.8, zorder=3, label='DOT pedestrian count site')
ax.set_axis_off(); ax.legend(loc='upper left', fontsize=8, frameon=False)
ax.set_title('Fig. 1 · The observed truth: 121 subway stations, 36 count sites', fontsize=11, loc='left')
fig.savefig(FIG / 'ym3178_fig1_truth_map.png', dpi=200, bbox_inches='tight')

# Figure 2 · H1
# Fig. 2 · H1 scatter, log scale because station use spans two orders of magnitude.
fig, ax = plt.subplots(figsize=(6, 4.2))
ax.scatter(sta.transit, sta.riders, color=PINK, s=30, edgecolor=INK, linewidth=0.4)
logy(ax, [10_000, 30_000, 100_000, 300_000, 1_000_000])
ax.set_xlabel('Transit Connectivity score of streets within 400 m (mean, 0–100)'); ax.set_ylabel('subway entries, 6–12 Oct 2025 (log)'); style(ax)
ax.set_title('Fig. 2 · H1: Transit score vs real subway use (121 stations)', fontsize=11, loc='left')
ax.text(0.02, 0.96, note(H1), transform=ax.transAxes, ha='left', va='top', fontsize=9)
fig.savefig(FIG / 'ym3178_fig2_h1_transit.png', dpi=200, bbox_inches='tight')

# Figure 3 · H2
# Fig. 3 · H2 scatter.
fig, ax = plt.subplots(figsize=(6, 4.2))
ax.scatter(v[VIBRANCY], v.per_hour, color=PINK, s=36, edgecolor=INK, linewidth=0.4)
logy(ax, [500, 1000, 2000, 5000])
ax.set_xlabel('Urban Vibrancy score (0–100)'); ax.set_ylabel('people per hour, DOT count (log)'); style(ax)
ax.set_title('Fig. 3 · H2: Vibrancy score vs people counted (36 sites)', fontsize=11, loc='left')
ax.text(0.02, 0.04, note(H2), transform=ax.transAxes, ha='left', va='bottom', fontsize=9)
fig.savefig(FIG / 'ym3178_fig3_h2_vibrancy.png', dpi=200, bbox_inches='tight')

# Figure 4 · both hypotheses side by side, with bootstrap 95 % intervals
# Fig. 4 · both answers side by side, with their 95% intervals.
fig, ax = plt.subplots(figsize=(6.4, 2.6))
rows = [('H1 · Transit Connectivity\nvs subway ridership (121 stations)', H1),
        ('H2 · Urban Vibrancy\nvs people counted (36 sites)', H2)]
for y, (lab, res) in zip((1, 0), rows):
    ax.barh(y, res['rho'], color=PINK, height=0.5)
    ax.errorbar(res['rho'], y, xerr=[[res['rho'] - res['ci95'][0]], [res['ci95'][1] - res['rho']]], color=INK, capsize=4, linewidth=1)
    ax.text(res['ci95'][1] + 0.03, y, f"ρ {res['rho']:+.2f}".replace('-', '−'), va='center', fontsize=11, color=INK)
ax.set_yticks([1, 0], [r[0] for r in rows], fontsize=9)
ax.axvline(0, color=INK, linewidth=0.8); ax.set_xlim(-0.6, 0.95); style(ax)
ax.set_xlabel('Spearman ρ between score and observed behaviour\nbar = estimate · line = 95% bootstrap interval', fontsize=8)
ax.set_title('Fig. 4 · The built-data score matches; the listings score does not', fontsize=11, loc='left')
fig.text(0.01, -0.25, 'Source: MTA Subway Hourly Ridership (6–12 Oct 2025); NYC DOT Bi-Annual Pedestrian Counts (Oct 2024 – May 2026);\n'
         'scores from STROLLANE (MTA entrances, OpenStreetMap). Calculated in ym3178_final.ipynb.', fontsize=7, color='#666666')
fig.savefig(FIG / 'ym3178_fig4_h1_h2_summary.png', dpi=200, bbox_inches='tight')
print(sorted(p.name for p in FIG.glob('ym3178_fig*.png')))

# %% [markdown]
# ## 6. Conclusion and limitations
# **Answer: partly.** Transit: yes. The Transit Connectivity score, built from subway entrances,
# matches real subway use (H1 supported). Vibrancy: no. The Urban Vibrancy score, built from mapped
# shops and venues, does not match how many people walk (H2 not supported). For STROLLANE: trust scores built from what is physically there, and rebuild
# Vibrancy from activity data instead of listings, tested on new count rounds.
#
# **Limitations.**
# - **Behaviour, not feelings.** Ridership shows that people use a station, not that reaching it is
#   pleasant; footfall shows how many walk, not how the walk feels.
# - **Ridership is demand.** Big stations sit where jobs and visitors are, so part of H1 is "busy
#   places have many entrances". The test shows the score points to stations people use, not why.
# - **One week** of ridership, sampled for the proof of concept. A second week ranks the stations
#   almost identically and gives the same H1 result, so the sample is not a fluke.
# - **36 count sites** on busy corridors chosen by DOT: enough to show no relationship clearly
#   (H2's interval), not to rule out a weak one.
# - **Ten qualities untested.** Trees, quiet, safety and the rest need other observed data (canopy
#   imagery, noise sensors) or ratings from app users.
# - **Manhattan only**, as scoped for the proof of concept.

# %%
# OUTPUT · save every number used in the report and on the website, so nothing is typed by hand.
out = {'H1': H1, 'H2': H2, 'robustness': robust.reset_index().rename(columns={'index': 'test'}).to_dict('records'),
       'week': WEEK, 'week2': WEEK2, 'week_to_week_rho': week_rho, 'stations': int(len(sta)), 'riders_week': int(sta.riders.sum()), 'dropped_rows': drop.station_complex.tolist(),
       'sites': int(len(v)), 'entrances_entry': int(len(entry)), 'entrances_all': int(len(ent)),
       'people_per_hour': [int(round(v.per_hour.min())), int(round(v.per_hour.median())), int(round(v.per_hour.max()))]}
json.dump(out, open(REPO / 'analysis' / 'ym3178_final_results.json', 'w'), indent=1, default=str)
# for the web page: one dot per station (drawn on the street nearest it) and the two test results
json.dump({'H1': H1, 'H2': H2, 'week': WEEK, 'week_rho': week_rho, 'H1_may': rob['H1 · second week (5–11 May 2025)'], 'stations': int(len(sta)), 'sites': int(len(v)),
           'sta': [[int(r.seg), round(r.transit, 1), int(r.riders), r.station_complex] for r in sta.itertuples()]},
          open(WEB / 'h4.json', 'w'), separators=(',', ':'), ensure_ascii=False)
print(json.dumps({k: out[k] for k in ('H1', 'H2', 'stations', 'riders_week', 'sites')}, indent=1))
