"""Five ModelNet40 chairs beside real IKEA furniture data.

One Flask page with JSON routes for real mesh geometry and the cleaned IKEA table.
All data is precomputed by the scripts in prep/ and read once at start-up; the app itself
needs only Flask (and gunicorn on the host).

Routes
  GET /                              the page
  GET /api/meshes                    measurements for the five chairs
  GET /api/meshes/<model_id>         vertices and triangles for one chair
  GET /api/furniture                 cleaned IKEA records (optional ?category=Chairs)
  GET /api/furniture/categories      per-category counts and price quartiles
  GET /api/sources                   dataset provenance and cleaning log
  GET /healthz                       liveness check for the host
"""
import json
from pathlib import Path

from flask import Flask, abort, jsonify, render_template, request

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data"

app = Flask(__name__)
app.json.sort_keys = False


def _load(name):
    return json.loads((DATA / name).read_text())


MESH_SUMMARY = _load("mesh_summary.json")
MESH_IDS = {m["model_id"] for m in MESH_SUMMARY}
FURNITURE = _load("ikea_clean.json")
CATEGORY_STATS = _load("ikea_categories.json")
SOURCES = _load("sources.json")
CATEGORIES = {c["category"] for c in CATEGORY_STATS}


@app.get("/")
def index():
    return render_template("index.html", sources=SOURCES)


@app.get("/api/meshes")
def meshes():
    return jsonify(MESH_SUMMARY)


@app.get("/api/meshes/<model_id>")
def mesh_geometry(model_id):
    # Only the five exported ids are served; anything else is a 404, never a file-system lookup.
    if model_id not in MESH_IDS:
        abort(404, description=f"Unknown mesh id: {model_id}")
    return app.response_class((DATA / "meshes" / f"{model_id}.json").read_text(),
                              mimetype="application/json")


@app.get("/api/furniture")
def furniture():
    category = request.args.get("category")
    if category is None or category == "All":
        return jsonify(FURNITURE)
    if category not in CATEGORIES:
        abort(400, description=f"Unknown category: {category}")
    return jsonify([r for r in FURNITURE if r["category"] == category])


@app.get("/api/furniture/categories")
def furniture_categories():
    return jsonify(CATEGORY_STATS)


@app.get("/api/sources")
def sources():
    return jsonify(SOURCES)


@app.get("/healthz")
def healthz():
    return {"status": "ok", "meshes": len(MESH_SUMMARY), "furniture_rows": len(FURNITURE)}


@app.errorhandler(400)
@app.errorhandler(404)
def json_error(error):
    return jsonify(error=error.description), error.code


if __name__ == "__main__":
    # Debug off: the Colab preview runs this in a background process.
    app.run(host="0.0.0.0", port=5000, debug=False)
