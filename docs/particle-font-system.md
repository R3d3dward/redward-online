# Particle Font System — Design Brainstorm

Goal: build two cooperating systems:

1. **Particle Font Extractor / Layout** — inspect a font, decide where particles go, and emit reusable glyph particle templates plus text layout data.
2. **Particle Text Renderer / Morph Engine** — display any string with those particle templates, and animate/interpolate between two fonts.

The visual language should stay the same as the player EQ: tiny crisp dot particles, strong reactiveness, dark/light palette switching, glitch accents, and `prefers-reduced-motion` / accessibility fallbacks.

## 1. Core data model

```ts
type ParticleFont = {
  id: string;                     // family + weight + style + sampling config
  metrics: { ascent; descent; lineHeight; capHeight; xHeight; };
  glyphs: Map<number, GlyphTemplate>; // keyed by code point
};

type GlyphTemplate = {
  advance: number;                // in em units (1 = font-size)
  bounds: { x; y; w; h };         // baseline-relative glyph box in em units
  particleCount: number;
  // flat typed arrays for speed and compact storage
  u: Float32Array;                // em-space x (relative to glyph origin)
  v: Float32Array;                // em-space y (y down, baseline = 0)
  weight: Float32Array;           // coverage / brightness hint 0..1
  seed: Float32Array;             // stable per-particle jitter / delay seed
  slot?: Uint16Array;             // grid slot id when using lattice sampling
};

type ParticleTextLayout = {
  particles: { x; y; weight; seed; glyphIndex; charIndex; }[]; // screen-space px
  lines: { text; x; y; width }[];
  width; height; baseline;
};

type MorphPlan = {
  from: Float32Array;             // xy pairs in local glyph/text space
  to: Float32Array;               // matched xy pairs
  delay: Float32Array;            // stagger per particle
  fadeIn: Float32Array;           // 0..1 presence in target
  fadeOut: Float32Array;          // 0..1 presence in source
};
```

## 2. System 1 — extraction and layout

### Font loading
- Load with `document.fonts.load("700 96px 'Font Name'")` (or via `FontFace`) and await `document.fonts.ready` before rasterizing.
- Letter-spacing/kerning comes from `CanvasRenderingContext2D.measureText` (`actualBoundingBox*`, `fontBoundingBox*`) or manual advance lookup.

### Glyph rasterization
- Render each needed glyph into an offscreen canvas at a high em size (e.g. 128–256 px), white on transparent, `textBaseline = "alphabetic"`.
- Read `getImageData`; keep the alpha channel as a coverage mask.
- Build the character set lazily: printable ASCII + whatever else the text needs; cache templates by `(family, weight, style, pitch, emSizeBucket)`.

### Sampling strategies
1. **Dot-lattice sampling (default)** — choose a pitch (4–6 px at 1em = 16 px) and sample a regular grid over the glyph box. For every cell whose coverage passes a threshold, emit a particle at the coverage-weighted centroid inside the cell. Same lattice across fonts gives 1:1 slot correspondence for morphing. Pixel fonts like Pixelify Sans align especially well.
2. **Blue-noise / Poisson-disc sampling** — more organic density for high-contrast serif/display fonts; combine with farthest-point sampling to a fixed count per glyph if constant particle counts are desired.
3. **Edge/skeleton sampling** — optional wireframe/outline mode using gradient magnitude; useful for glitch/outline variants.

### Metrics and normalization
- Keep `advance`, glyph bounds, and baseline so text layout is correct.
- Offer two coordinate modes:
  - `em-box` (typographic): preserves real spacing/kerning; natural for layout and reading.
  - `glyph-box` (normalized): fit each glyph to its bounding box; produces prettier letter-shape morphs.
- Store normalized em coordinates; scale to pixels at layout time.

### Text layout
- Lay out characters by advance widths (with optional pair kerning via `measureText`), supporting line breaks, alignment, tracking, max width, and ellipsis.
- Convert glyph particles to screen-space targets with a scalar em→px size. Result: `ParticleTextLayout`.
- Cache layouts for repeated strings (track titles, UI labels).

## 3. System 2 — display and font interpolation

