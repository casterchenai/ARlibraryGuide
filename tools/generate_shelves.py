# -*- coding: utf-8 -*-
"""Regenerate app/assets/www/shelves.json and photo-status.json from a layout state."""
import argparse
import json
import os


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--state", required=True, help="shelf-planner/data/state.json")
    ap.add_argument("--photos", default="", help="shelf-planner/data/photos/index.json（可选）")
    ap.add_argument("--out", default=os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "app", "assets", "www"))
    args = ap.parse_args()

    with open(args.state, "r", encoding="utf-8") as f:
        state = json.load(f)
    shelves = []
    for s in sorted(state["shelves"], key=lambda x: x["id"]):
        shelves.append({k: s[k] for k in ("id", "zone", "x", "z", "rot", "width", "height", "depth", "levels", "levelBays")})
    layout = {"updatedAt": "2026-12-13", "shelves": shelves}

    whole, layers = [], []
    if args.photos and os.path.exists(args.photos):
        with open(args.photos, "r", encoding="utf-8") as f:
            photos = json.load(f)
        whole = [k for k in photos if "-L" not in k]
        layers = [k for k in photos if "-L" in k]
    status = {"updatedAt": "2026-12-13", "whole": whole, "layers": layers}

    os.makedirs(args.out, exist_ok=True)
    with open(os.path.join(args.out, "shelves.json"), "w", encoding="utf-8") as f:
        json.dump(layout, f, ensure_ascii=False, separators=(",", ":"))
    if not args.photos: return
    with open(os.path.join(args.out, "photo-status.json"), "w", encoding="utf-8") as f:
        json.dump(status, f, ensure_ascii=False, separators=(",", ":"))
    print("shelves", len(shelves), "whole", len(whole), "layers", len(layers))


if __name__ == "__main__":
    main()
