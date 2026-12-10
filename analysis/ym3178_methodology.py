# %% [markdown]
# # What the Shortest Walk Misses — methodology notebook
# **PLA6619 Urban Data · Term Project · Yizhang Mu (ym3178)**
#
# This notebook holds every calculation behind the final deliverable (`ym3178_final_story.html`).
# It reads the street-level data built for the STROLLANE walking app (github.com/ElianMu/strollane),
# adds one outside dataset (ACS 2020–2024 median household income by census tract), runs the
# analyses for the three hypotheses from the proposal, and writes the small JSON files the
# interactive web page draws.
#
# | Hypothesis (from the 10/22 proposal) | Test in this notebook |
# |---|---|
# | **H1** Street features vary across Manhattan | §2 – how much of each dimension's spread lies *between* community districts |
# | **H2** Same-endpoint walks differ in street features and distance | §5 – 228 routing runs: shortest route vs preference route |
# | **H3** Personal preferences change the chosen route | §6 – new routing runs: choice of dimension, balance between two dimensions, detour cap, three walker profiles |
#
# Critical checks sit between them: §3 redundancy of the 12 dimensions; §4 what the data really
# measures (a ground-truth test, an income test and a tree-coverage check).
#
# **To run:** set `STROLLANE_SRC` to the `src/` folder of a clone of github.com/ElianMu/strollane.
# The routing engine in §6 is pure-Python standard library and runs in-process.

# %%
import json, os, pathlib, sys, zipfile, statistics, time
import numpy as np
import pandas as pd
import geopandas as gpd
from shapely.geometry import shape
from scipy import stats
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt

HERE = pathlib.Path.cwd()
REPO = HERE if (HERE / 'web').exists() else HERE.parent
SRC = pathlib.Path(os.environ.get('STROLLANE_SRC', REPO.parent / 'strollane-live' / 'src'))
WEB = REPO / 'web' / 'data'; FIG = REPO / 'figures'; EXT = REPO / 'data' / 'external'
for p in (WEB, FIG): p.mkdir(parents=True, exist_ok=True)
assert (SRC / 'data/dimensions/manhattan/segments.geojson').exists(), SRC
print('STROLLANE source folder found:', SRC.name)

DIMS = ['Architecture', 'Nature', 'Culture', 'Quiet & Relax', 'Spatial Comfort', 'Urban Vibrancy',
        'Food & Retail', 'Scenic & Visual', 'Walkability', 'Access & Safety', 'Environment', 'Transit Connectivity']
DCOLS = [f'd{i}' for i in range(12)]
CD_NAMES = {101: 'Financial District', 102: 'Greenwich Village / SoHo', 103: 'Lower East Side / Chinatown',
            104: 'Chelsea / Clinton', 105: 'Midtown', 106: 'Stuyvesant Town / Turtle Bay', 107: 'Upper West Side',
            108: 'Upper East Side', 109: 'Morningside / Hamilton Hts', 110: 'Central Harlem', 111: 'East Harlem',
            112: 'Washington Heights / Inwood'}

def save(name, obj):
    (WEB / name).write_text(json.dumps(obj, separators=(',', ':'), ensure_ascii=False))
    print(f'wrote web/data/{name}  ({(WEB / name).stat().st_size / 1024:.0f} KB)')

# %% [markdown]
# ## 1. Load the street segments
# 10,533 Manhattan street segments (NYC LION centerlines with highways, bridges, tunnels, ramps and
# ferry lines removed). Each carries 12 experience-dimension scores. A score is a **percentile rank
# (0–100) among all 77,349 segments of Manhattan, Brooklyn and western Queens**: 50 = middle of that
# three-borough pool, not "50 % good". The raw indicator values and community district come from
# `indicators.json`.

