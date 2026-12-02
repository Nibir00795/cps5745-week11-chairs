# Five chairs in 3D, and what real chairs look like

CPS 5745 Week 11 activity, Md Jonayed Hossain Chowdhury. A Flask page that shows five ModelNet40
chair meshes in a Three.js viewer beside three linked D3 charts of the Kaggle IKEA Furniture data.

- **Live app:** https://cps5745-chairs-ikea.onrender.com/
- **Colab notebook:** https://colab.research.google.com/drive/1bEl2xSR4qsXvBv6YWfv6k0XpQQkeOS2q?usp=sharing
- **Source:** https://github.com/Nibir00795/cps5745-week11-chairs

## What the page shows

1. **The five chairs** (Three.js): mesh selector, rotate and zoom, wireframe and bounding-box toggles,
   and the measurements taken from each file (vertices, triangles, bounding box, surface area,
   watertightness, height-to-width and depth-to-width ratios).
2. **How tall for its width?** (D3 histogram): height ÷ width of IKEA products in the chosen category
   and item type, with the selected mesh and the other four marked, plus a percentile table.
3. **Price by category** (D3 range chart): 25th to 75th percentile and median price per IKEA category
   on a log scale. Click a row (or use the filters) to drive the other two charts.
4. **Width and height** (D3 scatter): each IKEA product in cm, with a line through the origin at the
   selected mesh's height-to-width ratio and a band for the range of all five meshes. Hover for
   details; click a dot to open the product page.

Controls: mesh selector, category filter, item-type filter, "highlight within ±10%" toggle,
tooltips on every chart, axis labels with units, source links in the footer.

## Units and honesty rules

- ModelNet40 coordinates are **model units**. They do not establish centimetres, so mesh lengths
  are never compared with IKEA centimetres. Only unit-free ratios are compared.
- Axis convention, checked by rendering each chair: Z is up, X is width, Y is depth.
- No mesh is matched to an IKEA product. The files share a topic, not an identifier.
- Prices are Saudi riyals (SAR) from the IKEA Saudi Arabia site, April 2020.

## Data

| Source | Details |
|---|---|
| Meshes | Five chairs (chair_0884, 0885, 0886, 0866, 0869) from ModelNet40 (Wu et al., CVPR 2015), taken from the [instructor's folder](https://drive.google.com/drive/folders/1i8I1LW76CKk8ZkmxFJRdoC1e-qOMSxCi). Each OFF file is checked against the byte count and SHA-256 listed in the course notebook. |
| Furniture | [IKEA Furniture on Kaggle](https://www.kaggle.com/datasets/ahmedkallam/ikea-sa-furniture-web-scraping), file `IKEA_SA_Furniture_Web_Scrapings_sss.csv`, snapshot of ikea.com/sa as of 2020-04-20, single version, downloaded 2026-12-02. 3,694 rows, 14 columns, 2,962 unique products. Kaggle lists the license as "Other (specified in description)" but the description names none, so the raw CSV is **not** committed; the app ships only the cleaned fields it displays. |

Columns kept (units): item_id, name, category, item_type (added), price_sar (SAR), old_price_sar
(SAR), sellable_online, other_colors, short_description, designer, width_cm, depth_cm, height_cm
(cm), link. Missing values: width 589, depth 1,463, height 988, designer 143. The full cleaning
log is in `data/sources.json` and at `/api/sources`.

## Routes

| Route | Returns |
|---|---|
| `GET /` | the page |
| `GET /api/meshes` | measurements for the five chairs |
| `GET /api/meshes/<model_id>` | vertices and triangles for one chair (404 for any other id) |
| `GET /api/furniture[?category=Chairs]` | cleaned IKEA records (400 for an unknown category) |
| `GET /api/furniture/categories` | per-category counts and price quartiles |
| `GET /api/sources` | provenance and cleaning log |
| `GET /healthz` | liveness check |

## Run locally

```bash
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python app.py                      # http://localhost:5000
python tests/test_app.py           # route checks
```

## Rebuild the data (optional)

```bash
pip install -r requirements-prep.txt
# put the five OFF files in raw_meshes/ (already included) and the Kaggle CSV in data_raw/
python prep/export_meshes.py       # writes data/meshes/*.json and data/mesh_summary.json
python prep/prepare_ikea.py        # writes data/ikea_clean.json, ikea_categories.json, sources.json
```

## Deploy on Render (free CPU web service)

1. Push this folder to a public GitHub repository.
2. In Render: New > Blueprint (or Web Service) > connect the repository. `render.yaml` sets the build
   command `pip install -r requirements.txt` and the start command
   `gunicorn app:app --bind 0.0.0.0:$PORT --workers 2`.
3. Open the URL and check `/healthz`. The free tier sleeps when idle, so the first request after a
   pause can take about 30 seconds.

## Third-party code

Three.js r160 and D3 v7.9.0 are vendored in `static/vendor/` with their licenses (MIT and ISC),
so the page does not depend on a CDN.
