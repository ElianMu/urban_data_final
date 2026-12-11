# Can City Data Measure the Walking Experience? Methodology Report

**PLA6619 Urban Data · Term Project · Yizhang Mu (ym3178) · December 2026**

Deliverable: the web presentation `ym3178_presentation.html` (link in `ym3178_website_link.docx`) · Code: `analysis/ym3178_final.ipynb` · Street data: the STROLLANE pipeline (github.com/ElianMu/strollane).

## 1. Context and path

STROLLANE, my capstone, uses NYC open data to score the walking experience of every Manhattan street on twelve qualities, and recommends routes from those scores. As agreed in the proposal feedback, this course project is its **proof of concept**: Manhattan only, judged on data extraction, cleaning and analysis.

A score is only useful if it matches what people really do. Of the twelve qualities, two have observed behaviour in open data to compare against, so the project tests those two, each against its own truth:

**Research question.** Can city data measure the walking experience? Specifically: (1) to what extent does subway entrance data reflect *transit convenience*, and (2) to what extent do mapped shops and venues reflect *street vibrancy*?

**Hypotheses.** Both can, and each is checked against its own observed data:

- **H1 · Transit.** Streets with a high Transit Connectivity score (built from MTA subway entrances: how many within 400 m, how far to the nearest) sit by stations that people really use more, measured by MTA ridership.
- **H2 · Vibrancy.** Streets with a high Urban Vibrancy score (built from OpenStreetMap shops and venues within 150 m) have more people walking, measured by NYC DOT pedestrian counts.

An earlier draft tested subway entrances against pedestrian counts, but footfall measures liveliness, not how easy the subway is to reach, so Transit now has its own truth. Both truths record behaviour, not feelings; neither is used in any score, so the tests are not circular.

## 2. Data extraction

The STROLLANE pipeline loaded 17 sources (Table 3) onto 10,533 street segments (1,033 km), cut from NYC LION centrelines with highways, ramps, bridges and ferry lines removed, in UTM 18N metres (EPSG:32618). For this project I extracted the three tables the tests depend on through their open-data APIs:

- **MTA Subway Hourly Ridership (Beginning 2025)**. A year is tens of millions of rows, more than a proof of concept needs, so I sampled one ordinary week, 6–12 October 2025, summed per station on the server (123 Manhattan rows, 14.66 million entries), plus a second week, 5–11 May 2025, to check that one week is representative.
- **MTA Subway Entrances and Exits: 2024** (868 Manhattan records), which places each station on the street network.
- **NYC DOT Bi-Annual Pedestrian Counts**: 36 Manhattan sites, twelve periods over four rounds, October 2024 to May 2026.

## 3. Data cleaning

**Ridership.** The two MTA tables share a station complex ID; all 121 complexes with entrances matched. Two rows for the Roosevelt Island Tramway, reported in the same table, have no subway entrance and were dropped.

**Entrances.** Only entrances that allow entry were kept (840); 28 exit-only stairs bring no one in. No coordinates were missing; 10 duplicate coordinates were kept, since two stairs can share a geocoded point. Counting entrances within 400 m reproduces the pipeline on 10,527 of 10,533 segments.

