# What the Shortest Walk Misses: Methodology Report

**PLA6619 Urban Data · Term Project · Yizhang Mu (ym3178) · December 2026**

Final deliverable: `ym3178_final_story.html` (interactive web page) · Code: `analysis/ym3178_methodology.ipynb` (all analysis for this project) and `code/` (the upstream pipeline that built the street data).

## 1. Question and hypotheses

**Research question.** How far can public urban data measure the walking experience of a street, and what does the shortest route give up?

The project tests the three hypotheses from the 10/22 proposal (*STREETWISE*, since renamed *STROLLANE*):

| | Hypothesis | Test | Result |
|---|---|---|---|
| H1 | Measured street features vary across Manhattan. | Kruskal–Wallis test and η² (between-district share of variance) for 12 dimensions over 10,533 segments in 12 community districts | **Supported.** All 12 differ between districts (p ≈ 0). But η² is 5–31 %: most variation is block by block *within* districts. |
| H2 | Same-endpoint walks differ in street features and walking distance. | 228 routing runs (19 trips × 12 dimensions): shortest route vs the route the engine ranks first | **Supported.** +6.8 percentile points on the requested dimension for +3.6 % distance on average; never worse; 57 runs keep the shortest route. Gain grows with trip length (Spearman ρ = 0.42). |
| H3 | Personal preferences change the preferred feasible route. | 1,083 new routing runs: choice of dimension, the balance between two dimensions, the detour cap, and three walker profiles | **Supported, with a qualification.** The 12 dimensions give a median of 10 different routes per trip, and five balance settings give about 3.8 routes per trip. A single preference's *weight* has no effect, because the engine normalises the weights. |

Two critical checks were added after the proposal, following the course's reminder that *every dataset only tells the story of its own creation*:

- a ground-truth test of the Urban Vibrancy score;
- an income test of the complaint-based scores;
- a check on what the tree inventory covers.

## 2. Data sources

Street-level sources were downloaded by the STROLLANE pipeline between 23 October and 10 November 2026. Retrieval dates and record counts are taken from the build manifest (`src/data/dimensions/manhattan/manifest.json`). Records are for Manhattan unless stated otherwise.

