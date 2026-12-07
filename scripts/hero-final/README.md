# Hero final certification helpers (dev-only, not shipped)
1. Copy `hero-harness.html` to the repo root and `hero-harness.tsx` to `src/`; run `npx vite --port=3100 --host=127.0.0.1`.
2. Put photographs in `public/_fx/` (the matrix used SYNTHETIC images with a magenta border: any crop would remove the border; real Mazda photos are `mazda-jacaranda-complete*.jpg`).
3. `python3 image-fit-matrix.py` (needs Playwright) checks 13 images x 14 widths x 2 content states = 364 cases: box ratio == natural ratio, object-fit contain, no filter/transform/mask, no horizontal overflow, no overlaps between copy / trust / details / photograph / tiles, trust hidden on phones and visible on tablet+desktop.
Remove the two copied files afterwards.
