# Can City Data Measure the Walking Experience? A STROLLANE Proof of Concept

**PLA6619 Urban Data · Term Project · Yizhang Mu (ym3178) · Fall 2026**

STROLLANE, my capstone, scores every Manhattan street (10,533 segments) on twelve walking qualities built from New York City open data. This project checks two of those scores against what people actually do:

- **H1:** the Transit Connectivity score, compared with MTA subway ridership at 121 stations. **Supported**, ρ +0.42.
- **H2:** the Urban Vibrancy score, compared with NYC DOT pedestrian counts at 36 sites. **Not supported**, ρ −0.03.

## For the instructor: the submission folder

**[`ym3178_submission/`](ym3178_submission)** holds everything to grade. Download it, or download this repository as a ZIP and open that folder.

| File | Part of the submission |
|---|---|
| `ym3178_final.ipynb` | **Code.** The executed notebook, with comments: data extraction, cleaning, analysis and all four figures. |
| `ym3178_website_link.docx` | **Deliverable.** Link to the interactive website. |
| `ym3178_presentation.pdf` | **Presentation slides** for the 11 December talk (6 slides). |
| `ym3178_methodology_report.pdf` | **Methodology.** Data, geospatial steps, tests, summary tables and cited sources. The notebook is appended. |
| `ym3178_figures/` | The four figures the notebook writes. |
| `ym3178_data/` | The four raw tables the notebook cleans: MTA subway ridership for two sample weeks, MTA subway entrances, and NYC DOT pedestrian counts. |
| `ym3178_README.docx` | The file list. |

Website: <https://elianmu.github.io/urban_data_final/ym3178_final_story.html>
Presentation version (arrow keys to advance, N for speaker notes): <https://elianmu.github.io/urban_data_final/ym3178_presentation.html>

## Rest of this repository

| Path | What it is |
|---|---|
| `ym3178_final_story.html`, `ym3178_presentation.html`, `web/` | The website: page, D3 code and styles, and the data it draws (`web/data/`). |
| `analysis/ym3178_final.ipynb`, `.py` | The project notebook (same as in the submission folder) and its plain-Python source. |
| `analysis/ym3178_methodology.ipynb`, `.py` | Data preparation: exports the STROLLANE street scores into `web/data/` for the maps. It also holds an earlier exploration (scores by district and income) that is not part of the final argument. |
| `analysis/ym3178_build_report.py`, `report/` | Builds the methodology report PDF from `report/ym3178_methodology_report.md`. |
| `data/external/` | The raw tables above, plus census tract data used by the data-preparation notebook. |
| `figures/` | Figures 1–4, plus two from the earlier exploration. |
| `slides/` | The presentation as PowerPoint (`ym3178_presentation.pptx`, speaker script in the notes), the six slide images in `slides/deck/`, used for the PDF, the PPTX and the Google Slides copy, and earlier drafts in `slides/old/`. |
| `code/` | The upstream STROLLANE pipeline that built the street scores (see `code/README.md`). |

## Reproduce

1. Clone [github.com/ElianMu/strollane](https://github.com/ElianMu/strollane), which holds the street scores.
2. Run the notebook from the `analysis/` folder:

```bash
STROLLANE_SRC=/path/to/strollane/src jupyter nbconvert --to notebook --execute ym3178_final.ipynb
```

Requirements: Python 3 with pandas, geopandas, shapely, scipy, numpy, matplotlib and jupyter. When the open-data APIs cannot be reached, the notebook uses the saved copies in `data/external/`.