# %%
seg = json.load(open(SRC / 'data/dimensions/manhattan/segments.geojson'))
ind = json.load(open(SRC / 'data/dimensions/manhattan/indicators.json'))
manifest = json.load(open(SRC / 'data/dimensions/manhattan/manifest.json'))
rows = [dict(f['properties']) for f in seg['features']]
df = pd.DataFrame(rows)
raw = pd.DataFrame(ind['raw']); raw['id'] = ind['ids']
raw['cd'] = ind['extras']['cd']
df = df.merge(raw, on='id', how='left', validate='one_to_one')
df['geometry'] = [shape(f['geometry']) for f in seg['features']]
gdf = gpd.GeoDataFrame(df, geometry='geometry', crs='EPSG:4326')
print(len(gdf), 'segments;', gdf['length_m'].sum() / 1000, 'km of street')
print('segments without a community district (parks, islands, edges):', gdf['cd'].isna().sum())
gdf[DCOLS].describe().round(1).rename(columns=dict(zip(DCOLS, DIMS))).T

# %% [markdown]
# ### Source catalog (from the pipeline manifest)
# Retrieval dates and QA counts are copied from the build manifest so the report cites exactly
# what entered the scores.

# %%
src_rows = []
for k, s in manifest['sources'].items():
    qa = s.get('qa') or {}
    src_rows.append({'key': k, 'label': s['label'], 'status': s['status'], 'url': s.get('url'),
                     'retrieved': (qa.get('file_retrieved_at') or '')[:10], 'records_kept': qa.get('records_kept')})
sources = pd.DataFrame(src_rows); sources

# %% [markdown]
# ## 2. H1 — Do street features vary across Manhattan?
# For each dimension: the median score per community district, and **η² (eta squared)** = share of the
# segment-level variance that lies *between* districts. High η² = the dimension is a neighbourhood
# trait. Low η² = it changes from one block to the next inside every neighbourhood, so it is a
# street-scale choice a router can act on.

# %%
cdf = gdf[gdf['cd'].notna()].copy(); cdf['cd'] = cdf['cd'].astype(int)
def eta2(col):
    g = cdf.groupby('cd')[col]; m = cdf[col].mean()
    between = (g.count() * (g.mean() - m) ** 2).sum(); total = ((cdf[col] - m) ** 2).sum()
    return between / total
h1 = pd.DataFrame({'dimension': DIMS, 'eta2': [eta2(c) for c in DCOLS],
                   'iqr_within_cd_median': [cdf.groupby('cd')[c].quantile(.75).sub(cdf.groupby('cd')[c].quantile(.25)).median() for c in DCOLS]})
kw = [stats.kruskal(*[g[c].dropna() for _, g in cdf.groupby('cd')]) for c in DCOLS]
h1['kruskal_H'] = [k.statistic for k in kw]; h1['kruskal_p'] = [k.pvalue for k in kw]
h1 = h1.sort_values('eta2', ascending=False); h1.round(3)

# %%
cd_median = cdf.groupby('cd')[DCOLS].median().round(1)
cd_median.columns = DIMS; cd_median.index = [CD_NAMES[i] for i in cd_median.index]
fig, ax = plt.subplots(figsize=(11, 6))
im = ax.imshow(cd_median.values, cmap='YlGn', vmin=0, vmax=100, aspect='auto')
ax.set_xticks(range(12), DIMS, rotation=45, ha='right'); ax.set_yticks(range(len(cd_median)), cd_median.index)
for (i, j), v in np.ndenumerate(cd_median.values): ax.text(j, i, f'{v:.0f}', ha='center', va='center', fontsize=7)
fig.colorbar(im, label='median percentile'); ax.set_title('Median dimension score by community district')
fig.tight_layout(); fig.savefig(FIG / 'ym3178_h1_district_medians.png', dpi=200); plt.close(fig)
print('H1 verdict: every dimension differs between districts (Kruskal–Wallis p < 1e-10):', bool((h1.kruskal_p < 1e-10).all()))

# %% [markdown]
# ## 3. Twelve dimensions — or fewer?
# The app asks walkers to weigh 12 dimensions. If they are strongly correlated, many sliders move the
# same underlying signal. Spearman correlation between dimension scores across the 10,533 segments,
# then a PCA on the standardized scores.

