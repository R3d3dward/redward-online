/* redward.online — particle text renderer and font morph controller.
   System 2 of docs/particle-font-system.md.

   Renders ParticleTextLayout targets as crisp square dots in the same visual
   language as the player EQ and particle images (near-black ink in light mode,
   coral in dark mode), assembles text from dust, and morphs between two fonts
   using shared lattice slots with staggered motion and a subtle glitch layer.

   Public API (window.ParticleText):
     createParticleTextRenderer(canvas, options) -> controller | null
     initPageTitles()
     destroyAllTitles()

   Page headline integration automatically enhances `.page-heading h1` titles,
   bouncing between the current display font (Open Sans 800) and the player's
   digital font (Pixelify Sans 700). The real DOM text stays for screen readers
   and is the fallback under prefers-reduced-motion or when fonts/canvas fail.
*/

(function () {
  "use strict";

  const PF = window.ParticleFont;
  if (!PF) return;

  const TAU = Math.PI * 2;

  // Tuning knobs:
  // GRID_OPTIONS must match between both fonts so lattice slots map 1:1.
  // ASSEMBLE_DURATION / MORPH_DURATION / HOLD_DURATION drive the timeline:
  // assemble from dust, hold, bounce to the other font, hold, repeat.
  // STAGGER spreads particle start times; DOT_RATIO is the dot size relative
  // to the lattice pitch; MORPH_SCATTER is the mid-morph displacement in em.
  const SELECTOR = ".page-heading h1";
  const DISPLAY_FONT = { family: "Open Sans", weight: 800, style: "normal" };
  const DIGITAL_FONT = { family: "Pixelify Sans", weight: 700, style: "normal" };
  const GRID_OPTIONS = { perEm: 22, emSize: 160 };
  const ASSEMBLE_DURATION = 1150;
  const MORPH_DURATION = 1250;
  const HOLD_DURATION = 2900;
  const STAGGER = 0.28;
  const DOT_RATIO = 0.62;
  const BASE_ALPHA = 0.95;
  const MORPH_SCATTER = 0.06;
  const ASSEMBLE_MIN_RADIUS = 0.24;
  const ASSEMBLE_MAX_RADIUS = 0.82;
  const ASSEMBLE_DUST_ALPHA = 0.15;
  const SHIMMER_AMPLITUDE = 0.05;
  const SHIMMER_SPEED = 0.0016;
  const GLITCH_STRENGTH = 0.04;
  const MAX_DPR = 2;

  const PALETTE_DARK = {
    normal: "rgb(255, 132, 114)",
    accent: "rgb(255, 226, 208)",
  };
  const PALETTE_LIGHT = {
    normal: "rgb(11, 11, 12)",
    accent: "rgb(207, 68, 62)",
  };

  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

  const hash01 = (value) => {
    const x = Math.sin(value * 127.1 + 311.7) * 43758.5453123;
    return x - Math.floor(x);
  };

  const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
  const easeInOutCubic = (t) =>
    t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

  const isDark = () =>
    document.documentElement.getAttribute("data-theme") === "dark";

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
    const dt = lastFrameTime ? Math.min(64, now - lastFrameTime) : 16.67;
    lastFrameTime = now;
    let active = false;
    renderers.forEach((renderer) => {
      if (renderer.destroyed || !renderer.visible) return;
      active = true;
      renderer.tick(dt, now);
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

  /* ---------- Plans ---------- */

  const createStaticPlan = (layout) => ({
    count: layout.count,
    fromX: layout.x,
    fromY: layout.y,
    toX: layout.x,
    toY: layout.y,
    weightFrom: layout.weight,
    weightTo: layout.weight,
    accent: layout.accent,
    delay: null,
    seed: layout.seed,
    fadeIn: null,
    fadeOut: null,
    scatterX: null,
    scatterY: null,
  });

  const createAssemblePlan = (layout, fontSize) => {
    const count = layout.count;
    const fromX = new Float32Array(count);
    const fromY = new Float32Array(count);
    const delay = new Float32Array(count);
    const fadeIn = new Float32Array(count).fill(1);
    const fadeOut = new Float32Array(count).fill(ASSEMBLE_DUST_ALPHA);

    let minX = Infinity;
    let maxX = -Infinity;
    for (let i = 0; i < count; i++) {
      const x = layout.x[i];
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
    }
    const span = maxX - minX;

    for (let i = 0; i < count; i++) {
      const seed = layout.seed[i];
      const angle = hash01(seed * 43.1 + 0.7) * TAU;
      const radius =
        fontSize *
        (ASSEMBLE_MIN_RADIUS +
          hash01(seed * 19.7 + 4.2) *
            (ASSEMBLE_MAX_RADIUS - ASSEMBLE_MIN_RADIUS));
      fromX[i] = layout.x[i] + Math.cos(angle) * radius;
      fromY[i] = layout.y[i] + Math.sin(angle) * radius * 0.78;
      const normalizedX = span > 0.001 ? (layout.x[i] - minX) / span : 0;
      delay[i] = clamp(normalizedX * 0.55 + seed * 0.45, 0, 1);
    }

    return {
      count,
      fromX,
      fromY,
      toX: layout.x,
      toY: layout.y,
      weightFrom: layout.weight,
      weightTo: layout.weight,
      accent: layout.accent,
      delay,
      seed: layout.seed,
      fadeIn,
      fadeOut,
      scatterX: null,
      scatterY: null,
    };
  };

  const normalizeFonts = (value) => {
    if (!value) return [null, null];
    if (Array.isArray(value)) {
      const first = value[0] || null;
      return [first, value[1] || first];
    }
    return [value, value];
  };

  /* ---------- Drawing ---------- */

  const drawPlan = (
    state,
    plan,
    progress,
    easeFn,
    scatterAmplitude,
    glitch
  ) => {
    const ctx = state.ctx;
    const canvas = state.canvas;
    const dpr = state.dpr;
    const dark = isDark();
    const palette = dark ? PALETTE_DARK : PALETTE_LIGHT;
    const alphaScale = BASE_ALPHA * (dark ? 1 : 0.92);
    const invStagger = 1 / (1 - STAGGER);
    const time = state.time;
    const dotSize = state.dotSize;
    const count = plan.count;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!count) return;
    if (dark) ctx.globalCompositeOperation = "lighter";

    const hasDelay = plan.delay !== null && plan.delay !== undefined;
    const hasFade =
      plan.fadeIn !== null &&
      plan.fadeIn !== undefined &&
      plan.fadeOut !== null &&
      plan.fadeOut !== undefined;
    const fromX = plan.fromX;
    const fromY = plan.fromY;
    const toX = plan.toX;
    const toY = plan.toY;
    const weightFrom = plan.weightFrom;
    const weightTo = plan.weightTo;
    const accent = plan.accent;
    const seed = plan.seed;
    const delay = plan.delay;
    const fadeIn = plan.fadeIn;
    const fadeOut = plan.fadeOut;
    const scatterX = plan.scatterX;
    const scatterY = plan.scatterY;
    const useScatter = scatterAmplitude > 0 && scatterX && scatterY;
    const glitchTick = Math.floor(time / 85);
    const glitchStrength = state.fontSize * GLITCH_STRENGTH;

    // Two passes (normal then accent) let us set fillStyle only twice per frame
    // instead of allocating an rgba string for every dot.
    for (let pass = 0; pass < 2; pass++) {
      ctx.fillStyle = pass === 0 ? palette.normal : palette.accent;
      for (let i = 0; i < count; i++) {
        const isAccent = accent[i] !== 0;
        if (pass === 1 ? !isAccent : isAccent) continue;

        let localT = progress;
        if (hasDelay) {
          localT = clamp((progress - delay[i] * STAGGER) * invStagger, 0, 1);
        }
        const eased = easeFn(localT);

        const fx = fromX[i];
        const fy = fromY[i];
        const tx = toX[i];
        const ty = toY[i];
        let x = fx + (tx - fx) * eased;
        let y = fy + (ty - fy) * eased;

        if (useScatter) {
          const wave = Math.sin(Math.PI * eased);
          if (wave > 0.0001) {
            const amplitude = wave * scatterAmplitude;
            x += scatterX[i] * amplitude;
            y += scatterY[i] * amplitude;
            if (glitch && wave > 0.32) {
              // Deterministic brief x-jitter on a small subset near the peak.
              const gate = Math.sin(seed[i] * 91.7 + glitchTick * 12.9898);
              if (gate > 0.93) {
                x +=
                  (gate > 0.965 ? 1 : -1) * glitchStrength * wave;
              }
            }
          }
        }

        let presence = 1;
        if (hasFade) {
          presence = fadeOut[i] + (fadeIn[i] - fadeOut[i]) * eased;
        }
        if (presence <= 0.002) continue;

        const weight = weightFrom[i] + (weightTo[i] - weightFrom[i]) * eased;
        const shimmer =
          1 -
          SHIMMER_AMPLITUDE +
          SHIMMER_AMPLITUDE *
            Math.sin(time * SHIMMER_SPEED + seed[i] * TAU * 3);
        let alpha = presence * (0.32 + 0.68 * weight) * alphaScale * shimmer;
        if (alpha <= 0.004) continue;
        if (alpha > 1) alpha = 1;

        ctx.globalAlpha = alpha;
        ctx.fillRect(
          Math.round(x * dpr),
          Math.round(y * dpr),
          dotSize,
          dotSize
        );
      }
    }

    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  };

  /* ---------- Renderer / morph controller ---------- */

  const createParticleTextRenderer = (canvas, options = {}) => {
    if (!canvas || typeof canvas.getContext !== "function") return null;
    let ctx = null;
    try {
      ctx = canvas.getContext("2d");
    } catch (error) {
      ctx = null;
    }
    if (!ctx) return null;

    const state = {
      canvas,
      ctx,
      fonts: normalizeFonts(options.fonts || [options.fromFont, options.toFont]),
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
      autoMorph: options.autoMorph !== false,
      dpr: Math.min(window.devicePixelRatio || 1, MAX_DPR),
      dotSize: 2,
      layouts: [null, null],
      holdPlans: [null, null],
      assemblePlans: [null, null],
      morphPlans: {},
      currentFont: options.fontIndex === 1 ? 1 : 0,
      phase: "assemble",
      phaseElapsed: 0,
      phaseDuration: ASSEMBLE_DURATION,
      morphFrom: 0,
      morphTo: 0,
      morphEasing: easeInOutCubic,
      morphGlitch: true,
      time: 0,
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
      const grid = state.fonts[0] && state.fonts[0].grid;
      const perEm = grid ? grid.perEm : 22;
      const pitch = state.fontSize / perEm;
      const dotCss = Math.max(0.85, pitch * DOT_RATIO);
      state.dotSize = Math.max(1, Math.round(dotCss * dpr));
    };

    const rebuild = () => {
      if (state.destroyed) return;
      const fontA = state.fonts[0];
      const fontB = state.fonts[1] || fontA;
      if (!fontA) return;
      syncCanvas();

      const layoutOptions = {
        fontSize: state.fontSize,
        letterSpacing: state.letterSpacing,
        lineHeight: state.lineHeight,
        maxWidth: state.maxWidth,
        boxWidth: state.boxWidth,
        boxHeight: state.boxHeight,
        align: state.align,
        transform: state.transform,
      };
      const layoutA = PF.layoutParticleText(fontA, state.runs, layoutOptions);
      let layoutB = layoutA;
      if (fontB !== fontA) {
        const breaks = layoutA.lines
          .slice(1)
          .map((line) => line.startIndex)
          .filter((index) => index >= 0);
        layoutB = PF.layoutParticleText(fontB, state.runs, {
          ...layoutOptions,
          lineBreaks: breaks,
        });
      }

      state.layouts = [layoutA, layoutB];
      state.holdPlans = [createStaticPlan(layoutA), createStaticPlan(layoutB)];
      state.assemblePlans = [
        createAssemblePlan(layoutA, state.fontSize),
        createAssemblePlan(layoutB, state.fontSize),
      ];
      state.morphPlans = {
        "0-1":
          fontB === fontA
            ? state.holdPlans[0]
            : PF.buildMorphPlan(layoutA, layoutB),
        "1-0":
          fontB === fontA
            ? state.holdPlans[0]
            : PF.buildMorphPlan(layoutB, layoutA),
      };

      state.currentFont = state.currentFont === 1 ? 1 : 0;
      state.phase = "assemble";
      state.phaseElapsed = 0;
      state.phaseDuration = ASSEMBLE_DURATION;
      scheduleFrame();
    };

    const setVisible = (visible) => {
      if (state.destroyed) return;
      state.visible = Boolean(visible);
      if (state.visible) scheduleFrame();
    };

    const morphTo = (fontIndex, opts = {}) => {
      if (state.destroyed) return;
      const target = fontIndex === 1 ? 1 : 0;
      if (target === state.currentFont) return;
      state.phase = "morph";
      state.phaseElapsed = 0;
      state.phaseDuration =
        Number(opts.duration) > 0 ? Number(opts.duration) : MORPH_DURATION;
      state.morphFrom = state.currentFont;
      state.morphTo = target;
      state.morphEasing =
        typeof opts.easing === "function" ? opts.easing : easeInOutCubic;
      state.morphGlitch = opts.glitch !== false;
      scheduleFrame();
    };

    const setFont = (fontIndex, opts = {}) => {
      if (state.destroyed) return;
      const target = fontIndex === 1 ? 1 : 0;
      if (opts.immediate) {
        state.currentFont = target;
        state.phase = "hold";
        state.phaseElapsed = 0;
        state.phaseDuration = HOLD_DURATION;
        scheduleFrame();
      } else {
        morphTo(target, opts);
      }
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
      for (const key of numericKeys) {
        if (key in nextOptions && nextOptions[key] !== undefined) {
          state[key] = nextOptions[key];
        }
      }
      if (nextOptions.align) state.align = nextOptions.align;
      if (nextOptions.transform !== undefined) {
        state.transform = nextOptions.transform;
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

    const tick = (dt) => {
      if (state.destroyed) return;
      state.time += dt;

      if (state.phase === "assemble") {
        const assemblePlan = state.assemblePlans[state.currentFont];
        if (!assemblePlan) return;
        state.phaseElapsed += dt;
        const progress = Math.min(1, state.phaseElapsed / state.phaseDuration);
        drawPlan(state, assemblePlan, progress, easeOutCubic, 0, false);
        if (progress >= 1) {
          state.phase = "hold";
          state.phaseElapsed = 0;
          state.phaseDuration = HOLD_DURATION;
        }
        return;
      }

      if (state.phase === "hold") {
        const holdPlan = state.holdPlans[state.currentFont];
        if (!holdPlan) return;
        state.phaseElapsed += dt;
        drawPlan(state, holdPlan, 1, easeOutCubic, 0, false);
        if (state.autoMorph && state.phaseElapsed >= state.phaseDuration) {
          state.phase = "morph";
          state.phaseElapsed = 0;
          state.phaseDuration = MORPH_DURATION;
          state.morphFrom = state.currentFont;
          state.morphTo = 1 - state.currentFont;
          state.morphEasing = easeInOutCubic;
          state.morphGlitch = true;
        }
        return;
      }

      const key = `${state.morphFrom}-${state.morphTo}`;
      const plan = state.morphPlans[key] || state.holdPlans[state.morphTo];
      if (!plan) return;
      state.phaseElapsed += dt;
      const progress = Math.min(1, state.phaseElapsed / state.phaseDuration);
      drawPlan(
        state,
        plan,
        progress,
        state.morphEasing,
        state.fontSize * MORPH_SCATTER,
        state.morphGlitch
      );
      if (progress >= 1) {
        state.currentFont = state.morphTo;
        state.phase = "hold";
        state.phaseElapsed = 0;
        state.phaseDuration = HOLD_DURATION;
      }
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
      state.layouts = [null, null];
      state.holdPlans = [null, null];
      state.assemblePlans = [null, null];
      state.morphPlans = {};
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
      morphTo,
      update,
      resize,
      destroy,
      state,
    };

    rebuild();
    renderers.add(controller);
    scheduleFrame();

    if (typeof IntersectionObserver === "function" && canvas.isConnected) {
      intersectionObserver = new IntersectionObserver((entries) => {
        for (const entry of entries) {
          controller.setVisible(entry.isIntersecting);
        }
      }, { threshold: 0 });
      intersectionObserver.observe(canvas);
    }

    return controller;
  };

  /* ---------- Page title integration ---------- */

  const collectTitleRuns = (h1) => {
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
    walk(h1, false);
    return runs;
  };

  const readTitleStyle = (h1) => {
    const computed = window.getComputedStyle(h1);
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

  const measureTitleBox = (h1, style, fonts, runs) => {
    const rect = h1.getBoundingClientRect();
    const width = Math.max(1, rect.width);
    const height = Math.max(1, rect.height);
    const padX = Math.max(24, style.fontSize * 0.5);
    const padY = Math.max(22, style.fontSize * 0.45);
    let boxWidth = Math.round(width + padX * 2);
    let boxHeight = Math.round(height + padY * 2);
    const layoutOptions = {
      fontSize: style.fontSize,
      letterSpacing: style.letterSpacing,
      lineHeight: style.lineHeight,
      maxWidth: width,
      boxWidth,
      boxHeight,
      align: style.align,
      transform: style.transform,
    };
    const probeA = PF.layoutParticleText(fonts[0], runs, layoutOptions);
    let probeB = probeA;
    if (fonts[1] && fonts[1] !== fonts[0]) {
      const breaks = probeA.lines
        .slice(1)
        .map((line) => line.startIndex)
        .filter((index) => index >= 0);
      probeB = PF.layoutParticleText(fonts[1], runs, {
        ...layoutOptions,
        lineBreaks: breaks,
      });
    }
    const needed = Math.max(probeA.height, probeB.height);
    if (needed > height + 0.5) {
      boxHeight = Math.round(needed + padY * 2);
    }
    return { width, height, padX, padY, boxWidth, boxHeight };
  };

  const releaseToken = (token) => {
    if (activeTitles.get(token.h1) === token) activeTitles.delete(token.h1);
  };

  const cancelTitle = (token) => {
    if (!token || token.cancelled) return;
    token.cancelled = true;
    if (typeof token.cleanup === "function") token.cleanup();
    releaseToken(token);
  };

  const enhanceTitle = async (h1) => {
    if (!h1 || activeTitles.has(h1) || reducedMotion) return;
    const token = { h1, cancelled: false, cleanup: null };
    activeTitles.set(h1, token);

    const fontOptions = {
      ...GRID_OPTIONS,
      sample: h1.textContent || "",
    };

    let displayFont = null;
    let digitalFont = null;
    try {
      [displayFont, digitalFont] = await Promise.all([
        PF.extractParticleFont(DISPLAY_FONT, fontOptions),
        PF.extractParticleFont(DIGITAL_FONT, fontOptions),
      ]);
    } catch (error) {
      displayFont = null;
      digitalFont = null;
    }

    if (token.cancelled || !h1.isConnected) {
      releaseToken(token);
      return;
    }
    if (!displayFont || !digitalFont) {
      releaseToken(token);
      return;
    }

    const fonts = [displayFont, digitalFont];

    try {
      let style = readTitleStyle(h1);
      let runs = collectTitleRuns(h1);
      let box = measureTitleBox(h1, style, fonts, runs);

      const canvas = document.createElement("canvas");
      canvas.className = "particle-title-canvas";
      canvas.setAttribute("aria-hidden", "true");
      h1.appendChild(canvas);

      const renderer = createParticleTextRenderer(canvas, {
        fonts,
        runs,
        fontSize: style.fontSize,
        letterSpacing: style.letterSpacing,
        lineHeight: style.lineHeight,
        align: style.align,
        transform: style.transform,
        maxWidth: box.width,
        boxWidth: box.boxWidth,
        boxHeight: box.boxHeight,
        autoMorph: true,
      });

      if (!renderer) {
        canvas.remove();
        releaseToken(token);
        return;
      }

      h1.classList.add("has-particle-title");

      let resizeObserver = null;
      const sizeKey = () => {
        const rect = h1.getBoundingClientRect();
        const currentStyle = readTitleStyle(h1);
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

      const relayout = () => {
        if (token.cancelled || !h1.isConnected) return;
        const key = sizeKey();
        if (key === lastKey) return;
        lastKey = key;
        style = readTitleStyle(h1);
        runs = collectTitleRuns(h1);
        box = measureTitleBox(h1, style, fonts, runs);
        renderer.update({
          runs,
          fontSize: style.fontSize,
          letterSpacing: style.letterSpacing,
          lineHeight: style.lineHeight,
          align: style.align,
          transform: style.transform,
          maxWidth: box.width,
          boxWidth: box.boxWidth,
          boxHeight: box.boxHeight,
        });
      };

      if (typeof ResizeObserver === "function") {
        resizeObserver = new ResizeObserver(relayout);
        resizeObserver.observe(h1);
      }
      window.addEventListener("resize", relayout, { passive: true });

      token.cleanup = () => {
        if (resizeObserver) {
          resizeObserver.disconnect();
          resizeObserver = null;
        }
        window.removeEventListener("resize", relayout);
        renderer.destroy();
        if (canvas.parentNode) canvas.remove();
        h1.classList.remove("has-particle-title");
      };
    } catch (error) {
      if (typeof token.cleanup === "function") token.cleanup();
      releaseToken(token);
    }
  };

  const destroyAllTitles = () => {
    Array.from(activeTitles.values()).forEach(cancelTitle);
  };

  const initPageTitles = () => {
    activeTitles.forEach((token, h1) => {
      if (!h1.isConnected) cancelTitle(token);
    });
    if (reducedMotion) return;
    document.querySelectorAll(SELECTOR).forEach((h1) => {
      if (!activeTitles.has(h1)) enhanceTitle(h1);
    });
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
    fonts: { display: DISPLAY_FONT, digital: DIGITAL_FONT },
  };
})();
