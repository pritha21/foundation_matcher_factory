# Foundation Shade Matcher – Logic Overview

This web app accepts a no‑makeup selfie and recommends foundation shades across brands using color science in the browser.

All processing is on‑device (client‑side). No images are uploaded by default.

## Stack
- Next.js (App Router) + TypeScript
- Client‑side modules: culori (color), PapaParse (CSV)

## Data Ingestion
- Source file: `public/shades.csv` with columns: `brand, range, shade, hex, undertone, depth`.
- On load, CSV is parsed and each shade’s `hex` is converted to CIE Lab (D65) using culori.
- Undertone strings are normalized to one of: `cool`, `neutral`, `warm`, `olive`.

## Capture & Pre‑processing
Users can either:
- Upload a selfie (recommended: natural daylight, face and neck visible, no flash), or
- Use the live camera and capture a frame.

After the image/frame is drawn to a canvas:
1) Lighting check (advisory): Average image brightness is computed. If < 40 (dark) or > 220 (overexposed), a warning is shown, but processing continues.
2) ROI sampling (robust skin sampling): Three rectangular regions are sampled to reduce bias and avoid features like lips/eyes:
   - Forehead: center‑top area (30–70% width, 18–30% height)
   - Left cheek: left‑middle area (22–38% width, 45–62% height)
   - Right cheek: right‑middle area (62–78% width, 45–62% height)
   Within each ROI, pixels are filtered:
   - Ignore very dark/bright pixels (brightness < 30 or > 240)
   - Ignore extreme saturation/highlights (skip if maxRGB − minRGB > 180)
   If an ROI has valid pixels, the average RGB is computed.
3) From each valid ROI average, RGB is converted to hex, then to Lab. The final user skin Lab is the component‑wise median across all valid ROIs (median of L*, a*, b*).

Note: No face segmentation or color‑card calibration is used in this MVP; ROI selection plus filtering and median aggregation give a simple, robust baseline.

## Color Model & Features
- All shade and sampled skin colors are compared in CIE Lab.
- Chroma: C* = √(a*² + b*²)
- Hue angle: h° = atan2(b*, a*) in [0, 360)

### Undertone Classification (heuristic)
Based on sampled Lab:
- If chroma < 10 → `neutral`
- Else if 50° ≤ h° ≤ 90° → `warm`
- Else if 90° < h° ≤ 135° and 8 ≤ C* ≤ 25 → `olive`
- Else if h° ∈ [330°, 360) ∪ [0°, 50°] ∪ [260°, 330°] → `cool`
- Fallback → `neutral`

## Matching Algorithm
1) For each shade, compute ΔE using CIEDE2000 between user Lab and shade Lab.
   - Implementation: native CIEDE2000 (kL = kC = kH = 1)
2) Rank shades by ascending ΔE.
3) Apply optional brand filter (checkboxes) and return Top‑N (default N = 5).
4) Confidence score: `confidence = clamp(1 − ΔE/20, 0, 1)` and displayed as a percentage.

## UI Flow
1) Capture: Upload an image or use camera → capture.
2) Processing: Lighting advisory → multi‑ROI sampling → user Lab & undertone.
3) Results: Brand filter → Top‑N matches with shade swatch, undertone tag, depth, and confidence.

## Limitations (MVP)
- No explicit white balance/color constancy or device profiling; results depend on lighting and camera.
- No facial segmentation/landmarking; ROIs are geometric approximations (forehead/cheeks).
- HEX values are treated as sRGB and converted to Lab; real products can vary by batch/finish/oxidation.

## Future Improvements
- Add face landmarking or skin segmentation to refine sampling masks.
- Optional color‑card calibration or advanced color constancy.
- Multi‑photo flow and stability checks.
- Cross‑brand equivalence mapping and shade explanations.

## Run Locally
```bash
npm install
npm run dev
# open http://localhost:3000
```

Edit shades: `public/shades.csv` and refresh the page.
