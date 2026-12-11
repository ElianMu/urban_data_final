# Can City Data Reflect Real Walking? Methodology Report

**PLA6619 Urban Data · Term Project · Yizhang Mu (ym3178) · December 2026**

Deliverable: the web presentation `ym3178_presentation.html` (link in `ym3178_website_link.docx`) · Code: `analysis/ym3178_final.ipynb` · Street data: the STROLLANE pipeline (github.com/ElianMu/strollane).

## 1. Context and path

STROLLANE, my capstone, scores every Manhattan street on twelve walking qualities and recommends routes. As agreed in the proposal feedback, this course project is its **proof of concept**: Manhattan only, judged on data extraction, cleaning and analysis.

The project took several turns. My first questions asked whether open data described *walking experience* or *whose city* it described. Neither could be tested: experience is not recorded anywhere street by street, and comparing twelve scores built by my own rules with each other risks finding only my rules. The final question is narrower and testable because both sides are measured independently:

**Research question.** Can NYC city data reflect how people really walk on a street?

**Main hypothesis.** Partly: data on what is *built* can; data on what is only *listed* cannot.

- **H1 · Built.** Subway entrances (feeding *Transit Connectivity*) track how many people walk on a street.
- **H2 · Listed.** Mapped shops and venues (feeding *Urban Vibrancy*) do not.

"How people walk" is measured as **people per hour**. It is how many walk, not how the walk feels.

## 2. Data extraction

Ground truth is the NYC DOT Bi-Annual Pedestrian Counts, the only observed footfall in the pipeline. It is never used in any score, so the test is not circular. The STROLLANE pipeline loaded 17 sources (Table 3) onto 10,533 street segments (1,033 km), cut from NYC LION centrelines with highways, ramps, bridges and ferry lines removed, in UTM 18N metres (EPSG:32618). For this project I re-extracted the two tables the tests depend on: the DOT counts (36 Manhattan sites, twelve periods over four rounds, October 2024 to May 2026) and the MTA subway entrances, downloaded again from the data.ny.gov API on 10 December 2026 (868 Manhattan records).

## 3. Data cleaning

**Counts.** Period totals were divided by period length (weekday 7–9 AM: 2 h; weekday 4–7 PM: 3 h; Saturday 12–2 PM: 2 h). Zero or missing totals mean "not counted", so they are dropped, not read as zero people; all 36 sites had twelve valid periods. Each site's rate is the median of its periods, so one unusual day cannot dominate. Rates range from 341 to 5,464 people per hour (median 2,168).

**Sites to streets.** Each count is a mid-block screenline, so it was attached to the nearest segment within 30 m (largest snap 18.7 m), close enough to avoid cross streets. My recomputation reproduces the pipeline's stored value to within 0.0003 people per hour.

**Entrances.** Only entrances that allow entry were kept (840); 28 exit-only stairs were dropped because they bring no one onto a street. No coordinates were missing; 10 duplicate coordinates were kept and counted, since two stairs can share a geocoded point. Counting entrances within 400 m reproduces the pipeline on 10,527 of 10,533 segments and on all 36 test sites.

**Pipeline cleaning** (upstream, summarised because it shaped every score): the tree inventory's "full" records include 11,703 dead and 4,401 unknown trees; NYPD complaint dates reach back to the year 1010, so 406 rows were rejected and 4 reports dated before their incident quarantined; 11 % of segments have no roadway width and are scored on what exists, never as zero.

## 4. Analysis

Each predictor was ranked against people per hour with **Spearman's ρ**. Ranks suit skewed counts and need no straight-line assumption. With only 36 sites, every ρ carries a **permutation p** (10,000 shuffles of the counts) and a **bootstrap 95 % interval** (10,000 resamples of the sites), with a fixed seed so results reproduce.

| Hypothesis | Predictor | ρ | permutation p | 95 % interval | Result |
|---|---|---|---|---|---|
| H1 · Built | Subway entrances within 400 m | +0.447 | 0.0055 | +0.09 to +0.73 | supported |
| H2 · Listed | Vibrancy index, OSM places within 150 m | −0.022 | 0.896 | −0.40 to +0.35 | supported |