### Renderer
- Canvas 2D overlay (DPR-aware, capped at 2), one shared rAF loop, pooled typed-array particle state.
- Draw dots with `fillRect` (1–2 px) or tiny arcs; theme-aware palette (same light/dark rules as the EQ: black dots in light mode, coral in dark).
- Static mode: lerp each particle toward its layout target (spring or simple ease) so text assembles from dust.
- Reduced motion: no scatter/morph; render static dots or fall back to normal DOM text.

### Morphing between two fonts
The hard part is correspondence. Options, in order of recommendation:

1. **Shared lattice slots (first implementation)**
   - Extract font A and font B on the same normalized grid (same em box and grid dimensions per glyph).
   - Slot `i` in A maps directly to slot `i` in B.
   - Positions interpolate linearly; slots filled in only one font fade in/out or get pulled from the nearest filled slot for a vacuum/dissolve feel.
   - O(N), deterministic, stable, and ideal for pixel/dot fonts and glitch aesthetics.
2. **Fixed-count sampling + assignment**
   - For arbitrary fonts, farthest-point sample each glyph to K particles, build a cost matrix of squared distances, solve with Hungarian (small K per glyph) or Sinkhorn/greedy nearest-neighbor, cache the result per glyph pair.
   - Best fidelity when particle counts/shapes differ a lot.
3. **Whole-string transitions**
   - Same text in both fonts: morph glyph-by-glyph; interpolate advances so character spacing spreads smoothly between the two layouts; match punctuation/space by glyph index.
   - Different text: no correspondence needed — old particles scatter/fade while new text assembles (or morph common characters by index).

### Motion and glitch layer
- Tween `t` with per-particle stagger (by x sweep, char index, or seed) and easing (`easeOutCubic`, spring overshoot).
- Add mid-morph scatter: displacement proportional to `sin(πt)` plus curl/simplex noise; slightly vary per-particle speed.
- Glitch accents: brief random per-row x-jitter, luminance flicker, and occasional RGB split passes; keep it subtle and deterministic by seed.
- Audio reactivity (optional, later): reuse the existing `AnalyserNode` to jitter brightness/position with bass energy.

### Performance / robustness
- Precompute glyph templates and morph plans once; reuse typed arrays; avoid per-frame allocations.
- Budget: roughly 1–4k dots for a player title, tens of thousands for large headings only if using an offscreen cached canvas or WebGL.
- Detect canvas availability; keep real DOM text for screen readers (`sr-only`) and as a no-JS fallback. Respect `prefers-reduced-motion` with instant swaps/crossfades.
- Suspend rendering when hidden (`IntersectionObserver` / `visibilitychange`).

## 4. Proposed module layout

```
js/particle-font.js   extraction + layout
  extractParticleFont(fontSpec, options) -> ParticleFont
  layoutParticleText(font, text, options) -> ParticleTextLayout
  buildMorphPlan(fontA, fontB, glyph/text, options) -> MorphPlan

js/particle-text.js   renderer + morph controller
  createParticleTextRenderer(canvas, options)
    setText(text, font)
    setFont(font)
    morphTo(newFontOrText, { duration, easing, glitch })
    resize()
    destroy()
```

Optional shared `js/particle-surface.js` for DPR sizing, theme palette, and draw helpers so the EQ and text share dot rendering.

## 5. Suggested milestones

1. **Extractor prototype** — standalone `experiments/particle-text.html`: render a fixed phrase in Pixelify Sans as a static dot field, tune pitch/centroid/weight until legible and crisp.
2. **Static particle text component** — themed renderer with assemble animation and reduced-motion fallback; try it on the player title next to the real font.
3. **Font A → Font B morph** — start with shared-lattice matching between two pixel/display fonts; add stagger + light glitch.
4. **Player integration** — morph the track title (or library heading/logo) on track change/album switch, keeping the real text in the DOM for accessibility and using the existing particle palette.
5. **Optional upgrades** — assignment matching for non-pixel fonts, audio-reactive jitter, cached glyph atlases in IndexedDB, WebGL path if particle budgets grow.

## 6. Open questions

- Which two fonts should be the first morph pair? Pixelify Sans is an obvious anchor; the contrast could be Open Sans, Libre Baskerville, or a new display face.
- Where should animated text appear first: now-playing track title, library title, home logo/name, or all page headings?
- Trigger model: track change, hover, periodic ambient glitch, or scroll-in assemble?
- Should the particle font replace the font visually everywhere in the player, or only for the title/heading while controls stay in the crisp pixel font?