# %%
corr = gdf[DCOLS].corr(method='spearman'); corr.index = corr.columns = DIMS
Z = (gdf[DCOLS] - gdf[DCOLS].mean()) / gdf[DCOLS].std()
eig = np.linalg.eigvalsh(np.cov(Z.dropna().T.values))[::-1]
explained = eig / eig.sum(); cum = np.cumsum(explained)
k80 = int(np.searchsorted(cum, 0.80) + 1)
print('variance explained by PC1..PC4:', np.round(explained[:4], 3), '→', k80, 'components reach 80 %')
pairs = [(DIMS[i], DIMS[j], corr.iloc[i, j]) for i in range(12) for j in range(i + 1, 12)]
top_pairs = sorted(pairs, key=lambda t: -abs(t[2]))[:6]; top_pairs

# %% [markdown]
# ## 4. What does the data actually measure?
# *"Every dataset only tells the story of its own creation."* Two checks.
#
# **4a · Ground truth for Urban Vibrancy.** The vibrancy score counts and diversifies OpenStreetMap
# places near a street. NYC DOT's bi-annual pedestrian counts (36 Manhattan count locations) are the
# only observed footfall in the pipeline and are kept out of the score on purpose, so they can test it.

# %%
v = gdf[gdf['ped_flow_observed'].notna()][['id', 'name', 'vibr_idx', 'd5', 'ped_flow_observed']].copy()
rho_idx = stats.spearmanr(v['vibr_idx'], v['ped_flow_observed']); rho_dim = stats.spearmanr(v['d5'], v['ped_flow_observed'])
print(f'{len(v)} DOT count locations · Spearman(vibrancy index, people/hour) = {rho_idx.statistic:.3f} (p={rho_idx.pvalue:.2f})')
print(f'Spearman(Urban Vibrancy score, people/hour) = {rho_dim.statistic:.3f}')
print('vibrancy score range at count sites:', v['d5'].min(), '–', v['d5'].max(), '| share of count sites scoring ≥ 80:', (v['d5'] >= 80).mean().round(2))

# %% [markdown]
# Reading: the rank correlation is essentially zero. Part of this is **range restriction**: DOT counts
# busy retail corridors, where nearly every street is already near the top of the vibrancy scale, so
# the test can only ask "which busy street is busiest", and OSM place counts cannot answer that.
# The score describes *where places are mapped*, not *where people walk*.
#
# **4b · Do the "safety" and "quiet" scores follow income?** Access & Safety is built from NYPD complaint
# reports and pedestrian-injury crashes; Quiet from 311 noise complaints. Both record *reporting*.
# Here each segment is joined to its 2020 census tract (midpoint-in-polygon) and compared with ACS
# 2020–2024 median household income (table B19013, retrieved via the Census Reporter API).

# %%
acs = json.load(open(EXT / 'acs2024_5yr_B19013_manhattan_tracts.json'))
inc = pd.DataFrame([{'GEOID': k.split('US')[1], 'income': v['B19013']['estimate']['B19013001'],
                     'moe': v['B19013']['error']['B19013001']} for k, v in acs['data'].items()])
print('ACS release:', acs['release']['name'], '· tracts:', len(inc), '· with income:', inc['income'].notna().sum())
with zipfile.ZipFile(EXT / 'cb_2023_36_tract_500k.zip') as z: z.extractall(EXT / 'tracts')
tracts = gpd.read_file(EXT / 'tracts' / 'cb_2023_36_tract_500k.shp')
tracts = tracts[tracts['COUNTYFP'] == '061'].to_crs('EPSG:4326').merge(inc, on='GEOID', how='left')
mid = gdf.copy(); mid['geometry'] = gdf.to_crs('EPSG:32618').geometry.interpolate(0.5, normalized=True).to_crs('EPSG:4326')
j = gpd.sjoin(mid[['id', 'geometry', 'd3', 'd9', 'crime_k', 'noise_k', 'crash_k', 'd1', 'd0']], tracts[['GEOID', 'income', 'geometry']], how='left', predicate='within')
j = j.drop_duplicates('id')
print('segments matched to a tract:', j['GEOID'].notna().sum(), 'of', len(j))
tr = j.groupby('GEOID').agg(n=('id', 'size'), income=('income', 'first'), safety=('d9', 'mean'), quiet=('d3', 'mean'),
                             nature=('d1', 'mean'), architecture=('d0', 'mean'), crime_k=('crime_k', 'mean'),
                             noise_k=('noise_k', 'mean'), crash_k=('crash_k', 'mean')).reset_index()