*Table 1. The two tests (notebook §4, Figures 2, 3 and 5).*

**Robustness** (Table 2). H1 holds at 200 m and weakens at 800 m, as expected when entrances a ten-minute walk away count as "nearby". H2 is not hidden by mixing count with variety: neither half relates to footfall.

| Variant | ρ | permutation p | 95 % interval |
|---|---|---|---|
| Subway entrances within 200 m | +0.426 | 0.0085 | +0.09 to +0.72 |
| Subway entrances within 800 m | +0.327 | 0.050 | −0.05 to +0.62 |
| OSM place count only | −0.069 | 0.694 | −0.39 to +0.25 |
| OSM place variety only | +0.036 | 0.841 | −0.31 to +0.40 |

*Table 2. Robustness checks (notebook §4b).*

**Whole qualities.** The same test on all twelve STROLLANE quality scores, Benjamini–Hochberg corrected, confirms the pattern: Transit Connectivity ρ = +0.489 (corrected p = 0.015), Urban Vibrancy ρ = −0.028 (0.87). One untested quality stands out: Access & Safety, ρ = −0.684 (0.0001). Crash and crime reports pile up where people are, so busy streets score as "unsafe". Like H2, this shows records following people rather than describing the street (Figure 4). It is reported as context, not a finding.

## 5. Results and use

The main hypothesis holds: city data reflects real walking **partly**. Built infrastructure tracks footfall; listings do not. For STROLLANE, this means relying on built data and rebuilding Urban Vibrancy from activity data such as MTA hourly subway ridership, which records people rather than shops.

**Response to the proposal feedback.** The feedback suggested narrowing the project to a proof of concept. I narrowed it to Manhattan and to the two of STROLLANE's twelve qualities that have real-world data to test against, Transit Connectivity and Urban Vibrancy; the other ten have no street-level ground truth in open data. The questions on landmark types, tree granularity and network analysis therefore concern the full app and are left to the capstone. In brief, its pipeline uses designated LPC individual landmark lots only, street trees from the Forestry inventory (park woodland is not recorded), and walking distances computed once on the OpenStreetMap walking graph so routing never searches the whole city. The interactive element here is the website: hovering a count site or a scatterplot dot shows its street and people per hour.

## 6. Limitations

- **Thirty-six sites**, chosen by DOT on busy corridors, so quiet residential streets are absent. That is enough to detect H1, not to rule out a weak H2 effect.
- **Counts are not experience.** Ten qualities (trees, quiet, safety …) have no street-level ground truth; the next step is ratings from app users.
- **No re-fitting on these sites.** Trying predictors until one matches these counts would overfit; a rebuilt Vibrancy must be tested on new rounds or ratings.
- **Manhattan only**, as scoped.

## Data sources and tools

| Source | Publisher | Link | Retrieved | Records |
|---|---|---|---|---|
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

*Table 3. Every source in the pipeline manifest, with the two re-extracted here listed first.*

**Tools.** Python 3 with pandas, GeoPandas and Shapely (spatial joins, 30 m and 400 m queries in EPSG:32618), SciPy (Spearman ρ, Benjamini–Hochberg), Matplotlib (Figures 1–5), OSMnx (walking graph; Boeing 2017), and D3 with canvas for the web presentation.

**References.** Benjamini, Y. & Hochberg, Y. (1995). Controlling the false discovery rate. *Journal of the Royal Statistical Society B*, 57(1), 289–300. · Boeing, G. (2017). OSMnx: New methods for acquiring, constructing, analyzing, and visualizing complex street networks. *Computers, Environment and Urban Systems*, 65, 126–139. · Spearman, C. (1904). The proof and measurement of association between two things. *American Journal of Psychology*, 15(1), 72–101. · NYC DOT (n.d.). *Bi-Annual Pedestrian Counts: readme*. nyc.gov/html/dot/downloads/pdf/bi-annual-ped-count-readme.pdf.
