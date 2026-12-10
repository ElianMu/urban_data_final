# What the Shortest Walk Misses

**PLA6619 Urban Data · Term Project · Yizhang Mu (ym3178) · Fall 2026**

Your map app sends you down the quickest street. This project scores all 10,533 street segments in Manhattan on 12 qualities of a walk, using 18 public datasets. It then tests three things:

- whether a slightly longer walk is really better;
- whose city the data describes;
- what the data cannot see.

**Start here:** open [`ym3178_final_story.html`](ym3178_final_story.html), the interactive deliverable. It needs an internet connection for the map tiles. To view it locally, run `python3 -m http.server` in this folder and go to `http://localhost:8000/ym3178_final_story.html`.

## File catalog

| File | Part of the submission |
|---|---|
| `ym3178_final_story.html` | **Final deliverable.** Interactive web page: trip map with three walker profiles, street map of the 12 qualities, and charts for H1, H2, H3 and the data checks. |
| `web/story.js`, `web/story.css` | Code and styling for the web page (MapLibre GL maps and hand-built SVG charts). |
| `web/data/*.json`, `web/data/segments.geojson` | Data the web page draws. All of it is written by the methodology notebook. |
| `ym3178_methodology_report.pdf` | **Methodology report:** question and hypotheses, the 18 data sources with citations, methods, results, limits. Appendix: all analysis code with its outputs. |
| `report/ym3178_methodology_report.md`, `.html` | Source of the report PDF. |
| `analysis/ym3178_methodology.ipynb` | **All analysis code** for this project, executed with outputs. It produces every number on the web page. |
| `analysis/ym3178_methodology.py` | The same notebook as a plain Python script. |
| `code/` | Upstream pipeline from the STROLLANE repository, which built the street scores and runs the router (see `code/README.md`). |
| `data/external/` | Outside data added for this project: ACS 2020–2024 median household income by census tract, and 2023 census tract boundaries. |
| `figures/ym3178_h1_district_medians.png` | Static figure: median score of each quality by community district. |
| `ym3178_README.txt` | Plain-text version of this catalog. |
| `slides_assets/` | Images used by the Google Slides version of the presentation (maps, charts, QR codes). |
| `ym3178_presentation.pptx`, `ym3178_presentation.pdf` | **Presentation slides** for the 12/11 talk (5 slides, 3 minutes; speaker script in the slide notes). |

## Reproduce

1. Clone [github.com/ElianMu/strollane](https://github.com/ElianMu/strollane), which holds the street data and the routing network.
2. Run the notebook:

```bash
STROLLANE_SRC=/path/to/strollane/src jupyter nbconvert --to notebook --execute analysis/ym3178_methodology.ipynb
```

Requirements: Python 3 with pandas, geopandas, shapely, scipy, numpy, matplotlib and jupyter. The routing engine uses only the Python standard library.

## Related

The same data runs the STROLLANE walking app: [elianmu.github.io/strollane](https://elianmu.github.io/strollane/).
