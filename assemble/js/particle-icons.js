/* POCKETS // ASSEMBLE — fragment icons drawn as living particle dots.
   Each icon is a thin-line vector glyph rasterized to a coverage grid and
   redrawn as small glowing dots that shimmer gently, matching the site's
   particle-text and particle-image language. */
(function () {
  "use strict";

  const CANVAS_SIZE = 120;
  const GRID = 20;
  const CELL = CANVAS_SIZE / GRID;
  const MIN_DOT = 1.6;
  const MAX_DOT = 4.2;
  const COVERAGE_THRESHOLD = 0.1;

  const ICON_PATHS = {
    external: [
      "M12 8.5a3.5 3.5 0 1 0 0 7a3.5 3.5 0 1 0 0 -7",
      "M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2",
    ],
    intero: [
      "M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8Z",
    ],
    sensory: [
      "M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z",
      "M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0 -6",
    ],
    attention: [
      "M12 4a8 8 0 1 0 0 16a8 8 0 1 0 0 -16",
      "M12 9.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0 -5",
      "M12 2v4M12 18v4M2 12h4M18 12h4",
    ],
    ipseity: [
      "M12 3l7 9-7 9-7-9z",
      "M12 9.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0 -5",
    ],
    memory: ["M4 8h12v12H4z", "M8 4h12v12H8z"],
    meta: [
      "M8 4H4v16h4",
      "M16 4h4v16h-4",
      "M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0 -6",
    ],
    motivation: ["M13 2L5 13h5l-1 9 8-11h-5l1-9z"],
  };

  const reducedQuery =
    typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)")
      : null;
  let reducedMotion = Boolean(reducedQuery && reducedQuery.matches);

  const templates = new Map();
  let rafId = 0;
  let lastPaint = 0;

  const createTemplate = (iconId) => {
    const paths = ICON_PATHS[iconId] || ICON_PATHS.external;
    const source = document.createElement("canvas");
    source.width = CANVAS_SIZE;
    source.height = CANVAS_SIZE;
    const ctx = source.getContext("2d");
    if (!ctx) return [];

    const scale = CANVAS_SIZE / 24;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 1.65;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    paths.forEach((path) => {
      ctx.stroke(new Path2D(path));
    });

    const data = ctx.getImageData(0, 0, CANVAS_SIZE, CANVAS_SIZE).data;
    const particles = [];
    for (let row = 0; row < GRID; row++) {
      for (let col = 0; col < GRID; col++) {
        const startX = Math.floor(col * CELL);
        const startY = Math.floor(row * CELL);
        const endX = Math.min(CANVAS_SIZE, Math.floor((col + 1) * CELL));
        const endY = Math.min(CANVAS_SIZE, Math.floor((row + 1) * CELL));
        let sum = 0;
        let count = 0;
        for (let y = startY; y < endY; y++) {
          for (let x = startX; x < endX; x++) {
            sum += data[(y * CANVAS_SIZE + x) * 4 + 3];
            count += 1;
          }
        }
        const coverage = count ? sum / (count * 255) : 0;
        if (coverage < COVERAGE_THRESHOLD) continue;
        const strength = Math.min(
          1,
          (coverage - COVERAGE_THRESHOLD) / (1 - COVERAGE_THRESHOLD) + 0.15
        );
        particles.push({
          x: (col + 0.5) * CELL,
          y: (row + 0.5) * CELL,
          size: MIN_DOT + (MAX_DOT - MIN_DOT) * Math.min(1, coverage * 1.3),
          alpha: 0.42 + 0.55 * strength,
          phase: ((row * 31 + col * 17) % 19) * 0.37,
          accent: coverage > 0.62,
          wobble: 0.32 + 0.34 * ((row + col) % 3),
        });
      }
    }
    return particles;
  };

  const getTemplate = (iconId) => {
    if (!templates.has(iconId)) {
      templates.set(iconId, createTemplate(iconId));
    }
    return templates.get(iconId);
  };

  const paintCanvas = (canvas, time) => {
    const ctx = canvas.getContext("2d");
    const iconId = canvas.dataset.icon;
    if (!ctx || !iconId) return;
    const particles = getTemplate(iconId);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const scale = canvas.width / CANVAS_SIZE;

    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      const shimmer = reducedMotion
        ? 1
        : 0.78 + 0.22 * Math.sin(time * 1.9 + p.phase);
      const wobbleX = reducedMotion
        ? 0
        : Math.sin(time * 1.2 + p.phase * 1.7) * p.wobble;
      const wobbleY = reducedMotion
        ? 0
        : Math.cos(time * 1.0 + p.phase) * p.wobble;
      const x = (p.x + wobbleX) * scale;
      const y = (p.y + wobbleY) * scale;
      const size = p.size * (0.86 + 0.14 * shimmer) * scale;
      const alpha = Math.max(0, Math.min(1, p.alpha * shimmer));
      ctx.fillStyle = p.accent
        ? `rgba(255, 226, 208, ${alpha})`
        : `rgba(255, 132, 114, ${alpha})`;
      ctx.fillRect(x - size / 2, y - size / 2, size, size);
    }
  };

  const paintAll = (time) => {
    const canvases = document.querySelectorAll("canvas.fragment-icon[data-icon]");
    for (let i = 0; i < canvases.length; i++) {
      paintCanvas(canvases[i], time);
    }
  };

  const refresh = () => {
    paintAll(reducedMotion ? 0 : performance.now() / 1000);
  };

  const frame = (now) => {
    rafId = window.requestAnimationFrame(frame);
    if (document.visibilityState === "hidden") return;
    if (now - lastPaint < 45) return;
    lastPaint = now;
    paintAll(reducedMotion ? 0 : now / 1000);
  };

  const createCanvas = (iconId) => {
    const canvas = document.createElement("canvas");
    canvas.className = "fragment-icon";
    canvas.width = CANVAS_SIZE;
    canvas.height = CANVAS_SIZE;
    canvas.dataset.icon = iconId;
    canvas.setAttribute("aria-hidden", "true");
    return canvas;
  };

  if (reducedQuery) {
    const handleMotionChange = (event) => {
      reducedMotion = event.matches;
      refresh();
    };
    if (reducedQuery.addEventListener) {
      reducedQuery.addEventListener("change", handleMotionChange);
    } else if (reducedQuery.addListener) {
      reducedQuery.addListener(handleMotionChange);
    }
  }

  window.FragmentIcons = { createCanvas, refresh };
  rafId = window.requestAnimationFrame(frame);
})();
