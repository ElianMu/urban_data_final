# %% [markdown]
# # Whose City Does Walking Data Describe? — methodology notebook
# **PLA6619 Urban Data · Term Project · Yizhang Mu (ym3178)**
#
# This notebook holds every calculation behind the final deliverable (`ym3178_final_story.html`).
# It reads the street-level scores built by the STROLLANE data pipeline (github.com/ElianMu/strollane),
# which turns 18 public datasets into 20 scored indicators and 12 walking qualities for every
# Manhattan street segment. It adds two outside tables from the American Community Survey
# (median household income, B19013, and total population, B01003, by census tract), tests three
# hypotheses, and writes the small JSON files the interactive web page draws.
#
# **Research question.** What can public data tell us about Manhattan's walking environment, and
# whose city does it describe?
#
# **Main hypothesis.** Public data can describe walking quality street by street, but part of the
# city it draws comes from how the data was recorded, not from the street itself.
#
# | Hypothesis | Test in this notebook |
# |---|---|
# | **H1 · Space.** Walking quality comes in patches of a few blocks, not whole neighbourhoods. | §3 · η² between 12 community districts vs between census tracts vs random groups of tract size |
# | **H2 · Society.** Higher-income tracts score higher on walking quality. | §4 · Spearman ρ between tract median income and each quality, Benjamini–Hochberg correction; the same test for each raw indicator |
# | **H3 · Data.** Indicators built from complaints or records reflect who records them, not only the street. | §5 · (a) complaint counts vs income with street activity and density held fixed; (b) the vibrancy score vs observed pedestrian counts; (c) recorded trees on park streets |
#
# H1 as first written ("walking quality differs street by street, not by neighbourhood") was
# disproved at census-tract scale; §3 shows why it was reworded.
#
# **To run:** set `STROLLANE_SRC` to the `src/` folder of a clone of github.com/ElianMu/strollane.

# %%
import json, os, pathlib, zipfile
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

def save(name, obj):
    (WEB / name).write_text(json.dumps(obj, separators=(',', ':'), ensure_ascii=False))
    print(f'wrote web/data/{name}  ({(WEB / name).stat().st_size / 1024:.0f} KB)')

# %% [markdown]
# ## 1. Load the street segments
# 10,533 Manhattan street segments (NYC LION centerlines with highways, bridges, tunnels, ramps and
# ferry lines removed). Each carries 12 walking-quality scores. A score is a **percentile rank
# (0–100) among all 77,349 segments of Manhattan, Brooklyn and western Queens**: 50 = middle of that
# three-borough pool, not "50 % good". The raw indicator values and the community district of each
# segment come from `indicators.json`.

# %%
seg = json.load(open(SRC / 'data/dimensions/manhattan/segments.geojson'))
ind = json.load(open(SRC / 'data/dimensions/manhattan/indicators.json'))
manifest = json.load(open(SRC / 'data/dimensions/manhattan/manifest.json'))
df = pd.DataFrame([f['properties'] for f in seg['features']])
raw = pd.DataFrame(ind['raw']); raw['id'] = ind['ids']; raw['cd'] = ind['extras']['cd']
df = df.merge(raw, on='id', how='left', validate='one_to_one')
gdf = gpd.GeoDataFrame(df, geometry=[shape(f['geometry']) for f in seg['features']], crs='EPSG:4326')
print(len(gdf), 'segments;', round(gdf['length_m'].sum() / 1000), 'km of street')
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
sources = pd.DataFrame(src_rows)
print(int((sources.status == 'loaded').sum()), 'of', len(sources), 'sources loaded')
sources

# %% [markdown]
# ## 2. Join every street to its census tract
# Two ACS 2020–2024 5-year tables, retrieved through the Census Reporter API on 2026-12-10:
# **B19013** median household income and **B01003** total population. Tract shapes are the Census
# 2023 cartographic boundary file. Each segment is assigned to the tract that contains its midpoint.
# Residential density = population ÷ land area (km²).