tr = tr[(tr['n'] >= 5) & tr['income'].notna()]
eq = {c: stats.spearmanr(tr['income'], tr[c]) for c in ['safety', 'quiet', 'nature', 'architecture', 'crime_k', 'noise_k', 'crash_k']}
print(f'{len(tr)} tracts with ≥5 segments and an income estimate')
pd.DataFrame({k: {'spearman_rho': round(r.statistic, 3), 'p': r.pvalue} for k, r in eq.items()}).T

# %%
tr['income_q'] = pd.qcut(tr['income'], 5, labels=['lowest 20 %', '2nd', '3rd', '4th', 'highest 20 %'])
quint = tr.groupby('income_q', observed=True).agg(tracts=('GEOID', 'size'), income_median=('income', 'median'),
                                                  safety=('safety', 'mean'), quiet=('quiet', 'mean'), nature=('nature', 'mean')).round(1)
quint

# %% [markdown]
# **4c · Trees are street trees.** Found while exploring the map: the drives inside Central Park score
# only ~49 on Nature. The NYC Parks Forestry inventory records street trees, not park woodland, so
# streets fully inside parks have park adjacency = 1 but zero recorded trees.

# %%
inpark = gdf[gdf['park_pct'] >= 0.9]
print(f"{len(inpark)} segments ≥90 % inside parks; {int((inpark['tree_km'] == 0).sum())} of them ({(inpark['tree_km'] == 0).mean():.0%}) record zero trees")
print('median Nature score of those zero-tree park segments:', inpark.loc[inpark['tree_km'] == 0, 'd1'].median())

# %% [markdown]
# ## 5. H2 — What does the shortest route give up?
# The STROLLANE route benchmark (`benchmarks/route_benchmark.py`, deterministic) asks the real routing
# engine for 19 hand-picked Manhattan trips × 12 dimensions = 228 runs, one dimension at weight 80,
# detour cap 25 %. Per run: the shortest route vs the route the engine ranks first.

# %%
bm = json.load(open(SRC / 'benchmarks/route_benchmark.json'))
runs = pd.DataFrame([{'pair': r['pair'], 'area': r['area'], 'dimension': r['dimension'], 'bucket': r['length_bucket'],
                      'short_m': r['shortest']['distance_m'], 'short_score': r['shortest']['score'],
                      'pref_m': r['preference']['distance_m'], 'pref_score': r['preference']['score'],
                      'detour_pct': r['preference']['detour_pct'], 'overlap': r['preference']['overlap_with_shortest'],
                      'same': r['same_as_shortest'], 'gain': r['gain_points']} for r in bm['runs']])
s = bm['summary']['all']
print(f"{s['runs']} runs · mean gain {s['mean_gain']} pts · mean detour {s['mean_detour_pct']} % · same as shortest {s['same_as_shortest']} · never worse: {s['negative_gain'] == 0}")
assert abs(runs['gain'].mean() - s['mean_gain']) < 0.06 and abs(runs['detour_pct'].mean() - s['mean_detour_pct']) < 0.06
by_dim = runs.groupby('dimension').agg(gain=('gain', 'mean'), detour=('detour_pct', 'mean'), same=('same', 'mean'), overlap=('overlap', 'mean')).round(2).sort_values('gain', ascending=False)
by_len = runs.groupby('bucket').agg(runs=('gain', 'size'), gain=('gain', 'mean'), detour=('detour_pct', 'mean'), same=('same', 'mean')).round(2)
# extra test: is the gain larger on longer trips? (Spearman between shortest length and gain)
rho_len = stats.spearmanr(runs['short_m'], runs['gain'])
print('gain vs trip length: Spearman', round(rho_len.statistic, 3), 'p =', f'{rho_len.pvalue:.1e}')
by_dim, by_len

