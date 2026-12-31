/* redward.online — living particle text renderer for page titles and the player.

   Each character is broken into a shared em-space lattice. Every cell covered
   by any font in the rotation stores coverage plus each font's weighted
   centroid in that cell. Cells are sampled randomly several times a second:
   coverage drives how long a particle lives and how bright it is, while font
   changes propagate as wavy, Voronoi, burn-away, or scanline fronts. When a cell changes font
   a new particle is placed immediately and the old one lingers + fades out, so
   the interpolation happens through living particles instead of a global tween.

   Each transition picks a random face from the rotation (ten display faces
   from Google Fonts for page headings; seven legible faces for the smaller
   player title) and a random front — wave, Voronoi, burn, or scanline.
   The real DOM text stays for screen readers and is the fallback under
   prefers-reduced-motion or when fonts/canvas fail.

   Public API (window.ParticleText):
     createParticleTextRenderer(canvas, options) -> controller | null
     initPageTitles()
     destroyAllTitles()
*/

(function () {
  "use strict";

  const PF = window.ParticleFont;
  if (!PF) return;

  document.documentElement.classList.add("particle-titles-ready");

  const TAU = Math.PI * 2;

  // Tuning knobs:
  // GRID perEm must match between all fonts in a rotation so cell slots map
  // 1:1. Page titles use the dense 22 cells/em lattice; the smaller player
  // title uses 11 cells/em with a higher dotRatio so its particles stay close
  // to the page-heading dot size (rather than shrinking to 1px dots).
  // SPAWN_COVERAGE is the minimum glyph coverage for a cell to spawn a particle;
  // coverage scales both lifetime and brightness.
  // HOLD_DURATION / WAVE_DURATION / VORONOI_DURATION / BURN_DURATION /
  // SCANLINE_DURATION drive the bounce timeline.
  // CELL_SAMPLES_PER_SECOND is the average number of random samples per cell
  // per second; STRAY_SPAWNS_PER_SECOND adds occasional other-font sparks.
  const OPEN_SANS = { family: "Open Sans", weight: 800, style: "normal" };
  const PIXELIFY = { family: "Pixelify Sans", weight: 700, style: "normal" };
  const FRAKTUR = { family: "UnifrakturCook", weight: 700, style: "normal" };
  const KINGS = { family: "Kings", weight: 400, style: "normal" };
  const FLEUR_DE_LEAH = { family: "Fleur De Leah", weight: 400, style: "normal" };
  const NABLA = { family: "Nabla", weight: 400, style: "normal" };
  const BODONI_MODA = { family: "Bodoni Moda", weight: 700, style: "normal" };
  const MANUFACTURING_CONSENT = {
    family: "Manufacturing Consent",
    weight: 400,
    style: "normal",
  };
  const ASTLOCH = { family: "Astloch", weight: 700, style: "normal" };
  const SANKOFA_DISPLAY = {
    family: "Sankofa Display",
    weight: 400,
    style: "normal",
  };
  const FONT_ROTATION = [
    OPEN_SANS,
    PIXELIFY,
    FRAKTUR,
    KINGS,
    FLEUR_DE_LEAH,
    NABLA,
    BODONI_MODA,
    MANUFACTURING_CONSENT,
    ASTLOCH,
    SANKOFA_DISPLAY,
  ];
  // The player track title is tiny (16 cells/em, ~1.25rem), so it skips the
  // most ornate script faces that turn to scribbles at that lattice density.
  const PLAYER_ROTATION = [
    PIXELIFY,
    FRAKTUR,
    OPEN_SANS,
    NABLA,
    BODONI_MODA,
    ASTLOCH,
    SANKOFA_DISPLAY,
  ];
  const TRANSITION_PATTERNS = ["wave", "voronoi", "burn", "scanline"];

  const EM_SIZE = 160;
  const COVERAGE_THRESHOLD = 0.08;
  const SPAWN_COVERAGE = 0.08;
  const DOT_RATIO = 0.62;
  const DOT_RATIO_MIN = 0.2;
  const DOT_RATIO_MAX = 0.95;
  const MIN_DOT_CSS = 0.85;
  const BASE_ALPHA = 0.96;
  // The player track title is drawn with 1px dots at a tiny grid, so it reads
  // dimmer than page headings. It gets a small overall brightness lift plus
  // occasional accent-coloured sparks that pop for a particle's lifetime.
  const PLAYER_BRIGHTNESS = 1.7;
  const PLAYER_SPARK_CHANCE = 0.12;
  const SPARK_BOOST = 1.35;

  const INTRO_DURATION = 420;
  const INTRO_STAGGER = 240;
  const HOLD_DURATION = 1900;
  const WAVE_DURATION = 2200;
  const VORONOI_DURATION = 2400;
  const BURN_DURATION = 2600;
  const SCANLINE_DURATION = 1800;

  const CELL_SAMPLES_PER_SECOND = 4.2;
  const STRAY_SPAWNS_PER_SECOND = 4;

  const LIFETIME_MIN = 900;
  const LIFETIME_MAX = 4800;
  const LIFETIME_CURVE = 0.62;
  const FADE_IN_MAX = 120;
  const FADE_OUT_MAX = 200;
  const RETIRE_MIN = 140;
  const RETIRE_MAX = 460;
  const SHIMMER_AMPLITUDE = 0.08;
  const SHIMMER_SPEED = 0.0014;
  const WOBBLE_MIN_SPEED = 0.0008;
  const WOBBLE_MAX_SPEED = 0.0026;
  const WOBBLE_AMP_RATIO = 0.2;
  const DRIFT_X_RATIO = 0.6;
  const DRIFT_Y_RATIO = 0.7;
  const MAX_DPR = 2;
  // Ambient particle text does not need display-refresh cadence; 30fps
  // keeps shimmer and font morphs smooth while halving canvas work.
  const FRAME_INTERVAL = 1000 / 30;

  const TITLE_TARGETS = [
    {
      kind: "page",
      selector: ".page-heading h1",
      fonts: FONT_ROTATION,
      initialFont: 0,
      gridPerEm: 22,
      truncate: false,
      // Generous canvas margin so swashes and descenders can overspill the
      // heading box without clipping at the particle canvas edge.
      paddingScale: 0.8,
      paddingMin: 24,
      observeText: false,
    },
    {
      kind: "page",
      selector: ".hero h1",
      fonts: FONT_ROTATION,
      initialFont: 1,
      gridPerEm: 22,
      truncate: false,
      paddingScale: 0.8,
      paddingMin: 24,
      observeText: false,
    },
    {
      kind: "page",
      selector: ".win-panel:not([hidden]) .win-title",
      fonts: FONT_ROTATION,
      initialFont: 1,
      gridPerEm: 22,
      truncate: false,
      paddingScale: 0.8,
      paddingMin: 24,
      observeText: false,
    },
    {
      kind: "player",
      selector: ".player-bar .player-track",
      fonts: PLAYER_ROTATION,
      initialFont: 0,
      // 11 cells/em + a higher dot ratio keeps the player title's particles
      // near the page-heading dot size instead of shrinking to 1px dots.
      gridPerEm: 11,
      truncate: true,
      paddingScale: 0.42,
      paddingMin: 7,
      observeText: true,
      brightness: PLAYER_BRIGHTNESS,
      sparkChance: PLAYER_SPARK_CHANCE,
      dotRatio: 0.85,
    },
    {
      kind: "player",
      selector: ".player-bar .player-library-title",
      fonts: PLAYER_ROTATION,
      initialFont: 0,
      gridPerEm: 11,
      truncate: false,
      paddingScale: 0.42,
      paddingMin: 7,
      observeText: false,
      brightness: PLAYER_BRIGHTNESS,
      sparkChance: PLAYER_SPARK_CHANCE,
      dotRatio: 0.85,
    },
  ];

  const PALETTE_DARK = {
    normal: "rgb(255, 132, 114)",
    accent: "rgb(255, 226, 208)",
  };
  const PALETTE_LIGHT = {
    normal: "rgb(10, 14, 20)",
    accent: "rgb(207, 68, 62)",
  };

  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

  const hash01 = (value) => {
    const x = Math.sin(value * 127.1 + 311.7) * 43758.5453123;
    return x - Math.floor(x);
  };

  const hashString = (value) => {
    let hash = 2166136261;
    for (let i = 0; i < value.length; i++) {
      hash ^= value.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
  };

  const createRandom = (seed) => {
    let state = (seed >>> 0) || 0x9e3779b9;
    return () => {
      state ^= state << 13;
      state >>>= 0;
      state ^= state >>> 17;
      state ^= state << 5;
      state >>>= 0;
      return state / 4294967296;
    };
  };

  const isDark = () =>
    document.documentElement.getAttribute("data-theme") === "dark";

  const normalizeFonts = (value) => {
    if (!value) return [];
    const list = Array.isArray(value) ? value : [value];
    return list.filter(Boolean);
  };

  const normalizeFontIndex = (value, count) => {
    if (!count) return 0;
    const index = Number.isInteger(value) ? value : 0;
    return ((index % count) + count) % count;
  };

  /* ---------- Shared animation loop ---------- */

  const renderers = new Set();
  const activeTitles = new Map();
  let rafId = 0;
  let lastFrameTime = 0;

  const scheduleFrame = () => {
    if (rafId || !renderers.size) return;
    lastFrameTime = 0;
    rafId = window.requestAnimationFrame(frame);
  };

  const frame = (now) => {
    rafId = 0;
    if (document.visibilityState === "hidden") {
      lastFrameTime = 0;
      return;
    }
    if (lastFrameTime && now - lastFrameTime < FRAME_INTERVAL) {
      rafId = window.requestAnimationFrame(frame);
      return;
    }
    const dt = lastFrameTime ? Math.min(50, now - lastFrameTime) : 16.67;
    lastFrameTime = now;
    let active = false;
    renderers.forEach((renderer) => {
      if (renderer.destroyed || !renderer.visible) return;
      active = true;
      renderer.tick(dt);
    });
    if (active) {
      rafId = window.requestAnimationFrame(frame);
    } else {
      lastFrameTime = 0;
    }
  };

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      lastFrameTime = 0;
    } else {
      scheduleFrame();
    }
  });

  const reducedMotionQuery =
    typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)")
      : null;
  let reducedMotion = Boolean(reducedMotionQuery && reducedMotionQuery.matches);

  /* ---------- Renderer ---------- */

  const createParticleTextRenderer = (canvas, options = {}) => {
    if (!canvas || typeof canvas.getContext !== "function") return null;
    let ctx = null;
    try {
      ctx = canvas.getContext("2d");
    } catch (error) {
      ctx = null;
    }
    if (!ctx) return null;

    const initialFonts = normalizeFonts(
      options.fonts || [options.fromFont, options.toFont]
    );
    const initialFontIndex = normalizeFontIndex(
      options.fontIndex || 0,
      initialFonts.length || 1
    );

    const state = {
      canvas,
      ctx,
      fonts: initialFonts,
      runs: options.runs !== undefined ? options.runs : options.text || "",
      fontSize:
        Number(options.fontSize) > 0 ? Number(options.fontSize) : 48,
      letterSpacing: Number(options.letterSpacing) || 0,
      lineHeight:
        Number(options.lineHeight) > 0 ? Number(options.lineHeight) : 1.22,
      maxWidth: options.maxWidth,
      boxWidth: Number(options.boxWidth) > 0 ? Number(options.boxWidth) : 1,
      boxHeight: Number(options.boxHeight) > 0 ? Number(options.boxHeight) : 1,
      align:
        options.align === "left" ||
        options.align === "right" ||
        options.align === "center"
          ? options.align
          : "center",
      transform:
        options.transform === "uppercase" ||
        options.transform === "lowercase"
          ? options.transform
          : "none",
      noWrap: Boolean(options.noWrap),
      autoMorph: options.autoMorph !== false,
      brightness:
        Number(options.brightness) > 0 ? Number(options.brightness) : 1,
      sparkChance:
        Number(options.sparkChance) > 0 ? Number(options.sparkChance) : 0,
      dotRatio: clamp(
        Number(options.dotRatio) > 0 ? Number(options.dotRatio) : DOT_RATIO,
        DOT_RATIO_MIN,
        DOT_RATIO_MAX
      ),
      dpr: Math.min(window.devicePixelRatio || 1, MAX_DPR),
      pitch: 3,
      baseDotSize: 2,
      cells: [],
      particles: [],
      pool: [],
      respawnScratch: [],
      bounds: { minX: 0, maxX: 1, minY: 0, maxY: 1, width: 1, height: 1 },
      phase: "intro",
      phaseElapsed: 0,
      phaseDuration: INTRO_DURATION,
      targetFont: initialFontIndex,
      fromFont: initialFontIndex,
      toFont: initialFontIndex,
      pattern: "wave",
      progress: 1,
      transitionCount: 0,
      sampleAccum: 0,
      strayAccum: 0,
      time: 0,
      titleSeed: 1,
      random: createRandom(1),
      visible: true,
      destroyed: false,
    };

    const syncCanvas = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
      state.dpr = dpr;
      const pixelWidth = Math.max(1, Math.round(state.boxWidth * dpr));
      const pixelHeight = Math.max(1, Math.round(state.boxHeight * dpr));
      if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
      if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
      canvas.style.width = `${state.boxWidth}px`;
      canvas.style.height = `${state.boxHeight}px`;
    };

    const computeBounds = (cells) => {
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (let i = 0; i < cells.length; i++) {
        const cell = cells[i];
        if (cell.gx < minX) minX = cell.gx;
        if (cell.gx > maxX) maxX = cell.gx;
        if (cell.gy < minY) minY = cell.gy;
        if (cell.gy > maxY) maxY = cell.gy;
      }
      if (!cells.length || !Number.isFinite(minX)) {
        state.bounds = { minX: 0, maxX: 1, minY: 0, maxY: 1, width: 1, height: 1 };
        return;
      }
      state.bounds = {
        minX,
        maxX,
        minY,
        maxY,
        width: Math.max(1, maxX - minX),
        height: Math.max(1, maxY - minY),
      };
    };

    const buildCells = (layout, fonts) => {
      const cells = [];
      const master = fonts[0];
      const grid = master.grid;
      const cols = grid.cols;
      const rows = grid.rows;
      const perEm = grid.perEm;
      const slotCount = cols * rows;
      const fontSize = state.fontSize;
      const fontCount = fonts.length;
      const glyphMaps = new Array(fontCount);
      for (let f = 0; f < fontCount; f++) glyphMaps[f] = fonts[f].glyphs;

      for (let k = 0; k < layout.placements.length; k++) {
        const placement = layout.placements[k];
        const codepoint = placement.char.codePointAt(0);
        const glyphs = new Array(fontCount);
        let hasAnyGlyph = false;
        for (let f = 0; f < fontCount; f++) {
          const glyph = glyphMaps[f].get(codepoint) || null;
          glyphs[f] = glyph;
          if (glyph) hasAnyGlyph = true;
        }
        if (!hasAnyGlyph) continue;

        for (let slot = 0; slot < slotCount; slot++) {
          let supported = false;
          for (let f = 0; f < fontCount; f++) {
            const glyph = glyphs[f];
            if (glyph && glyph.slotIndex[slot] >= 0) {
              supported = true;
              break;
            }
          }
          if (!supported) continue;

          const cov = new Array(fontCount);
          const px = new Array(fontCount);
          const py = new Array(fontCount);
          let covered = false;
          const masterGlyph = glyphs[0];
          const masterAdvance = masterGlyph ? masterGlyph.advance : 1;
          for (let f = 0; f < fontCount; f++) {
            const glyph = glyphs[f];
            const index = glyph ? glyph.slotIndex[slot] : -1;
            const coverage = index >= 0 ? glyph.coverage[slot] : 0;
            if (coverage >= SPAWN_COVERAGE) covered = true;
            cov[f] = coverage;
            if (index >= 0) {
              const glyphAdvance =
                glyph.advance > 0 ? glyph.advance : masterAdvance;
              const scaleX =
                glyphAdvance > 0 ? masterAdvance / glyphAdvance : 1;
              px[f] =
                placement.penX + glyph.u[index] * fontSize * scaleX;
              py[f] = placement.baseline + glyph.v[index] * fontSize;
            } else {
              px[f] = 0;
              py[f] = 0;
            }
          }
          if (!covered) continue;

          const col = slot % cols;
          const row = (slot - col) / cols;
          const gridU = grid.xMin + (col + 0.5) / perEm;
          const gridV = grid.yMin + (row + 0.5) / perEm;
          const gx = placement.penX + gridU * fontSize;
          const gy = placement.baseline + gridV * fontSize;

          cells.push({
            cov,
            px,
            py,
            gx,
            gy,
            accent: placement.accent,
            seed: hash01(
              placement.charIndex * 131.7 + slot * 17.31 + 1.7
            ),
            font: normalizeFontIndex(state.targetFont, fontCount),
            active: null,
            threshold: 0,
            raw: 0,
          });
        }
      }
      return cells;
    };

    const spawnCellParticle = (cell, fontId, delay, stray) => {
      const coverage = cell.cov[fontId];
      if (!(coverage >= SPAWN_COVERAGE)) return null;
      const homeX = cell.px[fontId];
      const homeY = cell.py[fontId];
      const rnd = state.random;
      const r1 = rnd();
      const r2 = rnd();
      const r3 = rnd();
      const r4 = rnd();
      const r5 = rnd();
      const r6 = rnd();

      const lifeBase =
        LIFETIME_MIN +
        (LIFETIME_MAX - LIFETIME_MIN) * Math.pow(coverage, LIFETIME_CURVE);
      const life = lifeBase * (0.85 + 0.3 * r1);
      const spark = state.sparkChance > 0 && r3 < state.sparkChance;
      const brightness =
        (0.58 + 0.42 * Math.sqrt(coverage)) *
        (0.84 + 0.32 * r2) *
        (r3 < 0.08 ? 1.15 : 1) *
        state.brightness *
        (spark ? SPARK_BOOST : 1);

      let particle = state.pool.pop();
      if (!particle) particle = {};
      particle.cell = stray ? null : cell;
      particle.homeX = homeX;
      particle.homeY = homeY;
      particle.age = delay ? -delay : 0;
      particle.life = life;
      particle.fadeIn = Math.min(FADE_IN_MAX, life * 0.35);
      particle.fadeOut = Math.min(FADE_OUT_MAX, life * 0.45);
      particle.brightness = brightness > 1.35 ? 1.35 : brightness;
      particle.accent = cell.accent;
      particle.spark = spark;
      particle.wobblePhase = cell.seed * TAU + r4 * TAU;
      particle.wobbleSpeed =
        WOBBLE_MIN_SPEED + r5 * (WOBBLE_MAX_SPEED - WOBBLE_MIN_SPEED);
      particle.wobbleAmp = state.pitch * (0.03 + r6 * WOBBLE_AMP_RATIO);
      particle.driftX = state.pitch * (r4 - 0.5) * DRIFT_X_RATIO;
      particle.driftY = -state.pitch * (0.15 + r5 * DRIFT_Y_RATIO);
      particle.rand = r1;
      particle.alpha = 0;
      particle.drawX = homeX;
      particle.drawY = homeY;
      state.particles.push(particle);
      return particle;
    };

    const retireParticle = (particle) => {
      if (!particle) return;
      const remaining =
        RETIRE_MIN + particle.rand * (RETIRE_MAX - RETIRE_MIN);
      const targetLife = particle.age + remaining;
      if (particle.life > targetLife) particle.life = targetLife;
      particle.driftX *= 2.2;
      particle.driftY *= 2;
    };

    const setCellFont = (cell, fontId) => {
      if (cell.font === fontId) return;
      cell.font = fontId;
      const old = cell.active;
      cell.active = null;
      if (old) retireParticle(old);
      const particle = spawnCellParticle(cell, fontId, 0, false);
      if (particle) cell.active = particle;
    };

    const stepParticles = (dt, dark) => {
      const particles = state.particles;
      const respawn = state.respawnScratch;
      respawn.length = 0;
      const alphaScale = BASE_ALPHA * (dark ? 1 : 0.94);
      const time = state.time;

      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.age += dt;

        if (p.age >= p.life) {
          const cell = p.cell;
          if (cell && cell.active === p) {
            cell.active = null;
            respawn.push(cell);
          }
          const last = particles.pop();
          if (i < particles.length) particles[i] = last;
          p.cell = null;
          state.pool.push(p);
          continue;
        }

        if (p.age < 0) {
          p.alpha = 0;
          continue;
        }

        const fadeIn = p.fadeIn > 0 ? Math.min(1, p.age / p.fadeIn) : 1;
        const remaining = p.life - p.age;
        const fadeOut = p.fadeOut > 0 ? Math.min(1, remaining / p.fadeOut) : 1;
        const lifeFade = fadeIn * fadeOut;
        if (lifeFade <= 0.002) {
          p.alpha = 0;
          continue;
        }

        const shimmer =
          1 -
          SHIMMER_AMPLITUDE +
          SHIMMER_AMPLITUDE *
            Math.sin(time * SHIMMER_SPEED + p.wobblePhase * 1.7);
        const alpha = p.brightness * lifeFade * alphaScale * shimmer;
        if (alpha <= 0.004) {
          p.alpha = 0;
          continue;
        }

        const wobble =
          Math.sin(p.age * p.wobbleSpeed + p.wobblePhase) * p.wobbleAmp;
        const drift = (1 - fadeOut) * (1 - fadeOut);
        p.drawX = p.homeX + wobble + p.driftX * drift;
        p.drawY =
          p.homeY +
          Math.cos(p.age * p.wobbleSpeed * 0.83 + p.wobblePhase) *
            p.wobbleAmp *
            0.65 +
          p.driftY * drift;
        p.alpha = alpha > 1 ? 1 : alpha;
      }

      for (let i = 0; i < respawn.length; i++) {
        const cell = respawn[i];
        if (!cell.active) {
          const replacement = spawnCellParticle(cell, cell.font, 0, false);
          if (replacement) cell.active = replacement;
        }
      }
    };

    const drawParticles = (dark) => {
      const particles = state.particles;
      const dpr = state.dpr;
      const size = state.baseDotSize;

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (!particles.length) return;
      if (dark) ctx.globalCompositeOperation = "lighter";

      const palette = dark ? PALETTE_DARK : PALETTE_LIGHT;
      for (let pass = 0; pass < 2; pass++) {
        ctx.fillStyle = pass === 0 ? palette.normal : palette.accent;
        for (let i = 0; i < particles.length; i++) {
          const p = particles[i];
          const useAccent = Boolean(p.accent) || p.spark;
          if (pass === 1 ? !useAccent : useAccent) continue;
          if (p.alpha <= 0) continue;
          ctx.globalAlpha = p.alpha;
          ctx.fillRect(
            Math.round(p.drawX * dpr),
            Math.round(p.drawY * dpr),
            size,
            size
          );
        }
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
    };

    const computeWaveThresholds = () => {
      const cells = state.cells;
      const { minX, minY, width, height } = state.bounds;
      const spanX = Math.max(1, width);
      const spanY = Math.max(1, height);
      const seedPhase = hash01(state.transitionCount * 12.713 + 4.37) * TAU;
      const direction = state.transitionCount % 2 === 0 ? 1 : -1;

      let minRaw = Infinity;
      let maxRaw = -Infinity;
      for (let i = 0; i < cells.length; i++) {
        const cell = cells[i];
        const u = (cell.gx - minX) / spanX;
        const v = (cell.gy - minY) / spanY;
        const uu = direction > 0 ? u : 1 - u;
        const raw =
          uu * 0.82 +
          v * 0.18 +
          0.1 * Math.sin(v * 6.2 + seedPhase) +
          0.065 * Math.sin(uu * 9.6 - v * 3.7 + seedPhase * 1.9);
        cell.raw = raw;
        if (raw < minRaw) minRaw = raw;
        if (raw > maxRaw) maxRaw = raw;
      }

      const inv = maxRaw - minRaw > 1e-6 ? 1 / (maxRaw - minRaw) : 0;
      for (let i = 0; i < cells.length; i++) {
        const cell = cells[i];
        const normalized = (cell.raw - minRaw) * inv;
        const jitter =
          (hash01(cell.seed * 71.3 + state.transitionCount * 5.17) - 0.5) *
          0.12;
        cell.threshold = clamp(normalized * 0.96 + 0.02 + jitter, 0, 1);
      }
    };

    const computeVoronoiThresholds = () => {
      const cells = state.cells;
      const { minX, minY, width, height } = state.bounds;
      const spanX = Math.max(1, width);
      const spanY = Math.max(1, height);
      const prng = createRandom(
        (state.titleSeed ^
          Math.imul(state.transitionCount + 1, 0x9e3779b1)) >>>
          0
      );
      const siteCount = 5 + Math.floor(prng() * 2);
      const delays = [];
      for (let i = 0; i < siteCount; i++) delays.push(i);
      for (let i = delays.length - 1; i > 0; i--) {
        const swap = Math.floor(prng() * (i + 1));
        const temp = delays[i];
        delays[i] = delays[swap];
        delays[swap] = temp;
      }
      const sites = [];
      for (let i = 0; i < siteCount; i++) {
        sites.push({
          x: minX + prng() * spanX,
          y: minY + prng() * spanY,
          delay: ((delays[i] + prng() * 0.7) / siteCount) * 0.7,
        });
      }

      let minRaw = Infinity;
      let maxRaw = -Infinity;
      for (let i = 0; i < cells.length; i++) {
        const cell = cells[i];
        let best = Infinity;
        let nearest = null;
        for (let s = 0; s < sites.length; s++) {
          const site = sites[s];
          const dx = cell.gx - site.x;
          const dy = cell.gy - site.y;
          const distance = dx * dx + dy * dy;
          if (distance < best) {
            best = distance;
            nearest = site;
          }
        }
        const localDistance = Math.sqrt(best) / Math.max(1, spanX);
        const raw = nearest.delay + localDistance * 0.3;
        cell.raw = raw;
        if (raw < minRaw) minRaw = raw;
        if (raw > maxRaw) maxRaw = raw;
      }

      const inv = maxRaw - minRaw > 1e-6 ? 1 / (maxRaw - minRaw) : 0;
      for (let i = 0; i < cells.length; i++) {
        const cell = cells[i];
        const normalized = (cell.raw - minRaw) * inv;
        const jitter =
          (hash01(cell.seed * 57.1 + state.transitionCount * 7.31) - 0.5) *
          0.1;
        cell.threshold = clamp(normalized * 0.95 + 0.02 + jitter, 0, 1);
      }
    };

    const computeBurnThresholds = () => {
      const cells = state.cells;
      const { minX, minY, width, height } = state.bounds;
      const spanX = Math.max(1, width);
      const spanY = Math.max(1, height);
      const phase =
        hash01(
          state.titleSeed * 0.0001 + state.transitionCount * 11.37 + 2.19
        ) * TAU;
      const rise = hash01(state.transitionCount * 5.91 + 1.73) > 0.5 ? 1 : -1;
      const drift = (hash01(state.transitionCount * 8.29 + 4.11) - 0.5) * 0.34;

      let minRaw = Infinity;
      let maxRaw = -Infinity;
      for (let i = 0; i < cells.length; i++) {
        const cell = cells[i];
        const u = (cell.gx - minX) / spanX;
        const v = (cell.gy - minY) / spanY;
        // The chosen edge ignites first; slow tongues of flame lick ahead
        // along x while isolated embers pop out, so the front stays ragged.
        const edge = rise > 0 ? 1 - v : v;
        const tongues =
          0.2 * Math.sin(u * 5.9 + phase) +
          0.11 * Math.sin(u * 13.7 - v * 2.9 + phase * 1.7) +
          0.06 * Math.sin(v * 9.3 + u * 4.1 - phase * 2.3);
        const ember =
          (hash01(cell.seed * 87.3 + state.transitionCount * 4.61) - 0.5) *
          0.16;
        const raw =
          edge * 0.64 +
          u * drift +
          tongues +
          ember +
          0.05 * Math.sin((u + v) * 7.1 + phase * 3.1);
        cell.raw = raw;
        if (raw < minRaw) minRaw = raw;
        if (raw > maxRaw) maxRaw = raw;
      }

      const inv = maxRaw - minRaw > 1e-6 ? 1 / (maxRaw - minRaw) : 0;
      for (let i = 0; i < cells.length; i++) {
        const cell = cells[i];
        const normalized = (cell.raw - minRaw) * inv;
        const cinder =
          (hash01(cell.seed * 43.9 + state.transitionCount * 9.13) - 0.5) *
          0.08;
        cell.threshold = clamp(normalized * 0.94 + 0.02 + cinder, 0, 1);
      }
    };

    const computeScanlinesThresholds = () => {
      const cells = state.cells;
      const { minX, minY, width, height } = state.bounds;
      const spanX = Math.max(1, width);
      const spanY = Math.max(1, height);
      const prng = createRandom(
        (state.titleSeed ^
          Math.imul(state.transitionCount + 1, 0x27d4eb2d)) >>>
          0
      );
      const lineCount = 24 + Math.floor(prng() * 12);
      const sliceCount = 4 + Math.floor(prng() * 4);
      const down = prng() > 0.5;
      const lineDelay = [];
      for (let i = 0; i < lineCount; i++) lineDelay.push(prng() * 0.07);
      const sliceShift = [];
      for (let i = 0; i < sliceCount; i++) {
        sliceShift.push((prng() - 0.5) * 0.24);
      }
      const glitchRow = Math.floor(prng() * lineCount);
      const glitchDelta = 0.18 + prng() * 0.22;

      let minRaw = Infinity;
      let maxRaw = -Infinity;
      for (let i = 0; i < cells.length; i++) {
        const cell = cells[i];
        const u = (cell.gx - minX) / spanX;
        const v = (cell.gy - minY) / spanY;
        const vv = down ? v : 1 - v;
        const row = clamp(Math.floor(vv * lineCount), 0, lineCount - 1);
        const slice = clamp(Math.floor(u * sliceCount), 0, sliceCount - 1);
        const interlace = row % 2 === 0 ? 0 : 0.035;
        // Every row shares one threshold so the front flips in crisp horizontal
        // scanlines; horizontal slices and one glitch row tear the raster.
        let raw =
          ((row + 0.5) / lineCount) * 0.84 +
          lineDelay[row] +
          sliceShift[slice] +
          interlace +
          (hash01(cell.seed * 63.1 + state.transitionCount * 6.7) - 0.5) *
            0.03;
        if (row === glitchRow) raw -= glitchDelta;
        cell.raw = raw;
        if (raw < minRaw) minRaw = raw;
        if (raw > maxRaw) maxRaw = raw;
      }

      const inv = maxRaw - minRaw > 1e-6 ? 1 / (maxRaw - minRaw) : 0;
      for (let i = 0; i < cells.length; i++) {
        const cell = cells[i];
        const normalized = (cell.raw - minRaw) * inv;
        const jitter =
          (hash01(cell.seed * 51.9 + state.transitionCount * 8.23) - 0.5) *
          0.035;
        cell.threshold = clamp(normalized * 0.96 + 0.02 + jitter, 0, 1);
      }
    };

    const normalizePattern = (pattern, fallback) =>
      TRANSITION_PATTERNS.indexOf(pattern) >= 0 ? pattern : fallback;

    const patternDuration = (pattern) => {
      if (pattern === "voronoi") return VORONOI_DURATION;
      if (pattern === "burn") return BURN_DURATION;
      if (pattern === "scanline") return SCANLINE_DURATION;
      return WAVE_DURATION;
    };

    const computePatternThresholds = (pattern) => {
      if (pattern === "voronoi") computeVoronoiThresholds();
      else if (pattern === "burn") computeBurnThresholds();
      else if (pattern === "scanline") computeScanlinesThresholds();
      else computeWaveThresholds();
    };

    const pickNextFont = (fromFont, fontCount) => {
      if (fontCount < 2) return fromFont;
      const prng = createRandom(
        (state.titleSeed ^
          Math.imul(state.transitionCount + 1, 0x85ebca6b)) >>>
          0
      );
      let picked = Math.floor(prng() * (fontCount - 1));
      if (picked >= fromFont) picked += 1;
      return picked;
    };

    const pickNextPattern = () => {
      const count = TRANSITION_PATTERNS.length;
      const prng = createRandom(
        (state.titleSeed ^
          Math.imul(state.transitionCount + 1, 0xc2b2ae35)) >>>
          0
      );
      const current = TRANSITION_PATTERNS.indexOf(state.pattern);
      if (current < 0) {
        return TRANSITION_PATTERNS[Math.floor(prng() * count)];
      }
      // Skip the pattern we just used so consecutive moves stay fresh.
      const offset = 1 + Math.floor(prng() * (count - 1));
      return TRANSITION_PATTERNS[(current + offset) % count];
    };

    const beginTransition = (pattern, duration, targetFont) => {
      const fontCount = state.fonts.length;
      if (fontCount < 2) return;
      const fromFont = normalizeFontIndex(state.targetFont, fontCount);
      let toFont;
      if (targetFont !== undefined && targetFont !== null) {
        toFont = normalizeFontIndex(targetFont, fontCount);
        if (toFont === fromFont) return;
      } else {
        toFont = pickNextFont(fromFont, fontCount);
      }
      state.fromFont = fromFont;
      state.toFont = toFont;
      state.pattern = normalizePattern(pattern, "wave");
      computePatternThresholds(state.pattern);
      state.transitionCount++;
      state.phase = "transition";
      state.phaseElapsed = 0;
      state.progress = 0;
      state.phaseDuration =
        Number(duration) > 0 ? duration : patternDuration(state.pattern);
    };

    const sampleCell = (cell) => {
      let desired = normalizeFontIndex(state.targetFont, state.fonts.length);
      if (state.phase === "transition") {
        desired =
          state.progress >= cell.threshold ? state.toFont : state.fromFont;
      }
      if (desired !== cell.font) {
        setCellFont(cell, desired);
      } else if (!cell.active) {
        const replacement = spawnCellParticle(cell, cell.font, 0, false);
        if (replacement) cell.active = replacement;
      }
    };

    const runSampling = (dt) => {
      const cells = state.cells;
      if (!cells.length) return;
      const rnd = state.random;

      state.sampleAccum +=
        (dt / 1000) * CELL_SAMPLES_PER_SECOND * cells.length;
      if (state.sampleAccum > cells.length * 1.5) {
        state.sampleAccum = cells.length * 1.5;
      }
      let samples = Math.floor(state.sampleAccum);
      state.sampleAccum -= samples;
      while (samples-- > 0) {
        sampleCell(cells[Math.floor(rnd() * cells.length)]);
      }

      const fontCount = state.fonts.length;
      if (
        STRAY_SPAWNS_PER_SECOND > 0 &&
        state.phase !== "intro" &&
        fontCount > 1
      ) {
        state.strayAccum += (dt / 1000) * STRAY_SPAWNS_PER_SECOND;
        while (state.strayAccum >= 1) {
          state.strayAccum -= 1;
          const cell = cells[Math.floor(rnd() * cells.length)];
          const other =
            (cell.font + 1 + Math.floor(rnd() * (fontCount - 1))) % fontCount;
          if (cell.cov[other] >= SPAWN_COVERAGE) {
            spawnCellParticle(cell, other, 0, true);
          }
        }
      }
    };

    const advanceTimeline = (dt) => {
      state.phaseElapsed += dt;
      if (state.phase === "intro") {
        if (state.phaseElapsed >= INTRO_DURATION) {
          state.phase = "hold";
          state.phaseElapsed = 0;
          state.phaseDuration = HOLD_DURATION;
          state.progress = 1;
        }
        return;
      }
      if (state.phase === "hold") {
        if (state.autoMorph && state.phaseElapsed >= state.phaseDuration) {
          const pattern = pickNextPattern();
          beginTransition(pattern, 0);
        }
        return;
      }
      state.progress = Math.min(1, state.phaseElapsed / state.phaseDuration);
      if (state.phaseElapsed >= state.phaseDuration) {
        const toFont = state.toFont;
        for (let i = 0; i < state.cells.length; i++) {
          const cell = state.cells[i];
          if (cell.font !== toFont) setCellFont(cell, toFont);
        }
        state.targetFont = toFont;
        state.phase = "hold";
        state.phaseElapsed = 0;
        state.phaseDuration = HOLD_DURATION;
        state.progress = 1;
      }
    };

    const tick = (dt) => {
      if (state.destroyed || !state.cells.length) return;
      state.time += dt;
      advanceTimeline(dt);
      runSampling(dt);
      const dark = isDark();
      stepParticles(dt, dark);
      drawParticles(dark);
    };

    const rebuild = () => {
      if (state.destroyed) return;
      const fonts = state.fonts;
      if (!fonts.length) return;
      const fontA = fonts[0];
      const dark = isDark();
      syncCanvas();

      for (let i = 0; i < state.particles.length; i++) {
        const particle = state.particles[i];
        particle.cell = null;
        state.pool.push(particle);
      }
      state.particles.length = 0;
      state.cells = [];
      state.sampleAccum = 0;
      state.strayAccum = 0;
      state.time = 0;

      const layoutOptions = {
        fontSize: state.fontSize,
        letterSpacing: state.letterSpacing,
        lineHeight: state.lineHeight,
        maxWidth: state.maxWidth,
        boxWidth: state.boxWidth,
        boxHeight: state.boxHeight,
        align: state.align,
        transform: state.transform,
        noWrap: state.noWrap,
      };
      const layout = PF.layoutParticleText(fontA, state.runs, layoutOptions);
      for (let f = 0; f < fonts.length; f++) fonts[f].ensureGlyphs(layout.text);
      state.titleSeed = hashString(layout.text || "");
      state.random = createRandom(state.titleSeed ^ 0x85ebca6b);

      const cells = buildCells(layout, fonts);
      state.cells = cells;
      computeBounds(cells);

      const grid = fontA.grid;
      const perEm = grid ? grid.perEm : 22;
      state.pitch = state.fontSize / perEm;
      const dotCss = Math.max(MIN_DOT_CSS, state.pitch * state.dotRatio);
      state.baseDotSize = Math.max(1, Math.round(dotCss * state.dpr));

      state.targetFont = normalizeFontIndex(state.targetFont, fonts.length);
      state.fromFont = state.targetFont;
      state.toFont = state.targetFont;
      state.phase = "intro";
      state.phaseElapsed = 0;
      state.phaseDuration = INTRO_DURATION;
      state.progress = 1;
      state.transitionCount = 0;

      const spanX = Math.max(1, state.bounds.width);
      for (let i = 0; i < cells.length; i++) {
        const cell = cells[i];
        cell.font = state.targetFont;
        cell.active = null;
        cell.threshold = 0;
        const normalizedX = (cell.gx - state.bounds.minX) / spanX;
        const delay = normalizedX * INTRO_STAGGER + state.random() * 80;
        const particle = spawnCellParticle(cell, cell.font, delay, false);
        if (particle) cell.active = particle;
      }

      stepParticles(60, dark);
      drawParticles(dark);
      scheduleFrame();
    };

    const setVisible = (visible) => {
      if (state.destroyed) return;
      state.visible = Boolean(visible);
      if (state.visible) scheduleFrame();
    };

    const setFont = (fontIndex, opts = {}) => {
      if (state.destroyed || !state.fonts.length) return;
      const target = normalizeFontIndex(fontIndex, state.fonts.length);
      if (opts.immediate) {
        for (let i = 0; i < state.cells.length; i++) {
          setCellFont(state.cells[i], target);
        }
        state.targetFont = target;
        state.fromFont = target;
        state.toFont = target;
        state.phase = "hold";
        state.phaseElapsed = 0;
        state.phaseDuration = HOLD_DURATION;
        state.progress = 1;
        scheduleFrame();
        return;
      }
      if (state.phase === "transition") {
        state.targetFont = state.toFont;
        state.phase = "hold";
        state.phaseElapsed = 0;
      }
      if (target === state.targetFont) return;
      const pattern = normalizePattern(opts.pattern, "wave");
      beginTransition(pattern, opts.duration || 0, target);
      scheduleFrame();
    };

    const update = (nextOptions = {}) => {
      if (state.destroyed || !nextOptions) return;
      if (nextOptions.fonts) state.fonts = normalizeFonts(nextOptions.fonts);
      if (nextOptions.runs !== undefined) state.runs = nextOptions.runs;
      else if (nextOptions.text !== undefined) state.runs = nextOptions.text;
      const numericKeys = [
        "fontSize",
        "letterSpacing",
        "lineHeight",
        "maxWidth",
        "boxWidth",
        "boxHeight",
      ];
      for (let i = 0; i < numericKeys.length; i++) {
        const key = numericKeys[i];
        if (key in nextOptions && nextOptions[key] !== undefined) {
          state[key] = nextOptions[key];
        }
      }
      if (nextOptions.align) state.align = nextOptions.align;
      if (nextOptions.transform !== undefined) {
        state.transform = nextOptions.transform;
      }
      if (nextOptions.noWrap !== undefined) {
        state.noWrap = Boolean(nextOptions.noWrap);
      }
      if ("autoMorph" in nextOptions) {
        state.autoMorph = nextOptions.autoMorph !== false;
      }
      rebuild();
    };

    const setText = (next, fonts) => {
      update({
        runs: next,
        fonts: fonts ? normalizeFonts(fonts) : undefined,
      });
    };

    const resize = (nextOptions) => {
      if (state.destroyed) return;
      if (nextOptions) update(nextOptions);
      else rebuild();
    };

    let intersectionObserver = null;
    let controller = null;

    const destroy = () => {
      if (state.destroyed) return;
      state.destroyed = true;
      if (intersectionObserver) {
        intersectionObserver.disconnect();
        intersectionObserver = null;
      }
      renderers.delete(controller);
      if (!renderers.size) {
        if (rafId) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
        lastFrameTime = 0;
      }
      state.cells = [];
      state.particles = [];
      state.pool = [];
      state.respawnScratch = [];
    };

    controller = {
      canvas,
      get destroyed() {
        return state.destroyed;
      },
      get visible() {
        return state.visible;
      },
      tick,
      setVisible,
      setText,
      setFont,
      morphTo: setFont,
      update,
      resize,
      destroy,
      state,
    };

    renderers.add(controller);
    rebuild();
    scheduleFrame();

    if (typeof IntersectionObserver === "function" && canvas.isConnected) {
      intersectionObserver = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            controller.setVisible(entry.isIntersecting);
          }
        },
        { threshold: 0 }
      );
      intersectionObserver.observe(canvas);
    }

    return controller;
  };

  /* ---------- Title integration ---------- */

  const collectTitleRuns = (element) => {
    const runs = [];
    const walk = (node, accent) => {
      if (node.nodeType === 3) {
        runs.push({ text: node.nodeValue || "", accent });
        return;
      }
      if (node.nodeType !== 1) return;
      if (
        node.classList &&
        node.classList.contains("particle-title-canvas")
      ) {
        return;
      }
      const nextAccent =
        accent || Boolean(node.classList && node.classList.contains("accent"));
      const children = node.childNodes;
      for (let i = 0; i < children.length; i++) {
        walk(children[i], nextAccent);
      }
    };
    walk(element, false);
    return runs;
  };

  const readTitleStyle = (element) => {
    const computed = window.getComputedStyle(element);
    const fontSize = parseFloat(computed.fontSize) || 48;
    const spacingRaw = computed.letterSpacing;
    const spacingPx = spacingRaw === "normal" ? 0 : parseFloat(spacingRaw) || 0;
    const lineHeightRaw = parseFloat(computed.lineHeight);
    const lineHeight =
      Number.isFinite(lineHeightRaw) && lineHeightRaw > 0
        ? lineHeightRaw / fontSize
        : 1.22;
    let align = "left";
    if (computed.textAlign === "center") align = "center";
    else if (computed.textAlign === "right" || computed.textAlign === "end") {
      align = "right";
    }
    let transform = "none";
    if (computed.textTransform === "uppercase") transform = "uppercase";
    else if (computed.textTransform === "lowercase") transform = "lowercase";
    return {
      fontSize,
      letterSpacing: spacingPx / fontSize,
      lineHeight,
      align,
      transform,
    };
  };

  let measureContext = null;
  const measureTextWidth = (font, text, fontSize, spacingPx) => {
    if (!measureContext) {
      const canvas = document.createElement("canvas");
      measureContext = canvas.getContext("2d");
    }
    if (!measureContext) return 0;
    const spec = font.spec || {};
    measureContext.font = `${spec.style || "normal"} ${spec.weight || 400} ${fontSize}px "${spec.family}"`;
    return measureContext.measureText(text).width + spacingPx * text.length;
  };

  const fitRunsToWidth = (runs, font, style, maxWidth, ellipsisChar) => {
    const ellipsis = ellipsisChar || "…";
    if (!font || !(maxWidth > 0)) return runs;
    const fontSize = style.fontSize;
    const spacingPx = style.letterSpacing * fontSize;
    const chars = [];
    const accents = [];
    let pendingSpace = false;
    let pendingAccent = false;

    for (const run of runs) {
      if (!run || typeof run.text !== "string") continue;
      const text =
        style.transform === "uppercase"
          ? run.text.toUpperCase()
          : style.transform === "lowercase"
            ? run.text.toLowerCase()
            : run.text;
      for (const char of text) {
        if (/\s/.test(char)) {
          if (chars.length && chars[chars.length - 1] !== " ") {
            pendingSpace = true;
            pendingAccent = Boolean(run.accent);
          }
        } else {
          if (pendingSpace) {
            chars.push(" ");
            accents.push(pendingAccent);
            pendingSpace = false;
          }
          chars.push(char);
          accents.push(Boolean(run.accent));
        }
      }
    }
    while (chars.length && chars[chars.length - 1] === " ") {
      chars.pop();
      accents.pop();
    }
    if (!chars.length) return runs;

    const fullText = chars.join("");
    if (measureTextWidth(font, fullText, fontSize, spacingPx) <= maxWidth + 0.01) {
      return runs;
    }

    let cut = chars.length - 1;
    while (cut > 0) {
      const prefix = chars.slice(0, cut).join("").replace(/\s+$/, "");
      if (
        measureTextWidth(font, prefix + ellipsis, fontSize, spacingPx) <=
        maxWidth + 0.01
      ) {
        break;
      }
      cut--;
    }
    let trimmed = cut;
    while (trimmed > 0 && chars[trimmed - 1] === " ") trimmed--;

    const outRuns = [];
    const append = (char, accent) => {
      const last = outRuns[outRuns.length - 1];
      if (last && last.accent === accent) last.text += char;
      else outRuns.push({ text: char, accent });
    };
    for (let i = 0; i < trimmed; i++) append(chars[i], accents[i]);
    append(ellipsis, false);
    return outRuns;
  };

  const measureTitleBox = (rect, style, config) => {
    const width = Math.max(1, rect.width);
    const height = Math.max(1, rect.height);
    const pad = Math.max(config.paddingMin, style.fontSize * config.paddingScale);
    return {
      width,
      height,
      pad,
      boxWidth: Math.round(width + pad * 2),
      boxHeight: Math.round(height + pad * 2),
    };
  };

  const prepareContent = (element, config, masterFont) => {
    const style = readTitleStyle(element);
    const rect = element.getBoundingClientRect();
    let runs = collectTitleRuns(element);
    if (config.truncate) {
      runs = fitRunsToWidth(runs, masterFont, style, Math.max(1, rect.width));
    }
    const box = measureTitleBox(rect, style, config);
    return { style, rect, runs, box };
  };

  let pendingEnhances = 0;
  const releaseLoadingClass = () => {
    if (pendingEnhances === 0) {
      document.documentElement.classList.remove("particle-titles-loading");
    }
  };

  const releaseToken = (token) => {
    if (activeTitles.get(token.element) === token) {
      activeTitles.delete(token.element);
    }
  };

  const cancelTitle = (token) => {
    if (!token || token.cancelled) return;
    token.cancelled = true;
    if (typeof token.cleanup === "function") token.cleanup();
    releaseToken(token);
  };

  const enhanceTitle = async (element, config) => {
    if (!element || activeTitles.has(element) || reducedMotion) return;
    let canvas = null;
    let renderer = null;
    let resizeObserver = null;
    let mutationObserver = null;
    let relayout = null;

    const token = {
      element,
      cancelled: false,
      cleanup: () => {
        if (resizeObserver) {
          resizeObserver.disconnect();
          resizeObserver = null;
        }
        if (mutationObserver) {
          mutationObserver.disconnect();
          mutationObserver = null;
        }
        if (relayout) {
          window.removeEventListener("resize", relayout);
          relayout = null;
        }
        if (renderer) {
          renderer.destroy();
          renderer = null;
        }
        if (canvas && canvas.parentNode) canvas.remove();
        element.classList.remove(
          "has-particle-title-pending",
          "has-particle-title"
        );
      },
    };
    activeTitles.set(element, token);
    pendingEnhances++;
    element.classList.add("has-particle-title-pending");

    const gridOptions = {
      perEm: config.gridPerEm,
      emSize: EM_SIZE,
      threshold: COVERAGE_THRESHOLD,
      sample: element.textContent || "",
    };

    try {
      let loadedFonts = null;
      try {
        loadedFonts = await Promise.all(
          config.fonts.map((spec) =>
            PF.extractParticleFont(spec, gridOptions)
          )
        );
      } catch (error) {
        loadedFonts = null;
      }

      if (token.cancelled || !element.isConnected) {
        releaseToken(token);
        return;
      }
      if (!loadedFonts || !loadedFonts[0]) {
        token.cleanup();
        releaseToken(token);
        return;
      }

      const fonts = [];
      let initialIndex = 0;
      for (let i = 0; i < loadedFonts.length; i++) {
        if (!loadedFonts[i]) continue;
        if (i === config.initialFont) initialIndex = fonts.length;
        fonts.push(loadedFonts[i]);
      }
      if (!fonts.length) {
        token.cleanup();
        releaseToken(token);
        return;
      }
      const masterFont = fonts[0];
      if (initialIndex >= fonts.length) initialIndex = 0;

      let content = prepareContent(element, config, masterFont);

      canvas = document.createElement("canvas");
      canvas.className = "particle-title-canvas";
      canvas.setAttribute("aria-hidden", "true");
      element.appendChild(canvas);

      renderer = createParticleTextRenderer(canvas, {
        fonts,
        fontIndex: initialIndex,
        runs: content.runs,
        fontSize: content.style.fontSize,
        letterSpacing: content.style.letterSpacing,
        lineHeight: content.style.lineHeight,
        align: content.style.align,
        transform: content.style.transform,
        maxWidth: content.box.width,
        boxWidth: content.box.boxWidth,
        boxHeight: content.box.boxHeight,
        noWrap: Boolean(config.truncate),
        autoMorph: true,
        brightness: config.brightness,
        sparkChance: config.sparkChance,
        dotRatio: config.dotRatio,
      });

      if (!renderer) {
        token.cleanup();
        releaseToken(token);
        return;
      }

      element.classList.remove("has-particle-title-pending");
      element.classList.add("has-particle-title");

      const sizeKey = () => {
        const rect = element.getBoundingClientRect();
        const currentStyle = readTitleStyle(element);
        return [
          Math.round(rect.width * 100) / 100,
          Math.round(rect.height * 100) / 100,
          currentStyle.fontSize,
          currentStyle.letterSpacing,
          currentStyle.lineHeight,
          currentStyle.align,
          currentStyle.transform,
          Math.min(window.devicePixelRatio || 1, MAX_DPR),
        ].join("|");
      };
      let lastKey = sizeKey();

      const applyLayout = () => {
        if (token.cancelled || !element.isConnected || !renderer) return;
        content = prepareContent(element, config, masterFont);
        renderer.update({
          runs: content.runs,
          fontSize: content.style.fontSize,
          letterSpacing: content.style.letterSpacing,
          lineHeight: content.style.lineHeight,
          align: content.style.align,
          transform: content.style.transform,
          maxWidth: content.box.width,
          boxWidth: content.box.boxWidth,
          boxHeight: content.box.boxHeight,
          noWrap: Boolean(config.truncate),
        });
      };

      relayout = () => {
        if (token.cancelled || !element.isConnected) return;
        const key = sizeKey();
        if (key === lastKey) return;
        lastKey = key;
        applyLayout();
      };

      if (typeof ResizeObserver === "function") {
        resizeObserver = new ResizeObserver(relayout);
        resizeObserver.observe(element);
      }
      window.addEventListener("resize", relayout, { passive: true });

      if (config.observeText && typeof MutationObserver === "function") {
        const observeTextMutations = () => {
          mutationObserver.observe(element, {
            childList: true,
            characterData: true,
            subtree: true,
          });
        };
        mutationObserver = new MutationObserver(() => {
          if (token.cancelled || !element.isConnected) return;
          mutationObserver.disconnect();
          if (canvas && canvas.parentNode !== element) {
            element.appendChild(canvas);
          }
          lastKey = sizeKey();
          applyLayout();
          observeTextMutations();
        });
        observeTextMutations();
      }
    } catch (error) {
      token.cleanup();
      releaseToken(token);
    } finally {
      pendingEnhances--;
      if (pendingEnhances === 0) releaseLoadingClass();
    }
  };

  const destroyAllTitles = () => {
    Array.from(activeTitles.values()).forEach(cancelTitle);
    document.documentElement.classList.remove("particle-titles-loading");
  };

  const initPageTitles = () => {
    activeTitles.forEach((token, element) => {
      if (!element.isConnected) cancelTitle(token);
    });
    if (reducedMotion) {
      document.documentElement.classList.remove("particle-titles-loading");
      return;
    }
    let found = 0;
    for (let t = 0; t < TITLE_TARGETS.length; t++) {
      const config = TITLE_TARGETS[t];
      const targets = document.querySelectorAll(config.selector);
      found += targets.length;
      targets.forEach((element) => {
        if (!activeTitles.has(element)) enhanceTitle(element, config);
      });
    }
    if (!found) releaseLoadingClass();
  };

  if (reducedMotionQuery) {
    const handleMotionChange = (event) => {
      reducedMotion = event.matches;
      if (reducedMotion) destroyAllTitles();
      else initPageTitles();
    };
    if (reducedMotionQuery.addEventListener) {
      reducedMotionQuery.addEventListener("change", handleMotionChange);
    } else if (reducedMotionQuery.addListener) {
      reducedMotionQuery.addListener(handleMotionChange);
    }
  }

  document.addEventListener("DOMContentLoaded", initPageTitles);
  document.addEventListener("redward:pagechange", initPageTitles);
  if (document.readyState !== "loading") initPageTitles();

  window.ParticleText = {
    createParticleTextRenderer,
    initPageTitles,
    destroyAllTitles,
    fonts: {
      display: OPEN_SANS,
      digital: PIXELIFY,
      fraktur: FRAKTUR,
      kings: KINGS,
      fleur: FLEUR_DE_LEAH,
      nabla: NABLA,
      bodoni: BODONI_MODA,
      consent: MANUFACTURING_CONSENT,
      astloch: ASTLOCH,
      sankofa: SANKOFA_DISPLAY,
    },
  };
})();
