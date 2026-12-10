# Upstream pipeline code (copied for the methodology appendix)

These files are copied unchanged from the STROLLANE repository (github.com/ElianMu/strollane,
commit acf69766, folder `src/`). They built the data that `analysis/ym3178_methodology.ipynb` reads.
The notebook holds all analysis written specifically for this term project.

| Folder | Source path in STROLLANE | What it does |
|---|---|---|
| `street_scores/` | `src/scripts/dimensions/` | Downloads the public sources, computes the 22 street indicators along every LION segment (EPSG:32618), ranks them as percentiles over 77,349 segments, and averages them into the 12 dimension scores (`spec.py` = the indicator table; `indicators.py` = the geometry; `scoring.py` = percentiles and aggregation; `combine_areas.py` = the three-borough scale). |
| `network/` | `src/scripts/` | Builds the OpenStreetMap walking network (OSMnx) and compiles it for the router. |
| `routing/` | `src/routing/` | The routing engine (Python standard library only). `engine.py` generates candidate routes, scores them on the 12 dimensions and ranks them with `utility = Σ w·fit / Σ w − 0.4 × detour %`. |
| `benchmark/` | `src/benchmarks/` | The 228-run route benchmark used for H2, and its 19 origin–destination pairs. |

To re-run: clone the STROLLANE repository and run the scripts from its `src/` folder. The large
inputs (network, source caches) are in that repository, not here.
