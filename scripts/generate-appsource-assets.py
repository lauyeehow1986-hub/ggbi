#!/usr/bin/env python3
"""Generate Microsoft AppSource compliant store assets for ggBI Studio.

Specs (Microsoft Partner Center):
- Logo: exact 300x300 px PNG
- Screenshots: 1-5 PNGs, exact 1366x768 px, each < 1,024 KB (1,048,576 bytes)
"""
from __future__ import annotations

from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
SHOTS = ROOT / "docs" / "assets" / "screenshots"
OUT = ROOT / "appsource-assets"
MAX_BYTES = 1_048_576


def load_font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    candidates = [
        "C:/Windows/Fonts/segoeuib.ttf" if bold else "C:/Windows/Fonts/segoeui.ttf",
        "C:/Windows/Fonts/arialbd.ttf" if bold else "C:/Windows/Fonts/arial.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
        if bold
        else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    ]
    for path in candidates:
        p = Path(path)
        if p.exists():
            return ImageFont.truetype(str(p), size=size)
    return ImageFont.load_default()


def save_optimized_png(img: Image.Image, dest: Path, max_bytes: int = MAX_BYTES) -> int:
    img.save(dest, format="PNG", optimize=True)
    size = dest.stat().st_size
    if size >= max_bytes:
        # Quantize to crisp 256-color PNG with zero resizing if ever over 1 MB
        q = img.convert("RGB").quantize(colors=256, method=Image.Quantize.MEDIANCUT)
        q.save(dest, format="PNG", optimize=True)
        size = dest.stat().st_size
    if size >= max_bytes:
        raise RuntimeError(f"{dest.name} exceeds 1 MB ({size} bytes)")
    return size


def build_logo() -> None:
    scale = 2
    w, h = 300 * scale, 300 * scale
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # Rounded gradient-style tile (Okabe-Ito Blue -> Teal), supersampled 2x for smooth edges
    for y in range(h):
        t = y / (h - 1)
        r = 0
        g = int(114 + (158 - 114) * t)
        b = int(178 + (115 - 178) * t)
        draw.line([(0, y), (w, y)], fill=(r, g, b, 255))

    mask = Image.new("L", (w, h), 0)
    ImageDraw.Draw(mask).rounded_rectangle([16, 16, w - 16, h - 16], radius=112, fill=255)
    canvas = Image.new("RGBA", (w, h), (255, 255, 255, 0))
    canvas.paste(img, (0, 0), mask)
    draw = ImageDraw.Draw(canvas)

    # Crisp subtle scatter accent dots along bottom-left/top-right border (never overlapping letters)
    dots = [(88, 92, 11), (118, 72, 8), (484, 514, 10), (512, 488, 7)]
    for cx, cy, rad in dots:
        draw.ellipse([cx - rad, cy - rad, cx + rad, cy + rad], fill=(255, 255, 255, 130))

    # Crisp "gg" monogram centered cleanly
    font_gg = load_font(246, bold=True)
    bbox = draw.textbbox((0, 0), "gg", font=font_gg)
    tw = bbox[2] - bbox[0]
    draw.text(((w - tw) / 2 - bbox[0], 118 - bbox[1]), "gg", font=font_gg, fill=(255, 255, 255, 255))

    # Subtitle "BI STUDIO"
    font_sub = load_font(54, bold=True)
    sb = draw.textbbox((0, 0), "BI STUDIO", font=font_sub)
    sw = sb[2] - sb[0]
    draw.text(((w - sw) / 2 - sb[0], 426 - sb[1]), "BI STUDIO", font=font_sub, fill=(230, 247, 255, 255))

    final = canvas.resize((300, 300), Image.Resampling.LANCZOS)
    dest = OUT / "logo-300x300.png"
    size = save_optimized_png(final, dest)
    print(f"OK logo: {dest.name} ({final.width}x{final.height}, {size:,} bytes)")


def paste_fitted(
    base: Image.Image,
    src_path: Path,
    box: tuple[int, int, int, int],
    crop_top_ratio: float = 0.0,
) -> None:
    x0, y0, x1, y1 = box
    bw, bh = x1 - x0, y1 - y0
    src = Image.open(src_path).convert("RGB")
    if crop_top_ratio > 0:
        crop_y = int(src.height * crop_top_ratio)
        src = src.crop((0, crop_y, src.width, src.height))
    scale = min(bw / src.width, bh / src.height)
    nw, nh = max(1, int(src.width * scale)), max(1, int(src.height * scale))
    resized = src.resize((nw, nh), Image.Resampling.LANCZOS)
    px = x0 + (bw - nw) // 2
    py = y0 + (bh - nh) // 2

    draw = ImageDraw.Draw(base)
    draw.rounded_rectangle(
        [px - 4, py - 4, px + nw + 4, py + nh + 4],
        radius=10,
        fill=(255, 255, 255),
        outline=(203, 213, 225),
        width=2,
    )
    base.paste(resized, (px, py))