# %% [markdown]
# ## 6. H3 — Do personal preferences change the chosen route?
# New runs for this project, on the same engine in-process (no live server). How the engine ranks:
# `utility = Σ w·fit / Σ w − 0.4 × detour %`. Because the weights are divided by their sum, **one
# preference alone is scale-free** (weight 20 and weight 100 rank identically, checked below); what a
# walker can change is (a) *which* dimension, (b) the *balance* between two dimensions, (c) the detour cap.
#
# 1. **Which dimension:** 19 trips × 12 dimensions × detour cap {5, 10, 25 %}, plus a weight check.
# 2. **Balance:** two pairs in tension. *Food & Retail vs Access & Safety* (the most negatively correlated
#    pair, ρ = −0.65) and *Nature vs Culture*. Share of weight on the first ∈ {0, 25, 50, 75, 100 %}.
# 3. **Three walkers, one trip:** route geometry for three profiles on every trip, for the map.
#
# Note: the published benchmark in §5 was generated on network `nyc3-1efe6705`; the engine in this
# repository now runs `nyc3-eeafb331` (later OSM network fixes). Gains below are this re-run, not a
# reproduction of the published file.

# %%
sys.path.insert(0, str(SRC))
from routing.engine import get_planner, DIMENSIONS, overlap  # noqa: E402
assert list(DIMENSIONS) == DIMS
planner = get_planner()
pairs_od = json.load(open(SRC / 'benchmarks/od_pairs.json'))['pairs']
def plan(pair, weights, detour):
    o, d = pair['o'], pair['d']
    res = planner.plan({'lon': o[0], 'lat': o[1]}, {'lon': d[0], 'lat': d[1]}, {'weights': weights, 'directions': {}},
                       {'max_minutes': 100, 'max_detour_pct': detour, 'avoid_detours': True})
    rts = res['routes']; shortest = next(r for r in rts if r['objective'] == 'shortest')
    feas = sorted((r for r in rts if r['constraints']['feasible']), key=lambda r: r['rank'])
    return (feas[0] if feas else shortest), shortest

t0 = time.time(); sweep = []
for pair in pairs_od:
    for dim in DIMS:
        for cap in (5, 10, 25):
            top, sh = plan(pair, {dim: 80}, cap)
            sweep.append({'pair': pair['id'], 'dimension': dim, 'cap': cap, 'sig': top['route_signature'],
                          'same': top['route_signature'] == sh['route_signature'], 'detour': top['detour_percentage'],
                          'gain': top['dimension_scores'][dim] - sh['dimension_scores'][dim]})
sw = pd.DataFrame(sweep); print(len(sw), 'planner runs in', round(time.time() - t0), 's')
# weight check: one dimension at weight 20 vs 100 picks the same route on every trip
wchk = all(plan(p, {d: 20}, 25)[0]['route_signature'] == plan(p, {d: 100}, 25)[0]['route_signature'] for p in pairs_od for d in DIMS[:4])
print('single-preference weight 20 vs 100 → identical choice on all checked runs:', wchk)
caps = sw.groupby('cap').agg(changed=('same', lambda x: 1 - x.mean()), gain=('gain', 'mean'), detour=('detour', 'mean')).round(3)
distinct = sw[sw.cap == 25].groupby('pair')['sig'].nunique()
print('distinct routes per trip from the 12 single-dimension preferences (cap 25 %): median', distinct.median(), 'range', distinct.min(), '–', distinct.max())
caps

# %%
BALANCE = [('Food & Retail', 'Access & Safety'), ('Nature', 'Culture')]
bal = []
for a, b in BALANCE:
    for pair in pairs_od:
        for share in (0, 25, 50, 75, 100):
            wts = {k: v for k, v in ((a, share), (b, 100 - share)) if v > 0}
            top, sh = plan(pair, wts, 25)
            bal.append({'pair_dims': f'{a} vs {b}', 'trip': pair['id'], 'share_a': share, 'sig': top['route_signature'],
                        'score_a': top['dimension_scores'][a], 'score_b': top['dimension_scores'][b], 'detour': top['detour_percentage']})
bal = pd.DataFrame(bal)
bal_curve = bal.groupby(['pair_dims', 'share_a']).agg(score_a=('score_a', 'mean'), score_b=('score_b', 'mean'), detour=('detour', 'mean')).round(1)
bal_distinct = bal.groupby(['pair_dims', 'trip'])['sig'].nunique().groupby('pair_dims').agg(['mean', 'min', 'max'])
print(bal_distinct); bal_curve