1. NYC Department of City Planning. *NYC Street Centerline (LION)*. NYC Open Data, https://data.cityofnewyork.us/d/inkn-q76z. Retrieved 2026-10-23. 13,306 records read, 10,533 walkable segments kept; highways, bridges, tunnels, ramps and ferry lines excluded.
2. NYC Landmarks Preservation Commission. *Individual Landmark Lots*. ArcGIS FeatureServer `Ind_Landmark_Lots_POLY`. Retrieved 2026-10-23. 995 lots.
3. NYC Department of Parks & Recreation. *Forestry Tree Points*. NYC Open Data, https://data.cityofnewyork.us/d/hn5i-inap. Retrieved 2026-10-23. 174,207 trees (`tpstructure = 'Full'`).
4. NYC Department of Parks & Recreation. *Parks Properties*. NYC Open Data, https://data.cityofnewyork.us/d/enfh-gkve. Retrieved 2026-10-23. 396 properties.
5. OpenStreetMap contributors. *OpenStreetMap*: places via the Overpass API (76,712 amenity, shop, tourism, leisure and historic features) and the walking network via OSMnx (122,092 Manhattan edges). © OpenStreetMap contributors, ODbL. Retrieved 2026-10-23.
6. NYC 311. *311 Service Requests from 2010 to Present*, complaint types beginning with "Noise". NYC Open Data, https://data.cityofnewyork.us/d/erm2-nwe9. Window 2025-10-23 to 2026-10-23. 177,034 requests.
7. NYC Office of Technology and Innovation. *NYC Planimetric Database: Sidewalk*. NYC Open Data, https://data.cityofnewyork.us/d/52n9-sdep. Retrieved 2026-10-23. 9,730 polygons.
8. NYC Department of Transportation. *Seating Locations*. NYC Open Data, https://data.cityofnewyork.us/d/esmy-s8q5. Retrieved 2026-10-24. 1,194 locations.
9. NYC Department of Transportation. *Pedestrian Ramp Locations*. NYC Open Data, https://data.cityofnewyork.us/d/ufzp-rrqu. 23,668 ramps.
10. NYC Department of Transportation. *Bi-Annual Pedestrian Counts*. NYC Open Data, https://data.cityofnewyork.us/d/cqsj-cfgu. Retrieved 2026-11-10. 36 Manhattan locations. **Used only for validation.**
11. NYPD. *Motor Vehicle Collisions – Crashes*. NYC Open Data, https://data.cityofnewyork.us/d/h9gi-nx95. Window 2023-10-24 to 2026-10-23, pedestrian injured or killed. 4,204 crashes.
12. NYPD. *NYPD Complaint Data Historic* (qgea-i56i) and *Current Year to Date* (5uac-w243). NYC Open Data. Felonies and misdemeanours. Retrieved 2026-10-24. 171,188 complaints.
13. NYC Department of City Planning. *Waterfront Public Access Areas*. NYC Open Data, https://data.cityofnewyork.us/d/388s-pnvc. Open or partially open. 42 areas.
14. NYC Office of Technology and Innovation. *NYC Planimetric Database: Hydrography*. NYC Open Data, https://data.cityofnewyork.us/d/pjs3-c3z5. Rivers, bays and channels. 86 features.
15. NYC DOHMH. *NYC Community Air Survey, annual NO₂*. NYC Open Data, https://data.cityofnewyork.us/d/c3uy-2p5r. Context only; not scored.
16. Metropolitan Transportation Authority. *MTA Subway Entrances and Exits: 2024*. data.ny.gov, https://data.ny.gov/d/i9wp-a4ja. Entry allowed. 840 entrances.
17. U.S. Census Bureau. *American Community Survey 2020–2024 5-year estimates*, table B19013 (median household income), New York County census tracts. Retrieved 2026-12-10 via the Census Reporter API (https://api.censusreporter.org), release `acs2024_5yr`. 310 tracts, 298 with an estimate. File: `data/external/acs2024_5yr_B19013_manhattan_tracts.json`.
18. U.S. Census Bureau. *2023 Cartographic Boundary File, Census Tracts, New York (cb_2023_36_tract_500k)*. https://www2.census.gov/geo/tiger/GENZ2023/shp/. Retrieved 2026-12-10. File: `data/external/cb_2023_36_tract_500k.zip`.

Basemap tiles on the web page: © OpenStreetMap contributors © CARTO.

Specified but **not acquired**: the 2021 NYC land-cover raster (TNC / UVM; tree canopy and impervious surface). These indicators are N/A everywhere and never enter a score.

## 3. How the street scores were built (upstream pipeline, `code/street_scores/`)

1. **Spatial unit.** Each walkable LION segment, projected to EPSG:32618 (metres).
2. **Indicators.** 22 indicators were computed along each segment, sampled every 20–40 m along the centreline:
    - distance-decay (Gaussian) proximity to landmarks, cultural venues, food and retail places, and scenic places;
    - tree density within 30 m, using an 80 m minimum length;
    - share of sample points inside parks or sidewalks;
    - network walking distance to seating, the waterfront and subway entrances;
    - intensity of complaints and crashes within 150 m;
    - roadway width;
    - junction counts;
    - route directness;
    - distance to highways.

    Method, unit and direction for each indicator are in `code/street_scores/spec.py`.

3. **Percentiles.** Each indicator is ranked 0–100 among all segments of Manhattan, Brooklyn and western Queens together (77,349 segments). Ties take the lowest rank, and indicators where lower is better are reversed. A missing value stays missing and is never 0.
4. **Dimensions.** Each dimension is the equal-weight mean of its available indicator percentiles. Validation and context indicators (DOT counts, NO₂) never enter a score.
5. **Tests.** 19 unit tests pass (`src/data/dimensions/test_report.txt`), including recomputing the exported scores from the indicator file and an independent brute-force check of the landmark indicator.

## 4. Analysis for this project (`analysis/ym3178_methodology.ipynb`)

All numbers on the web page are produced by this notebook and written to `web/data/*.json`. The page reads those files and contains no hard-coded results.

**§2 H1, spatial variation.**

- Kruskal–Wallis test across the 12 community districts for each dimension.
- η² = Σ nₖ(x̄ₖ − x̄)² / Σ(xᵢ − x̄)², the between-district share of segment-level variance.
- 484 segments with no district (park interiors, islands, edges) are excluded from this test only.

**§3 Redundancy.**

- Spearman correlation matrix of the 12 dimension scores.
- PCA (eigen-decomposition of the covariance of z-scored dimensions). PC1 explains 38.8 % of the variance, and six components reach 80 %.

**§4a Vibrancy validation.**

- Spearman ρ between the POI vibrancy index and DOT people-per-hour at the 36 count locations: ρ = −0.022 (p = 0.90).
- 94 % of the count sites score ≥ 80, so the test suffers from range restriction.

**§4b Income test.**

- Each segment's midpoint was assigned to a 2020 census tract (point-in-polygon; 10,507 of 10,533 matched).
- Scores were averaged per tract, keeping tracts with ≥ 5 segments and an income estimate (294 tracts).
- Spearman ρ against median household income:

| Measure | ρ | p |
|---|---|---|
| Raw noise-complaint intensity | −0.45 | 3 × 10⁻¹⁶ |
| Quiet score | +0.23 | 8 × 10⁻⁵ |
| Architecture (landmark designation) | +0.43 | 10⁻¹⁴ |
| Crime-report intensity | −0.19 | 0.001 |
| Safety score | +0.05 | 0.44 |

- Income quintile means are in the notebook.
- ACS margins of error are large for some tracts. Tract income stands in for a neighbourhood context, not for the people walking the street.

**§4c Tree coverage.**

- Of the 410 segments that lie ≥ 90 % inside parks, 307 (75 %) record zero trees. Their median Nature score is 49.4.
- The Forestry inventory covers street trees, not park woodland.

**§5 H2, the published benchmark.**

- Read from `benchmarks/route_benchmark.json` (network `nyc3-1efe6705`, generated 2026-11-18).
- Setup: 19 hand-picked trips, one dimension at weight 80, detour cap 25 %.
- The notebook checks the published summary against the per-run records.
- Added test: Spearman ρ between shortest-route length and gain is 0.42 (p = 3 × 10⁻¹¹).

**§6 H3, new routing runs.** These run the routing engine in-process (`code/routing/engine.py`, standard library only) on the network version currently in the repository (`nyc3-eeafb331`).

- How the engine ranks routes: utility = Σ w·(50 + coverage·(fit − 50)) / Σ w − 0.4 × detour %. Candidates come from a waypoint search on the OSM walking graph.
- **Choice of dimension and detour cap.** 19 trips × 12 dimensions × cap ∈ {5, 10, 25 %} = 684 runs. The share of runs that leave the shortest route is 64 %, 72 % and 77 % at the three caps. The median number of different routes per trip across the 12 dimensions is 10 (range 3–12).
- **Weight check.** 19 trips × 4 dimensions × weight {20, 100}: identical choice in every run. A single preference's weight cancels out.
- **Balance.** Two pairs in tension, *Food & Retail vs Access & Safety* (ρ = −0.65) and *Nature vs Culture*, at weight share {0, 25, 50, 75, 100 %} = 190 runs. This gives 3.8 and 3.7 different routes per trip.
- **Walker profiles.**
    - Hurried commuter: the shortest route.
    - Curious local: Architecture 80, Culture 80, Food & Retail 50.
    - Quiet nature walker: Nature 80, Quiet 80, Environment 50.

    19 trips × 3 profiles = 57 runs, giving 2.4 different routes per trip on average.

- **Re-run vs published benchmark.** At cap 25 % this re-run gives +6.2 points for +3.2 % distance, against the published +6.8 / +3.6 %. The difference comes from later network fixes. The page reports the published benchmark for H2 and the re-run for H3, each labelled.

## 5. Limits: what the data cannot say

- **Scores are percentiles of proxies, not measured experience.** No walker ratings exist yet. A gain means the engine moved its own metric.
- **Safety** is built from where crimes are *reported* and crashes *recorded*, and it is not normalised by pedestrian volume. This is why it is negatively correlated with Food & Retail (ρ = −0.65) and Vibrancy (ρ = −0.52): busy streets look "unsafe".
- **Quiet** follows 311 calling behaviour, which varies with income. **Architecture** follows landmark designation, which concentrates in wealthier tracts.
- **Vibrancy** measures mapped places. It is untested against footfall outside busy corridors, and inside them it does not predict footfall.
- **Nature** misses park woodland and shade.
- **The 19 trips are hand-picked**, spread over Downtown, Midtown and Uptown and over short, medium and long walks. They are not a random sample of trips.
- **Time windows differ:** 311 covers 12 months, crashes 3 years, and the tree inventory and OSM are snapshots.

## 6. Tools

- Python 3 (pandas, GeoPandas, Shapely, SciPy, NumPy, Matplotlib) and Jupyter.
- MapLibre GL JS for the web maps; the charts are hand-built SVG.
- The STROLLANE routing engine (Python standard library).
- Claude (Anthropic) was used as a coding assistant for the analysis notebook, the web page and this report. All figures are produced by the code in this repository.

## Appendix: code

The full analysis code, with its printed outputs, follows (`analysis/ym3178_methodology.ipynb`). The upstream pipeline is in `code/` (see `code/README.md`).