# %%
def acs(fn, table):
    a = json.load(open(EXT / fn))
    print(fn, '· release:', a['release']['name'])
    return pd.DataFrame([{'GEOID': k.split('US')[1], table: v[table]['estimate'][table + '001']} for k, v in a['data'].items()])
inc = acs('acs2024_5yr_B19013_manhattan_tracts.json', 'B19013').rename(columns={'B19013': 'income'})
pop = acs('acs2024_5yr_B01003_manhattan_tracts.json', 'B01003').rename(columns={'B01003': 'pop'})
tz = EXT / 'tracts'
if not (tz / 'cb_2023_36_tract_500k.shp').exists():
    with zipfile.ZipFile(EXT / 'cb_2023_36_tract_500k.zip') as z: z.extractall(tz)
tracts = gpd.read_file(tz / 'cb_2023_36_tract_500k.shp')
tracts = tracts[tracts.COUNTYFP == '061'].to_crs('EPSG:4326').merge(inc, on='GEOID', how='left').merge(pop, on='GEOID', how='left')
tracts['density'] = tracts['pop'] / (tracts['ALAND'] / 1e6)  # residents per km² of land

mid = gdf.copy(); mid['geometry'] = gdf.to_crs('EPSG:32618').geometry.interpolate(0.5, normalized=True).to_crs('EPSG:4326')
j = gpd.sjoin(mid, tracts[['GEOID', 'income', 'pop', 'density', 'geometry']], how='left', predicate='within').drop_duplicates('id')
gdf['GEOID'] = j.set_index('id').loc[gdf['id'], 'GEOID'].values
print('segments in a community district:', int(gdf.cd.notna().sum()), '· in a tract:', int(gdf.GEOID.notna().sum()))

# %% [markdown]
# ## 3. H1 — Space: neighbourhoods or patches of a few blocks?
# **η² (eta squared)** = share of the segment-level variance of a score that lies *between* groups.
# It is computed for three groupings:
# 1. Manhattan's 12 community districts (large neighbourhoods);
# 2. census tracts (a few blocks each);
# 3. a **null**: the tract labels shuffled at random across segments, keeping the tract sizes
#    (20 shuffles, seed 42). Many small groups always explain some variance by chance; this shows how much.

# %%
def eta2(frame, group, col):
    f = frame[[group, col]].dropna(); m = f[col].mean()
    g = f.groupby(group)[col]
    return float((g.size() * (g.mean() - m) ** 2).sum() / ((f[col] - m) ** 2).sum())
h1 = pd.DataFrame({'dimension': DIMS,
                   'eta2_cd': [eta2(gdf, 'cd', c) for c in DCOLS],
                   'eta2_tract': [eta2(gdf[gdf.GEOID.notna()], 'GEOID', c) for c in DCOLS]})
rng = np.random.default_rng(42)
tt = gdf[gdf.GEOID.notna()].copy()
null = []
for _ in range(20):
    tt['rand'] = rng.permutation(tt['GEOID'].values)
    null.append([eta2(tt, 'rand', c) for c in DCOLS])
h1['eta2_tract_null'] = np.mean(null, axis=0)
n_cd, n_tract = int(gdf.cd.nunique()), int(tt.GEOID.nunique())
print(f'{n_cd} community districts · {n_tract} tracts')
h1.sort_values('eta2_tract', ascending=False).round(3)

# %%
fig, ax = plt.subplots(figsize=(8, 5.5))
o = h1.sort_values('eta2_tract')
for i, r in enumerate(o.itertuples()):
    ax.plot([r.eta2_cd, r.eta2_tract], [i, i], color='#bbb', zorder=1)
