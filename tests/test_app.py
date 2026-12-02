"""Route checks with Flask's test client: python -m pytest tests (or python tests/test_app.py)."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app import app  # noqa: E402

c = app.test_client()


def test_meshes():
    r = c.get("/api/meshes")
    assert r.status_code == 200
    meshes = r.get_json()
    assert [m["model_id"] for m in meshes] == ["chair_0884", "chair_0885", "chair_0886", "chair_0866", "chair_0869"]
    assert meshes[0]["vertices"] == 453 and meshes[0]["triangles"] == 688  # same as the Colab run


def test_geometry_matches_summary():
    for m in c.get("/api/meshes").get_json():
        g = c.get(f"/api/meshes/{m['model_id']}").get_json()
        assert len(g["vertices"]) == m["vertices"] and len(g["triangles"]) == m["triangles"]
        assert max(max(t) for t in g["triangles"]) < m["vertices"]


def test_bad_ids_and_categories():
    assert c.get("/api/meshes/chair_9999").status_code == 404
    assert c.get("/api/meshes/..%2Fapp.py").status_code == 404
    assert c.get("/api/furniture?category=Nope").status_code == 400


def test_furniture_counts():
    allrows = c.get("/api/furniture").get_json()
    assert len(allrows) == 3694
    chairs = c.get("/api/furniture?category=Chairs").get_json()
    assert len(chairs) == 481
    assert sum(r["item_type"] == "chair" for r in chairs) == 182
    cats = c.get("/api/furniture/categories").get_json()
    assert sum(x["n"] for x in cats) == 3694
    assert all(r["width_cm"] is None or r["width_cm"] > 0 for r in allrows)  # missing stays missing, never 0


def test_page_and_health():
    assert c.get("/").status_code == 200
    h = c.get("/healthz").get_json()
    assert h == {"status": "ok", "meshes": 5, "furniture_rows": 3694}


if __name__ == "__main__":
    for name, fn in list(globals().items()):
        if name.startswith("test_"):
            fn()
            print("ok", name)