**Stations to streets.** Transit Connectivity is a street score and ridership a station total, so each station was linked to every street whose midpoint lies within 400 m (about five minutes' walk) of one of its entry entrances (median 113 streets). Its Transit score is their mean.

**Counts.** Period totals were divided by period length (weekday AM 2 h, PM 3 h, Saturday midday 2 h). Zero or missing totals mean "not counted" and were dropped; all 36 sites had twelve valid periods. Each site's rate is the median of its periods (341 to 5,464 people per hour, median 2,168). Each site was snapped to the nearest segment within 30 m (largest snap 18.7 m), reproducing the pipeline's value to within 0.0003.

**Pipeline cleaning** (upstream): the tree inventory includes 11,703 dead and 4,401 unknown trees; NYPD complaint dates reach back to the year 1010, so 406 rows were rejected and 4 quarantined; 11 % of segments lack roadway width and are scored on what exists, never as zero.

## 4. Analysis

Each score was ranked against its truth with **Spearman's ρ**: ranks suit skewed counts and need no straight-line assumption. Every ρ carries a **permutation p** (10,000 shuffles) and a **bootstrap 95 % interval** (10,000 resamples), with a fixed seed.

| Hypothesis | Score vs observed truth | n | ρ | permutation p | 95 % interval | Result |
|---|---|---|---|---|---|---|
| H1 | Transit Connectivity vs subway entries in one week | 121 stations | +0.417 | < 0.0001 | +0.25 to +0.56 | supported |
| H2 | Urban Vibrancy vs people per hour | 36 sites | −0.028 | 0.870 | −0.41 to +0.34 | not supported |

*Table 1. The two tests (notebook §4, Figures 2–4).*

**Robustness** (Table 2). A second week ranks the stations almost identically (ρ = 0.991 between weeks) and gives the same H1 result. H1 holds within 200 m but fades at 800 m, where each catchment spans much of Midtown or Downtown and station averages converge. It is strongest on the raw entrance count, partly because busy stations have many entrances. H2 stays near zero however the vibrancy data is cut.

| Variant | ρ | permutation p | 95 % interval |
|---|---|---|---|
| H1 · second week (5–11 May 2025) | +0.405 | < 0.001 | +0.24 to +0.55 |
| H1 · streets within 200 m | +0.511 | < 0.001 | +0.34 to +0.65 |
| H1 · streets within 800 m | +0.145 | 0.113 | −0.03 to +0.31 |
| H1 · entry entrances per station | +0.740 | < 0.001 | +0.62 to +0.83 |
| H2 · raw vibrancy index | −0.022 | 0.899 | −0.40 to +0.35 |
| H2 · OSM place count only | −0.069 | 0.687 | −0.39 to +0.27 |
| H2 · OSM place variety only | +0.036 | 0.832 | −0.31 to +0.39 |

*Table 2. Robustness checks (notebook §4b; 2,000 resamples each).*

## 5. Results and use

The answer is **partly**. Transit: yes, subway entrance data partly reflects transit convenience (H1 supported). Vibrancy: no, shop and venue listings show where places are recorded, not where people walk (H2 not supported). For STROLLANE, the Transit score can be trusted and the Vibrancy score should be flagged as unverified, with Urban Vibrancy rebuilt from activity data and tested on new count rounds.

**Response to the proposal feedback.** As suggested, I narrowed the project to a proof of concept: Manhattan, and the two qualities with observed truth in open data. The questions on landmark types, tree granularity and network analysis concern the full app and are left to the capstone. In brief, its pipeline uses designated LPC individual landmark lots only, street trees from the Forestry inventory, and walking distances computed once on the OpenStreetMap walking graph. The interactive element is the website: hovering a station or count site shows its name and observed value.

## 6. Limitations

- **Behaviour, not feelings.** Ridership shows people use a station, not that reaching it is pleasant; counts show how many walk, not how it feels.
- **Ridership is also demand.** Large stations sit where jobs and visitors are, so H1 shows the score points to well-used stations, not why.
- **Samples.** Two weeks of ridership; 36 count sites on busy corridors, enough to show no clear relationship for Vibrancy, not to rule out a weak one.
- **Ten qualities untested.** They need other observed data (canopy imagery, noise sensors) or ratings from app users.
- **Manhattan only**, as scoped.

## Data sources and tools

| Source | Publisher | Link | Retrieved | Records |
|---|---|---|---|---|
| Subway Hourly Ridership: Beginning 2025 | MTA | data.ny.gov/d/5wq4-mkjj | 2026-12-11 | 2 weeks, 123 stations |
| Bi-Annual Pedestrian Counts | NYC DOT | data.cityofnewyork.us/d/cqsj-cfgu | 2026-11-10 | 36 |
| Subway Entrances and Exits: 2024 | MTA | data.ny.gov/d/i9wp-a4ja | 2026-12-10 | 868 (840 entry) |
| Street Centerline (LION) | NYC DCP | data.cityofnewyork.us/d/inkn-q76z | 2026-10-23 | 10,533 segments |
| Points of interest; pedestrian network | OpenStreetMap contributors (ODbL), via Overpass API and OSMnx | openstreetmap.org | 2026-10-23 | 76,712 places; 122,092 edges |
| Forestry Tree Points | NYC Parks | data.cityofnewyork.us/d/hn5i-inap | 2026-10-23 | 174,207 |
| Parks Properties | NYC Parks | data.cityofnewyork.us/d/enfh-gkve | 2026-10-23 | 396 |
| Individual Landmark Lots | NYC LPC | LPC ArcGIS FeatureServer Ind_Landmark_Lots_POLY | 2026-10-23 | 995 |
| 311 Service Requests (noise) | NYC 311 | data.cityofnewyork.us/d/erm2-nwe9 | 2026-10-23 | 177,034 |
| Planimetric Sidewalk; Hydrography | NYC OTI | data.cityofnewyork.us/d/52n9-sdep; /d/pjs3-c3z5 | 2026-10-23/24 | 9,730; 86 |
| Seating Locations; Pedestrian Ramps | NYC DOT | data.cityofnewyork.us/d/esmy-s8q5; /d/ufzp-rrqu | 2026-10-24 | 1,194; 23,668 |
| Motor Vehicle Collisions — Crashes | NYPD | data.cityofnewyork.us/d/h9gi-nx95 | 2026-10-23 | 4,204 |
| Complaint Data Historic + YTD | NYPD | data.cityofnewyork.us/d/qgea-i56i; /d/5uac-w243 | 2026-10-24 | 171,188 |
| Waterfront Public Access Areas | NYC DCP | data.cityofnewyork.us/d/388s-pnvc | 2026-10-24 | 42 |
| NYCCAS annual NO₂ (context only) | NYC DOHMH | data.cityofnewyork.us/d/c3uy-2p5r | 2026-11-10 | 12 |
| Land Cover 2021 (not acquired) | TNC / UVM | data.cityofnewyork.us/d/he6d-2qns | — | — |

*Table 3. Every source in the pipeline manifest, with the three extracted here listed first.*

**Tools.** Python 3 with pandas, GeoPandas and Shapely (spatial joins, 30 m and 400 m queries in EPSG:32618), SciPy (Spearman ρ), Matplotlib (Figures 1–4), OSMnx (walking graph; Boeing 2017), and D3 with canvas for the web presentation.

**References.** Boeing, G. (2017). OSMnx: New methods for acquiring, constructing, analyzing, and visualizing complex street networks. *Computers, Environment and Urban Systems*, 65, 126–139. · Spearman, C. (1904). The proof and measurement of association between two things. *American Journal of Psychology*, 15(1), 72–101. · NYC DOT (n.d.). *Bi-Annual Pedestrian Counts: readme*. nyc.gov/html/dot/downloads/pdf/bi-annual-ped-count-readme.pdf.
