"""Clean the Kaggle IKEA Furniture CSV for the Flask app.

Input : data_raw/IKEA_SA_Furniture_Web_Scrapings_sss.csv  (download it from Kaggle; not committed)
Output: data/ikea_clean.json, data/ikea_categories.json, data/sources.json

Every rule below is also written into sources.json, so the page and the report can show it.
Run from the project root:  python prep/prepare_ikea.py
"""
import hashlib
import json
import re
from datetime import date
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data_raw" / "IKEA_SA_Furniture_Web_Scrapings_sss.csv"
OUT = ROOT / "data"
EXPECTED_SHA256 = "7ae332a5b8452f558df5360292327dce03ffe63ba261c3812a8c4c53d27acf57"
DOWNLOADED = "2026-12-02"

SET_RE = re.compile(r"table and|and \d+ (bar )?(chairs|stools)|\bset\b", re.I)
PART_RE = re.compile(r"\b(pad|cushion|cover|frame|shell|armrests?|underframe|leg|legs|seat)\b", re.I)


def item_type(desc: str) -> str:
    """Classify a product from the first phrase of its short description."""
    head = desc.split(",")[0].lower()
    if SET_RE.search(head):
        return "table-and-seating set"
    if PART_RE.search(head) and "chair with" not in head:
        return "part or accessory"
    if "stool" in head:
        return "stool"
    if "bench" in head:
        return "bench"
    if "chair" in head or "recliner" in head:
        return "chair"
    return "other"


def parse_old_price(s: str):
    if s == "No old price":
        return None
    m = re.match(r"^SR ([\d,]+(?:\.\d+)?)", s)
    return float(m.group(1).replace(",", "")) if m else None


def main() -> None:
    sha = hashlib.sha256(RAW.read_bytes()).hexdigest()
    if sha != EXPECTED_SHA256:
        print(f"Warning: CSV checksum {sha} differs from the file used for the app ({EXPECTED_SHA256}).")
    df = pd.read_csv(RAW)
    rows_raw = len(df)
    log = []

    df = df.drop(columns=["Unnamed: 0"])
    log.append("Dropped the unnamed index column (a row counter from the scrape).")

    df["short_description"] = df["short_description"].str.replace(r"\s+", " ", regex=True).str.strip()
    log.append("Collapsed repeated spaces in short_description.")

    bad_designer = df["designer"].str.match(r"^\d{3}\.\d{3}\.\d{2}")
    df.loc[bad_designer, "designer"] = None
    log.append(f"Set designer to missing in {int(bad_designer.sum())} rows where the field held an article "
               "number and product text instead of a name (a scrape error).")

    df["old_price_sar"] = df["old_price"].map(parse_old_price)
    log.append("Parsed old_price ('SR 1,385') to a number in SAR; 'No old price' becomes missing. Pack prices "
               "such as 'SR 50/4 pack' keep the pack total.")

    df["other_colors"] = df["other_colors"].eq("Yes")
    df = df.rename(columns={"price": "price_sar", "width": "width_cm", "depth": "depth_cm", "height": "height_cm"})
    log.append("Missing width, depth or height stay missing (never filled with 0 or an average).")

    df["item_type"] = df["short_description"].map(item_type)
    log.append("Added item_type from the first phrase of short_description (chair, stool, bench, "
               "table-and-seating set, part or accessory, other). The 'Chairs' category mixes all of these, "
               "so proportion charts default to single chairs.")

    dup_ids = int(df.duplicated("item_id").sum())
    log.append(f"Kept {dup_ids} rows whose item_id also appears in another category: IKEA lists some products "
               "under two categories. No row repeats the same item_id and category.")
    assert not df.duplicated(["item_id", "category"]).any()

    keep = ["item_id", "name", "category", "item_type", "price_sar", "old_price_sar", "sellable_online",
            "other_colors", "short_description", "designer", "width_cm", "depth_cm", "height_cm", "link"]
    clean = df[keep].replace({np.nan: None})
    records = clean.to_dict(orient="records")
    (OUT / "ikea_clean.json").write_text(json.dumps(records, ensure_ascii=False, separators=(",", ":")))

    cats = []
    for cat, g in df.groupby("category"):
        dims = g.dropna(subset=["width_cm", "height_cm"])
        cats.append({
            "category": cat,
            "n": int(len(g)),
            "n_with_dims": int(len(dims)),
            "price_q1": round(float(g.price_sar.quantile(0.25)), 2),
            "price_median": round(float(g.price_sar.median()), 2),
            "price_q3": round(float(g.price_sar.quantile(0.75)), 2),
        })
    cats.sort(key=lambda c: c["price_median"])
    (OUT / "ikea_categories.json").write_text(json.dumps(cats, indent=2, ensure_ascii=False))

    missing = {c: int(df[c].isna().sum()) for c in ["width_cm", "depth_cm", "height_cm", "designer"]}
    sources = {
        "meshes": {
            "dataset": "ModelNet40 (Wu et al., 3D ShapeNets, CVPR 2015)",
            "dataset_url": "https://modelnet.cs.princeton.edu/",
            "folder": "https://drive.google.com/drive/folders/1i8I1LW76CKk8ZkmxFJRdoC1e-qOMSxCi",
            "units": "model units; physical scale is not established",
        },
        "ikea": {
            "title": "IKEA Furniture (Kaggle)",
            "url": "https://www.kaggle.com/datasets/ahmedkallam/ikea-sa-furniture-web-scraping",
            "file": RAW.name,
            "sha256": sha,
            "license": "Kaggle lists 'Other (specified in description)'; no specific license is stated",
            "snapshot": "furniture category of IKEA Saudi Arabia (ikea.com/sa) as of 2020-04-20",
            "version": "single version, last updated 2020 on Kaggle",
            "downloaded": DOWNLOADED,
            "rows_raw": rows_raw,
            "rows_clean": len(records),
            "unique_products": int(df.item_id.nunique()),
            "columns": keep,
            "units": {"price_sar": "Saudi riyals", "old_price_sar": "Saudi riyals",
                      "width_cm": "cm", "depth_cm": "cm", "height_cm": "cm"},
            "missing": missing,
            "cleaning": log,
            "matching": "No mesh is matched to a product: ModelNet40 files carry no IKEA identifier.",
        },
        "prepared_on": str(date.today()),
    }
    (OUT / "sources.json").write_text(json.dumps(sources, indent=2, ensure_ascii=False))
    print(f"{rows_raw} rows read, {len(records)} kept, {df.item_id.nunique()} unique products")
    print(df[df.category == "Chairs"].item_type.value_counts().to_string())
    print("missing:", missing)


if __name__ == "__main__":
    main()