def build_screenshot(
    filename: str,
    title: str,
    subtitle: str,
    badge: str,
    images: list[str],
) -> None:
    w, h = 1366, 768
    base = Image.new("RGB", (w, h), (248, 250, 252))
    draw = ImageDraw.Draw(base)

    # Header bar
    draw.rectangle([0, 0, w, 96], fill=(15, 23, 42))
    draw.rectangle([0, 92, w, 96], fill=(0, 158, 115))

    title_font = load_font(30, bold=True)
    sub_font = load_font(17, bold=False)
    badge_font = load_font(14, bold=True)

    draw.text((34, 20), title, font=title_font, fill=(255, 255, 255))
    draw.text((34, 59), subtitle, font=sub_font, fill=(203, 213, 225))

    # Pill badge on top-right
    bb = draw.textbbox((0, 0), badge, font=badge_font)
    bw = bb[2] - bb[0] + 28
    bx0, by0 = w - bw - 32, 30
    draw.rounded_rectangle([bx0, by0, bx0 + bw, by0 + 34], radius=17, fill=(0, 114, 178))
    draw.text((bx0 + 14, by0 + 8 - bb[1]), badge, font=badge_font, fill=(255, 255, 255))

    # Footer bar
    draw.rectangle([0, h - 38, w, h], fill=(241, 245, 249))
    draw.line([(0, h - 38), (w, h - 38)], fill=(226, 232, 240), width=1)
    foot_font = load_font(13, bold=False)
    draw.text(
        (34, h - 27),
        "ggBI Studio v4.1  ·  100% Pure TypeScript  ·  Zero External Requests (privileges: [])  ·  26 Presets Replacing Retiring R & Python Visuals",
        font=foot_font,
        fill=(71, 85, 105),
    )

    content_top, content_bot = 114, h - 54
    if len(images) == 1:
        paste_fitted(base, SHOTS / images[0], (28, content_top, w - 28, content_bot))
    else:
        gap = 20
        col_w = (w - 56 - gap) // 2
        paste_fitted(base, SHOTS / images[0], (28, content_top, 28 + col_w, content_bot), crop_top_ratio=0.14)
        paste_fitted(base, SHOTS / images[1], (28 + col_w + gap, content_top, w - 28, content_bot), crop_top_ratio=0.14)

    dest = OUT / filename
    size = save_optimized_png(base, dest)
    assert (base.width, base.height) == (1366, 768)
    assert size < MAX_BYTES
    print(f"OK screenshot: {dest.name} ({base.width}x{base.height}, {size:,} bytes)")


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    build_logo()
    build_screenshot(
        "01-volcano-ggrepel-loess.png",
        "ggrepel-ts Non-Overlapping Labels & Hybrid Canvas2D",
        "3,000-gene Volcano plot with LOESS smoothing, deterministic repulsion & leader-line clipping — zero R or Python",
        "CORE PRESETS",
        ["volcano_repel.png"],
    )
    build_screenshot(
        "02-clinical-biostats-roc-km.png",
        "Clinical & Biostatistics — Fast DeLong ROC & Kaplan-Meier",
        "CRAN R verified survival curves, Greenwood CIs, log-rank test, ROC/PR Youden thresholds & RECIST Waterfall+Swimmer",
        "CLINICAL PACK",
        ["kaplan_meier.png", "roc_delong.png"],
    )
    build_screenshot(
        "03-spc-quality-capability-msa.png",
        "SPC, Process Capability (ISO 7870) & Crossed Gage R&R",
        "Laney p'/u', EWMA, CUSUM, 8 Nelson & Anhoj rules, NHS MDC icons, Box-Cox/Clements capability & AIAG ndc badge",
        "QUALITY & MSA",
        ["spc_laney_p.png", "process_capability.png"],
    )
    build_screenshot(
        "04-analytics-umap-shap-heatmap.png",
        "Analytics — Seeded UMAP, d3-brush Lasso & SHAP Beeswarm",
        "Interactive cross-filtering, 95% confidence ellipses, continuous feature colorbars & clustered Canvas2D heatmaps",
        "ANALYTICS PACK",
        ["umap_biplot_lasso.png", "shap_beeswarm.png"],
    )
    build_screenshot(
        "05-regulated-v4-cif-dca-mspc.png",
        "Regulated v4 — Competing Risks CIF, DCA & Hotelling T2",
        "Aalen-Johansen CIF/RMST, TRIPOD+AI Calibration & Decision Curve Analysis, 4PL/5PL Hill & MSPC MYT decomposition",
        "GxP / CSA READY",
        ["competing_risks_cif.png", "multivariate_spc.png"],
    )
    print(f"All AppSource assets verified in {OUT}")


if __name__ == "__main__":
    main()
