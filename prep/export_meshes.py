"""Export the five ModelNet40 chair meshes to JSON for the Flask app.

Reads the unchanged OFF files from raw_meshes/, checks each one against the byte count and
SHA-256 from the course notebook, loads it with trimesh (process=False, as in the notebook),
and writes:
  data/meshes/<model_id>.json   vertices + triangles for the Three.js viewer
  data/mesh_summary.json        measurements for the page and the D3 reference lines

Units: ModelNet40 coordinates are model units. They do not establish centimetres, so only
unit-free ratios (height / width, depth / width) are ever compared with real furniture.
Axis convention, checked by rendering each chair: Z is up, X is side to side (width),
Y is front to back (depth; the backrest sits at high Y).

Run from the project root:  python prep/export_meshes.py
"""
import hashlib
import json
from pathlib import Path

import numpy as np
import trimesh

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "raw_meshes"
OUT = ROOT / "data"
DRIVE_FOLDER = "https://drive.google.com/drive/folders/1i8I1LW76CKk8ZkmxFJRdoC1e-qOMSxCi"

# Exactly the five sources in CPS5745_Five_Meshes_Colab.ipynb (cell 3).
SOURCES = [
    {"model_id": "chair_0884", "drive_id": "1ZpT1uXSkNNT0UT42ylB676PQCt8kx5EY", "bytes": 18068,
     "sha256": "dc6d5168895b5e8b91e25e8e9506554856be8c43b9e87420bb62e978404380aa"},
    {"model_id": "chair_0885", "drive_id": "1y2IEM3p5dY99LP0Gctcda2Y4Jx-oMJDf", "bytes": 58306,
     "sha256": "a5b7251805961d9dc8059b1598f09107f83fc3fb45b30de40e79313685559bc2"},
    {"model_id": "chair_0886", "drive_id": "1x62E5DsiFvTqEmcJozQrSqJzvrB-A7Mp", "bytes": 131710,
     "sha256": "1f8e4b972088dc7579034e8f93d30c27fcfb6957e8b1494ceca439dcb3e99856"},
    {"model_id": "chair_0866", "drive_id": "1znn9XRNgbyWYDSfMMmq8_LTaM7j-D08m", "bytes": 107147,
     "sha256": "0736d01b8e2c883d384e42e9e84bbf3d4496284a63a077e145b62d06ffce7799"},
    {"model_id": "chair_0869", "drive_id": "1u-iLiUTV_JeLq2nqkE6Wee7o6gmcJsPK", "bytes": 45410,
     "sha256": "86f03419c765bc1d6eec5bbd65067ad3bf3b881b0badac52f57ba16c8e9b4275"},
]

# What each chair looks like, written after rotating it in the notebook viewer.
LOOKS = {
    "chair_0884": "dining chair with a tall straight back and a boxed seat",
    "chair_0885": "side chair with a tall back and curved (cabriole) legs",
    "chair_0886": "Adirondack-style lounge chair with a slanted slatted back and wide arms",
    "chair_0866": "swivel office chair with a curved back, arms and a five-star base on casters",
    "chair_0869": "armchair with a curved, wrap-around back",
}


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main() -> None:
    (OUT / "meshes").mkdir(parents=True, exist_ok=True)
    summary, missing = [], []
    for src in SOURCES:
        path = RAW / f"{src['model_id']}.off"
        if not path.exists():
            missing.append(src["model_id"])
            continue
        if path.stat().st_size != src["bytes"] or sha256(path) != src["sha256"]:
            raise SystemExit(f"{path.name} does not match the notebook's checksum; not exporting it.")
        mesh = trimesh.load_mesh(path, file_type="off", process=False)
        assert isinstance(mesh, trimesh.Trimesh) and len(mesh.faces) > 0
        assert np.isfinite(mesh.vertices).all()

        w, d, h = (float(v) for v in mesh.extents)  # X = width, Y = depth, Z = height
        # Centre on the floor so every chair sits on the same ground plane in the viewer.
        lo, hi = mesh.bounds
        centre = np.array([(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]])
        verts = np.round(mesh.vertices - centre, 5)

        geometry = {
            "model_id": src["model_id"],
            "category": "chair",
            "units": "ModelNet40 model units; physical scale is not established",
            "axes": {"up": "z", "width": "x", "depth": "y"},
            "vertices": verts.tolist(),
            "triangles": mesh.faces.astype(int).tolist(),
        }
        (OUT / "meshes" / f"{src['model_id']}.json").write_text(json.dumps(geometry, separators=(",", ":")))

        summary.append({
            "model_id": src["model_id"],
            "looks_like": LOOKS[src["model_id"]],
            "source_file": f"{src['model_id']}.off",
            "source_url": f"https://drive.google.com/file/d/{src['drive_id']}/view",
            "source_folder": DRIVE_FOLDER,
            "split": "train",
            "bytes": src["bytes"],
            "sha256": src["sha256"],
            "vertices": int(len(mesh.vertices)),
            "triangles": int(len(mesh.faces)),
            "width_x": round(w, 4),
            "depth_y": round(d, 4),
            "height_z": round(h, 4),
            "surface_area": round(float(mesh.area), 4),
            "watertight": bool(mesh.is_watertight),
            "height_to_width": round(h / w, 4),
            "depth_to_width": round(d / w, 4),
            "units": "model units (area in model units squared)",
        })
        print(f"{src['model_id']}: {len(mesh.vertices)} vertices, {len(mesh.faces)} triangles, H/W {h / w:.3f}")

    (OUT / "mesh_summary.json").write_text(json.dumps(summary, indent=2))
    if missing:
        print("Not exported (OFF file not in raw_meshes/):", ", ".join(missing))


if __name__ == "__main__":
    main()