# %%
PROFILES = {'Hurried commuter': None,
            'Curious local': {'Architecture': 80, 'Culture': 80, 'Food & Retail': 50},
            'Quiet nature walker': {'Nature': 80, 'Quiet & Relax': 80, 'Environment': 50}}
trips = []
for pair in pairs_od:
    out = {'id': pair['id'], 'from': pair['from'], 'to': pair['to'], 'area': pair['area'], 'routes': {}}
    for name, wts in PROFILES.items():
        if wts is None:
            _, r = plan(pair, {'Nature': 80}, 25)   # the shortest candidate from any call is the same path
        else:
            r, _ = plan(pair, wts, 25)
        coords = [[round(x, 5), round(y, 5)] for x, y in r['geometry']['coordinates']]
        out['routes'][name] = {'coords': coords, 'distance_m': round(r['distance_m']), 'minutes': round(r['estimated_duration_min']),
                               'detour_pct': r['detour_percentage'], 'scores': r['dimension_scores'], 'sig': r['route_signature']}
    trips.append(out)
diff = sum(len({v['sig'] for v in t['routes'].values()}) for t in trips) / len(trips)
print('mean distinct routes among the 3 walkers per trip:', round(diff, 2))

# %% [markdown]
# ## 7. Export for the web page
# Compact files the interactive page (`ym3178_final_story.html`) loads. Coordinates rounded to
# 5 decimals (~1 m).

# %%
feat = []
for _, r in gdf.iterrows():
    c = [[round(x, 5), round(y, 5)] for x, y in r.geometry.coords]
    feat.append({'type': 'Feature', 'geometry': {'type': 'LineString', 'coordinates': c},
                 'properties': {'n': r['name'], 'cd': None if pd.isna(r['cd']) else int(r['cd']),
                                **{c2: (None if pd.isna(r[c2]) else round(float(r[c2]))) for c2 in DCOLS}, 'o': round(float(r['overall']))}})
save('segments.geojson', {'type': 'FeatureCollection', 'features': feat})
save('h1.json', {'dims': DIMS, 'eta2': {d: round(e, 3) for d, e in zip(h1.dimension, h1.eta2)},
                 'cd_median': {'rows': list(cd_median.index), 'values': cd_median.values.tolist()}})
save('redundancy.json', {'explained': [round(x, 3) for x in explained], 'k80': k80,
                         'corr': corr.round(2).values.tolist(), 'dims': DIMS, 'top_pairs': [[a, b, round(c, 2)] for a, b, c in top_pairs]})
save('reality.json', {'vibrancy': {'rho': round(rho_idx.statistic, 3), 'n': len(v),
                                   'points': [{'name': n, 'score': float(sc), 'flow': round(fl)} for n, sc, fl in zip(v['name'], v['d5'], v['ped_flow_observed'])]},
                      'income': {'tracts': len(tr), 'rho': {k: round(r.statistic, 3) for k, r in eq.items()},
                                 'points': [{'income': int(i), 'safety': round(s1, 1), 'quiet': round(q, 1), 'noise_k': round(float(nk), 3)} for i, s1, q, nk in zip(tr['income'], tr['safety'], tr['quiet'], tr['noise_k'])],
                                 'quintiles': quint.reset_index().astype({'income_q': str}).to_dict('records')}})
save('h2.json', {'summary': bm['summary']['all'], 'runs': runs[['pair', 'dimension', 'bucket', 'detour_pct', 'gain', 'same', 'overlap', 'short_m']].to_dict('records'),
                 'by_dim': by_dim.reset_index().to_dict('records'), 'by_len': by_len.reset_index().to_dict('records'), 'rho_len': round(rho_len.statistic, 3)})
save('h3.json', {'caps': caps.reset_index().to_dict('records'), 'weight_scale_free': bool(wchk),
                 'balance': bal_curve.reset_index().to_dict('records'), 'balance_distinct': bal_distinct.round(2).reset_index().to_dict('records'), 'distinct_median': float(distinct.median()),
                 'distinct_min': int(distinct.min()), 'distinct_max': int(distinct.max()), 'profiles': {k: v for k, v in PROFILES.items()},
                 'trips': trips, 'mean_distinct_profiles': round(diff, 2)})