ax.scatter(o.eta2_cd, range(12), color='#999', label=f'{n_cd} community districts', zorder=2)
ax.scatter(o.eta2_tract, range(12), color='#277B6F', label=f'{n_tract} census tracts', zorder=2)
ax.axvline(h1.eta2_tract_null.mean(), color='#B4532A', ls='--', label='random groups of tract size')
ax.set_yticks(range(12), o.dimension); ax.set_xlim(0, 1); ax.set_xlabel('η²: share of variation between groups')
ax.legend(loc='lower right', fontsize=8); ax.set_title('H1 · Walking quality clusters at tract scale')
fig.tight_layout(); fig.savefig(FIG / 'ym3178_h1_eta2.png', dpi=200); plt.close(fig)
print(f"H1: districts {h1.eta2_cd.min():.0%}–{h1.eta2_cd.max():.0%} · tracts {h1.eta2_tract.min():.0%}–{h1.eta2_tract.max():.0%} · random {h1.eta2_tract_null.mean():.0%}")

# %% [markdown]
# Reading: districts explain little (they are mixed inside), but tracts explain far more than the
# random baseline. So the original "street by street, not neighbourhood" wording is wrong at tract
# scale; quality comes in **patches of a few blocks**. Nature, Spatial Comfort and Quiet are the
# patchiest (lowest tract η²); Environment is the most tract-bound because it is driven by distance
# to highways. Caveat: η² depends on the grouping chosen (MAUP).

# %% [markdown]
# ## 4. H2 — Society: do richer tracts score higher?
# Tract-level means of each quality and each raw indicator, for tracts with ≥ 5 segments, an income
# estimate and residents. Spearman ρ with median income; Benjamini–Hochberg correction across the
# 12 qualities (q < 0.05 = significant). Gap = mean score of the richest 20 % of tracts minus the
# poorest 20 %.

# %%
INDS = ['lpc_k', 'tree_km', 'park_pct', 'cult_k', 'noise_k', 'width_ft', 'sidewalk_pct', 'seat_access_m', 'ramp_coverage',
        'vibr_idx', 'food_k', 'scenic_k', 'waterfront_access_m', 'inter_n', 'route_directness', 'crash_k', 'crime_k', 'hwy_m', 'sub_n', 'sub_m']
agg = {c: (c, 'mean') for c in DCOLS + INDS}
tr = gdf[gdf.GEOID.notna()].groupby('GEOID').agg(n=('id', 'size'), **agg).reset_index()
tr = tr.merge(tracts[['GEOID', 'income', 'pop', 'density']], on='GEOID')
tr = tr[(tr.n >= 5) & tr.income.notna() & (tr['pop'] > 0)]
print('tracts used:', len(tr))
rows = []
for c, name in zip(DCOLS, DIMS):
    r = stats.spearmanr(tr.income, tr[c]); rows.append({'dimension': name, 'rho': r.statistic, 'p': r.pvalue})
h2 = pd.DataFrame(rows)
o = np.argsort(h2.p.values); q = np.empty(len(o)); m = len(o)
q[o] = np.minimum.accumulate((h2.p.values[o] * m / np.arange(1, m + 1))[::-1])[::-1]
h2['q'] = q
tr['q5'] = pd.qcut(tr.income, 5, labels=False)
for c, name in zip(DCOLS, DIMS):
    h2.loc[h2.dimension == name, 'low20'] = tr[tr.q5 == 0][c].mean()
    h2.loc[h2.dimension == name, 'high20'] = tr[tr.q5 == 4][c].mean()
h2['gap'] = h2.high20 - h2.low20
print('income quintile medians:', tr.groupby('q5').income.median().round(-3).tolist())
h2.sort_values('rho', ascending=False).round(3)

# %% [markdown]
# **Which indicators drive it?** The same test for each raw indicator. Things that are *mapped or
# designated* (landmark lots, OSM food places, the vibrancy index, cultural venues) follow income;
# the *built street* (road width, sidewalk share, seating access, intersections, street trees) does not.

# %%
ir = []
for c in INDS:
    r = stats.spearmanr(tr.income, tr[c]); ir.append({'indicator': c, 'rho_income': r.statistic, 'p': r.pvalue})
ir = pd.DataFrame(ir)
MAPPED = ['lpc_k', 'food_k', 'vibr_idx', 'cult_k']
BUILT = ['width_ft', 'sidewalk_pct', 'seat_access_m', 'inter_n', 'tree_km']
print('mapped: ρ', ir.set_index('indicator').loc[MAPPED, 'rho_income'].round(2).to_dict())
print('built:  ρ', ir.set_index('indicator').loc[BUILT, 'rho_income'].round(2).to_dict())
ir.sort_values('rho_income').round(3)

