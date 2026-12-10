# Whose City Does Walking Data Describe? Methodology Report

**PLA6619 Urban Data · Term Project · Yizhang Mu (ym3178) · December 2026**

Final deliverable: `ym3178_final_story.html` (interactive web page) · Code: `analysis/ym3178_methodology.ipynb` (all analysis for this project) and `code/` (the upstream STROLLANE pipeline that built the street data).

## 1. Question and hypotheses

**Research question.** What can public data tell us about Manhattan's walking environment, and whose city does it describe?

**Main hypothesis.** Public data can describe walking quality street by street, but part of the city it draws comes from how the data was recorded, not from the street itself.

The STROLLANE pipeline is used only as a data pipeline: it turns 17 public street datasets into 20 scored indicators and 12 walking qualities for each of 10,533 Manhattan street segments. Route recommendation, which the pipeline also supports, is not part of this study.

| | Hypothesis | Test | Result |
|---|---|---|---|
| H1 · Space | Walking quality comes in patches of a few blocks, not whole neighbourhoods. | η² for each quality between 12 community districts, between 310 census tracts, and between random groups of tract size | **Supported in its reworded form.** Districts explain 5–31 % of the variation, tracts 27–87 %, random groups about 3 %. The original wording, "differs street by street, not by neighbourhood", was disproved at tract scale. |
| H2 · Society | Higher-income tracts score higher on walking quality. | Spearman ρ between tract median income and the tract mean of each quality (294 tracts), Benjamini–Hochberg correction; the same test for each raw indicator | **Partly supported.** 6 of 12 qualities rise with income (q < 0.05), led by Architecture (ρ = +0.43). Mapped and designated features follow income; the built street features tested do not. |
| H3 · Data | Indicators built from complaints or records reflect who records them, not only the street. | (a) complaint counts vs income with activity and density held fixed; (b) vibrancy score vs observed pedestrian counts; (c) recorded trees on park streets | **Supported, with a caveat.** Noise complaints fall with income after controls (β = −0.54), but crime and crash reports do too, so the test cannot fully separate reporting from real difference. Vibrancy does not track footfall (ρ = −0.02); subway entrances do (ρ = +0.45). 75 % of park streets record zero trees. |

## 2. Data sources

Street-level sources were downloaded by the STROLLANE pipeline between 23 October and 10 November 2026. Retrieval dates and record counts are taken from the build manifest (`src/data/dimensions/manhattan/manifest.json`); 17 of its 18 specified sources were acquired; OpenStreetMap places and the OSM walking network count as two of them (item 5). Records are for Manhattan unless stated otherwise.