# %%
fig, ax = plt.subplots(figsize=(8, 5))
o = h2.sort_values('rho')
ax.barh(o.dimension, o.rho, color=['#277B6F' if v < 0.05 else '#bbb' for v in o.q])
ax.axvline(0, color='#333', lw=.8); ax.set_xlabel('Spearman ρ with tract median income')
ax.set_title(f'H2 · {len(tr)} tracts · teal = significant after FDR correction')
fig.tight_layout(); fig.savefig(FIG / 'ym3178_h2_income_rho.png', dpi=200); plt.close(fig)

# %% [markdown]
# ## 5. H3 — Data: what does each record actually record?
# **5a · Reporting test.** If complaint counts only measured the street, income should not matter
# once the things that make a street noisy or busy are held fixed. Rank regression on tracts
# (all variables rank-standardized): indicator ~ log income + vibrancy index + food places + road
# width + distance to a highway + subway entrances + residential density. The income coefficient β
# is compared with the raw Spearman ρ.

# %%
def rank(s): return (s.rank() - s.rank().mean()) / s.rank().std()
CTRL = ['vibr_idx', 'food_k', 'width_ft', 'hwy_m', 'sub_n', 'density']
def partial(y, controls):
    X = np.column_stack([np.ones(len(tr)), rank(np.log(tr.income))] + [rank(tr[c]) for c in controls])
    Y = rank(tr[y]).values
    b, *_ = np.linalg.lstsq(X, Y, rcond=None)
    res = Y - X @ b; dof = len(Y) - X.shape[1]
    se = np.sqrt(res @ res / dof * np.linalg.inv(X.T @ X)[1, 1])
    p = 2 * stats.t.sf(abs(b[1] / se), dof)
    return b[1], p, 1 - (res @ res) / (Y @ Y)
ctl = {}
for y in ['noise_k', 'crime_k', 'crash_k']:
    b0 = stats.spearmanr(tr.income, tr[y]).statistic
    b, p, r2 = partial(y, CTRL)
    ctl[y] = {'raw': round(float(b0), 3), 'controlled': round(float(b), 3), 'p': float(p), 'r2': round(float(r2), 3)}
pd.DataFrame(ctl).T

# %% [markdown]
# Reading: noise complaints fall with income, and *more* steeply once activity and density are held
# fixed. But crime and crash reports do the same, so this test cannot fully separate a real
# difference in noise from a difference in who reports it. Noise is the strongest case, not a proof.
#
# **5b · Foot-traffic truth.** The vibrancy score counts and diversifies OpenStreetMap places. NYC
# DOT's bi-annual pedestrian counts (36 Manhattan count sites) are the only observed footfall in the
# pipeline and are kept out of every score, so they can test it.

# %%
v = gdf[gdf.ped_flow_observed.notna()]
def sp(col): return stats.spearmanr(v[col], v.ped_flow_observed)
vt = {'n': int(len(v)), 'vibr_idx': round(float(sp('vibr_idx').statistic), 3), 'food_k': round(float(sp('food_k').statistic), 3),
      'sub_n': round(float(sp('sub_n').statistic), 3), 'sub_n_p': float(sp('sub_n').pvalue)}
vt

# %% [markdown]
# **5c · Trees are street trees.** The NYC Parks Forestry inventory records street trees, not park
# woodland, so streets almost entirely inside parks record few or no trees.

# %%
inpark = gdf[gdf.park_pct >= 0.9]
park = {'n': int(len(inpark)), 'zero': int((inpark.tree_km == 0).sum()),
        'median_nature': float(inpark.loc[inpark.tree_km == 0, 'd1'].median())}
print(f"{park['n']} segments ≥ 90 % inside parks; {park['zero']} ({park['zero'] / park['n']:.0%}) record zero trees; "
      f"median Nature score of those: {park['median_nature']}")