1. NYC Department of City Planning. *NYC Street Centerline (LION)*. NYC Open Data, https://data.cityofnewyork.us/d/inkn-q76z. Retrieved 2026-10-23. 13,306 records read, 10,533 walkable segments kept; highways, bridges, tunnels, ramps and ferry lines excluded.
2. NYC Landmarks Preservation Commission. *Individual Landmark Lots*. ArcGIS FeatureServer `Ind_Landmark_Lots_POLY`. Retrieved 2026-10-23. 995 lots.
3. NYC Department of Parks & Recreation. *Forestry Tree Points*. NYC Open Data, https://data.cityofnewyork.us/d/hn5i-inap. Retrieved 2026-10-23. 174,207 trees (`tpstructure = 'Full'`).
4. NYC Department of Parks & Recreation. *Parks Properties*. NYC Open Data, https://data.cityofnewyork.us/d/enfh-gkve. Retrieved 2026-10-23. 396 properties.
5. OpenStreetMap contributors. *OpenStreetMap*: places via the Overpass API (76,712 amenity, shop, tourism, leisure and historic features) and the walking network via OSMnx (122,092 Manhattan edges). © OpenStreetMap contributors, ODbL. Retrieved 2026-10-23.
6. NYC 311. *311 Service Requests from 2010 to Present*, complaint types beginning with "Noise". NYC Open Data, https://data.cityofnewyork.us/d/erm2-nwe9. Window 2025-10-23 to 2026-10-23. 177,034 requests.
7. NYC Office of Technology and Innovation. *NYC Planimetric Database: Sidewalk*. NYC Open Data, https://data.cityofnewyork.us/d/52n9-sdep. Retrieved 2026-10-23. 9,730 polygons.
8. NYC Department of Transportation. *Seating Locations*. NYC Open Data, https://data.cityofnewyork.us/d/esmy-s8q5. Retrieved 2026-10-24. 1,194 locations.
9. NYC Department of Transportation. *Pedestrian Ramp Locations*. NYC Open Data, https://data.cityofnewyork.us/d/ufzp-rrqu. 23,668 ramps.
10. NYC Department of Transportation. *Bi-Annual Pedestrian Counts*. NYC Open Data, https://data.cityofnewyork.us/d/cqsj-cfgu. Retrieved 2026-11-10. 36 Manhattan locations. **Used only for validation (H3b).**
11. NYPD. *Motor Vehicle Collisions – Crashes*. NYC Open Data, https://data.cityofnewyork.us/d/h9gi-nx95. Window 2023-10-24 to 2026-10-23, pedestrian injured or killed. 4,204 crashes.
12. NYPD. *NYPD Complaint Data Historic* (qgea-i56i) and *Current Year to Date* (5uac-w243). NYC Open Data. Felonies and misdemeanours. Retrieved 2026-10-24. 171,188 complaints.
13. NYC Department of City Planning. *Waterfront Public Access Areas*. NYC Open Data, https://data.cityofnewyork.us/d/388s-pnvc. Open or partially open. 42 areas.
14. NYC Office of Technology and Innovation. *NYC Planimetric Database: Hydrography*. NYC Open Data, https://data.cityofnewyork.us/d/pjs3-c3z5. Rivers, bays and channels. 86 features.
15. NYC DOHMH. *NYC Community Air Survey, annual NO₂*. NYC Open Data, https://data.cityofnewyork.us/d/c3uy-2p5r. Context only; not scored.
16. Metropolitan Transportation Authority. *MTA Subway Entrances and Exits: 2024*. data.ny.gov, https://data.ny.gov/d/i9wp-a4ja. Entry allowed. 840 entrances.
17. U.S. Census Bureau. *American Community Survey 2020–2024 5-year estimates*, table **B19013** (median household income), New York County census tracts. Retrieved 2026-12-10 via the Census Reporter API (https://api.censusreporter.org), release `acs2024_5yr`. 310 tracts, 298 with an estimate. File: `data/external/acs2024_5yr_B19013_manhattan_tracts.json`.
18. U.S. Census Bureau. *American Community Survey 2020–2024 5-year estimates*, table **B01003** (total population), New York County census tracts. Retrieved 2026-12-10 via the Census Reporter API, release `acs2024_5yr`. 310 tracts, 304 with a non-zero population. File: `data/external/acs2024_5yr_B01003_manhattan_tracts.json`. Used for residential density in H3a.
19. U.S. Census Bureau. *2023 Cartographic Boundary File, Census Tracts, New York (cb_2023_36_tract_500k)*. https://www2.census.gov/geo/tiger/GENZ2023/shp/. Retrieved 2026-12-10. File: `data/external/cb_2023_36_tract_500k.zip`.

Basemap tiles on the web page: © OpenStreetMap contributors © CARTO.

Specified but **not acquired**: the 2021 NYC land-cover raster (TNC / UVM; tree canopy and impervious surface). These two indicators are N/A everywhere and never enter a score.

## 3. How the street scores were built (upstream pipeline, `code/street_scores/`)

1. **Spatial unit.** Each walkable LION segment, projected to EPSG:32618 (metres).
2. **Indicators.** 22 indicators were computed along each segment, sampled every 20–40 m along the centreline; 20 are scored and 2 (DOT pedestrian counts, NO₂) are kept for validation or context:
    - distance-decay (Gaussian) proximity to landmarks, cultural venues, food and retail places, and scenic places;
    - tree density within 30 m, using an 80 m minimum length;
    - share of sample points inside parks or sidewalks;
    - network walking distance to seating, the waterfront and subway entrances;
    - intensity of complaints and crashes within 150 m;
    - roadway width, junction counts, route directness, distance to highways.

    Method, unit and direction for each indicator are in `code/street_scores/spec.py`.

3. **Percentiles.** Each indicator is ranked 0–100 among all segments of Manhattan, Brooklyn and western Queens together (77,349 segments). Ties take the lowest rank, and indicators where lower is better are reversed. A missing value stays missing and is never 0.
4. **Qualities.** Each of the 12 qualities is the equal-weight mean of its available indicator percentiles.
5. **Tests.** 19 unit tests pass (`src/data/dimensions/test_report.txt`), including recomputing the exported scores from the indicator file and an independent brute-force check of the landmark indicator.

## 4. Analysis for this project (`analysis/ym3178_methodology.ipynb`)

All numbers on the web page and the slides come from this notebook, which writes `web/data/*.json` and `analysis/ym3178_results.json`. The page reads those files and contains no hard-coded results.

**§2 Join to census tracts.** Each segment's midpoint is assigned to the census tract that contains it (10,507 of 10,533 matched; the other 26 midpoints fall outside every tract polygon). Residential density = B01003 population ÷ tract land area (km²).

**§3 H1, space.**

- η² = Σ nₖ(x̄ₖ − x̄)² / Σ(xᵢ − x̄)², the between-group share of segment-level variance, for each quality.
- Groupings: 12 community districts (10,049 segments with a district); 310 census tracts (10,507 segments); and a null in which tract labels are shuffled across segments, keeping tract sizes (20 shuffles, seed 42).
- Results: districts 5–31 %, tracts 27–87 %, random groups about 3 % for every quality. Patchiest at tract scale: Nature 27 %, Spatial Comfort 42 %, Quiet & Relax 42 %. Most tract-bound: Environment 87 %, which is driven by distance to highways.
- Reading: big districts are mixed inside, but quality clusters at the scale of a few blocks, far above chance.

**§4 H2, society.**

- Tracts with ≥ 5 segments, an income estimate and residents: 294. Quintile median incomes: $39,000, $74,000, $121,000, $162,000, $207,000.
- Spearman ρ between median income and each tract-mean quality; Benjamini–Hochberg q across the 12 tests. Gap = mean of the richest 20 % of tracts minus the poorest 20 %.

| Quality | ρ | q | Gap (points) |
|---|---|---|---|
| Architecture | +0.43 | < 0.001 | +22.2 |
| Urban Vibrancy | +0.35 | < 0.001 | +11.9 |
| Food & Retail | +0.33 | < 0.001 | +15.9 |
| Culture | +0.31 | < 0.001 | +19.1 |
| Transit Connectivity | +0.24 | < 0.001 | +9.8 |
| Quiet & Relax | +0.23 | < 0.001 | +6.9 |
| Environment | +0.10 | 0.14 | +7.4 |
| Scenic & Visual | +0.10 | 0.14 | +4.4 |
| Walkability | +0.09 | 0.19 | +4.3 |
| Access & Safety | +0.04 | 0.44 | +4.1 |
| Nature | −0.06 | 0.32 | −0.9 |
| Spatial Comfort | −0.07 | 0.31 | −0.8 |

- Indicator level: mapped or designated features follow income (landmark lots ρ = +0.40, OSM food places +0.38, vibrancy index +0.36, cultural venues +0.31). The built street features tested do not: street width +0.05, sidewalk share −0.02, distance to seating +0.04, junctions +0.02, street trees +0.03 (all p > 0.3). One built feature is an exception: curb-ramp coverage rises with income (ρ = +0.19, p = 0.001).

**§5 H3, data.**

- **(a) Reporting test.** Rank regression on the 294 tracts (all variables rank-standardized): indicator ~ log income + vibrancy index + food places + road width + distance to a highway + subway entrances + residential density. The income coefficient β is compared with the raw Spearman ρ.

| Indicator | ρ with income, raw | β, controls held fixed | p | R² |
|---|---|---|---|---|
| Noise complaints | −0.45 | −0.54 | 6 × 10⁻²⁴ | 0.44 |
| Crime reports | −0.19 | −0.46 | 3 × 10⁻²⁰ | 0.50 |
| Pedestrian-injury crashes | +0.03 | −0.22 | 9 × 10⁻⁶ | 0.42 |

   Noise complaints are more common in poorer tracts than their street activity and density predict. But crime and crash records show the same pattern once the controls are in, so this test cannot fully separate a real difference from a difference in reporting. Noise is the strongest case, not a proof.

- **(b) Foot-traffic truth.** Spearman ρ between DOT people-per-hour and each indicator at the 36 count sites: vibrancy index −0.02, OSM food places +0.05, subway entrances +0.45 (p = 0.006). The vibrancy score describes where places are mapped, not where people walk.
- **(c) Trees.** Of the 410 segments lying ≥ 90 % inside parks, 307 (75 %) record zero trees; their median Nature score is 49.4. The Forestry inventory records street trees, not park woodland.

## 5. Limits: what the data cannot say

- **Modifiable areal unit problem (MAUP).** η² and every tract-level correlation depend on the boundaries used. Districts and tracts already give very different answers to H1; other zonings would give others.
- **Ecological inference.** Income is a tract median and scores are tract means. The results describe places, not the residents of those places or the people walking their streets. ACS margins of error are large for some tracts.
- **Reporting vs reality.** The H3a controls hold only a few measured street features fixed. Because crime and crash records also follow income after controls, the test cannot fully separate real differences from reporting.
- **No sound or canopy data.** Quiet is built only from complaints, and Nature only from street trees and park adjacency. No noise sensors or tree-canopy raster entered any score, and no walker has rated these streets.
- **Validation is thin.** Only 36 DOT count sites observe footfall, and they sit on busy corridors.
- **Time windows differ:** 311 covers 12 months, crashes 3 years, and the tree inventory and OSM are snapshots.

## 6. Tools

- Python 3 (pandas, GeoPandas, Shapely, SciPy, NumPy, Matplotlib) and Jupyter.
- MapLibre GL JS for the web map; the charts are hand-built SVG.
- Claude (Anthropic) was used as a coding assistant for the analysis notebook, the web page and this report. All figures are produced by the code in this repository.

## Appendix: code

The full analysis code, with its printed outputs, follows (`analysis/ym3178_methodology.ipynb`). The upstream pipeline is in `code/` (see `code/README.md`).