# %% [markdown]
# ## 6. Export for the web page
# Compact files the interactive page (`ym3178_final_story.html`) loads. Coordinates rounded to
# 5 decimals (~1 m). Every number on the page is read from these files.

# %%
feat = []
for _, r in gdf.iterrows():
    c = [[round(x, 5), round(y, 5)] for x, y in r.geometry.coords]
    feat.append({'type': 'Feature', 'geometry': {'type': 'LineString', 'coordinates': c},
                 'properties': {'n': r['name'], 'cd': None if pd.isna(r['cd']) else int(r['cd']),
                                **{c2: (None if pd.isna(r[c2]) else round(float(r[c2]))) for c2 in DCOLS}, 'o': round(float(r['overall']))}})
save('segments.geojson', {'type': 'FeatureCollection', 'features': feat})
save('h1.json', {'dims': DIMS, 'n_segments': len(gdf), 'n_cd': n_cd, 'n_tract': n_tract,
                 'n_sources_loaded': int((sources.status == 'loaded').sum()), 'n_indicators': len(INDS),
                 'rows': h1.round(4).to_dict('records')})
save('h2.json', {'tracts': len(tr), 'dims': h2.round(4).to_dict('records'),
                 'indicators': ir.round(4).to_dict('records'), 'mapped': MAPPED, 'built': BUILT,
                 'points': [{'income': int(r.income), 's': [round(float(r[c]), 1) for c in DCOLS]} for _, r in tr.iterrows()]})
save('h3.json', {'tracts': len(tr), 'controls': ctl, 'control_vars': CTRL, 'ped_truth': vt,
                 'ped_points': [{'name': n, 'flow': round(float(f)), 'vibr': round(float(a), 3), 'sub': round(float(s), 2)}
                                for n, f, a, s in zip(v['name'], v.ped_flow_observed, v.vibr_idx, v.sub_n)],
                 'park': park})
# One record per street segment for the animated story: the same 10,533 dots move from the map
# to each chart. x/y = segment midpoint in UTM 18N metres (relative to the south-west corner).
mxy = mid.to_crs('EPSG:32618').geometry
x0, y0 = mxy.x.min(), mxy.y.min()
gids = sorted(gdf.GEOID.dropna().unique())
gidx = {g: i for i, g in enumerate(gids)}
used = set(tr.GEOID)
tinc = tracts.set_index('GEOID')['income']
names = sorted(gdf['name'].fillna('').unique()); nidx = {n: i for i, n in enumerate(names)}
ped = gdf.ped_flow_observed
save('story.json', {
    'x': [int(round(v - x0)) for v in mxy.x], 'y': [int(round(v - y0)) for v in mxy.y],
    'cd': [-1 if pd.isna(c) else int(c) for c in gdf.cd],
    'tract': [-1 if pd.isna(g) else gidx[g] for g in gdf.GEOID],
    'd': [[-1 if pd.isna(v) else int(round(v)) for v in gdf[c]] for c in DCOLS],
    'name': names, 'nm': [nidx[n] for n in gdf['name'].fillna('')],
    'park': [int(p >= 0.9) for p in gdf.park_pct.fillna(0)], 'notree': [int(t == 0) for t in gdf.tree_km.fillna(-1)],
    'ped': [None if pd.isna(f) else int(round(f)) for f in ped],
    'pedv': {str(i): [round(float(gdf.vibr_idx.iloc[i]), 3), round(float(gdf.sub_n.iloc[i]), 2)] for i in np.flatnonzero(ped.notna().values)},
    'tracts': [{'g': g, 'inc': None if pd.isna(tinc.get(g)) else int(tinc.get(g)), 'used': g in used} for g in gids]})
json.dump({'h1': h1.round(4).to_dict('records'), 'h2': h2.round(4).to_dict('records'), 'h3_income': ir.round(4).to_dict('records'),
           'tracts': len(tr), 'controls': ctl, 'ped_truth': vt, 'park': park}, open(REPO / 'analysis' / 'ym3178_results.json', 'w'), indent=1)
print('wrote analysis/ym3178_results.json')
