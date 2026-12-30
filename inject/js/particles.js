/* POCKETS // INJECT — ambient particle field + transfer bursts.
   Mirrors the main site's particle look (small square dots, coral glow) and
   exposes window.InjectFx for celebratory / error bursts around the link. */
(function () {
  "use strict";

  const canvas = document.getElementById("fx");
  const ctx = canvas && typeof canvas.getContext === "function" ? canvas.getContext("2d") : null;
  if (!canvas || !ctx) {
    window.InjectFx = { burst() {}, celebrate() {} };
    return;
  }

  const CORAL = "255, 132, 114";
  const MINT = "139, 227, 194";
  const PALE = "240, 236, 232";
  const RED = "255, 107, 98";
  // Slow ambient drift reads fine at 30fps and cuts full-screen canvas work.
  const FRAME_INTERVAL = 1000 / 30;

  const reduceQuery =
    typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)")
      : null;
  let reduced = Boolean(reduceQuery && reduceQuery.matches);

  let width = 0;
  let height = 0;
  let dpr = 1;
  let ambient = [];
  let bursts = [];
  let rafId = 0;
  let lastTime = 0;
  let lastDraw = 0;
  let resizeQueued = false;

  const rand = (min, max) => min + Math.random() * (max - min);

  const makeAmbient = (initial) => {
    const roll = Math.random();
    const tint = roll < 0.72 ? CORAL : roll < 0.86 ? MINT : PALE;
    return {
      x: Math.random() * width,
      y: initial ? Math.random() * height : height + rand(4, 40),
      speed: rand(6, 30),
      size: Math.random() < 0.7 ? 1.5 : 2.5,
      alpha: rand(0.05, 0.3),
      phase: rand(0, Math.PI * 2),
      sway: rand(2, 9),
      color: "rgb(" + tint + ")",
    };
  };

  const seedAmbient = () => {
    const count = Math.max(44, Math.min(120, Math.round((width * height) / 16000)));
    ambient = new Array(count);
    for (let i = 0; i < count; i++) ambient[i] = makeAmbient(true);
  };

  const resize = () => {
    const rect = canvas.getBoundingClientRect();
    width = Math.max(1, Math.round(rect.width));
    height = Math.max(1, Math.round(rect.height));
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    seedAmbient();
    if (reduced) render(0, 0);
  };

  const drawAmbient = (time, dtSec) => {
    for (let i = 0; i < ambient.length; i++) {
      const p = ambient[i];
      if (dtSec > 0) {
        p.y -= p.speed * dtSec;
        if (p.y < -10) ambient[i] = makeAmbient(false);
      }
      const px = p.x + Math.sin(time * 0.00035 + p.phase) * p.sway;
      const flicker = dtSec > 0 ? 0.72 + 0.28 * Math.sin(time * 0.0012 + p.phase * 2.1) : 1;
      const alpha = p.alpha * flicker;
      if (alpha <= 0.01) continue;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.fillRect(Math.round(px), Math.round(p.y), p.size, p.size);
    }
    ctx.globalAlpha = 1;
  };

  const drawBursts = (dtSec) => {
    for (let i = bursts.length - 1; i >= 0; i--) {
      const p = bursts[i];
      p.life += dtSec;
      if (p.life >= p.maxLife) {
        bursts.splice(i, 1);
        continue;
      }
      const drag = Math.exp(-2.4 * dtSec);
      p.vx *= drag;
      p.vy *= drag;
      p.x += p.vx * dtSec;
      p.y += p.vy * dtSec;
      const fade = 1 - p.life / p.maxLife;
      ctx.globalAlpha = Math.max(0, p.alpha * fade);
      ctx.fillStyle = p.color;
      ctx.fillRect(Math.round(p.x - p.size / 2), Math.round(p.y - p.size / 2), p.size, p.size);
    }
    ctx.globalAlpha = 1;
  };

  const render = (time, dtSec) => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = "source-over";
    ctx.clearRect(0, 0, width, height);
    drawAmbient(time, dtSec);
    if (!reduced) drawBursts(dtSec);
    ctx.globalAlpha = 1;
  };

  const frame = (now) => {
    rafId = 0;
    if (document.visibilityState === "hidden" || reduced) return;
    if (lastDraw && now - lastDraw < FRAME_INTERVAL) {
      rafId = window.requestAnimationFrame(frame);
      return;
    }
    const dtSec = lastTime ? Math.min(0.05, (now - lastTime) / 1000) : 0;
    lastTime = now;
    lastDraw = now;
    render(now, dtSec);
    rafId = window.requestAnimationFrame(frame);
  };

  const ensureLoop = () => {
    if (reduced || rafId) return;
    if (document.visibilityState === "hidden") return;
    lastTime = 0;
    lastDraw = 0;
    rafId = window.requestAnimationFrame(frame);
  };

  const spawnBurst = (x, y, direction, tone) => {
    if (reduced) return;
    const ok = tone !== "error";
    const palette = ok ? [CORAL, MINT, "255, 224, 197"] : [RED, CORAL, "255, 255, 255"];
    const count = ok ? 34 : 22;
    for (let i = 0; i < count; i++) {
      const angleSpread = (Math.random() - 0.5) * 170;
      const vy = angleSpread + (Math.random() - 0.5) * 40;
      let vx;
      if (direction === 0) {
        vx = (Math.random() - 0.5) * 420;
      } else {
        vx = direction * rand(120, 620) + (Math.random() - 0.5) * 100;
      }
      bursts.push({
        x,
        y: y + (Math.random() - 0.5) * 18,
        vx,
        vy,
        life: 0,
        maxLife: rand(0.45, 1.05),
        size: Math.random() < 0.75 ? 2 : 3,
        alpha: rand(0.45, 0.95),
        color: "rgb(" + palette[Math.floor(Math.random() * palette.length)] + ")",
      });
    }
    ensureLoop();
  };

  const celebrate = () => {
    if (reduced) return;
    const y = height * 0.3;
    spawnBurst(width * 0.25, y, 0, "ok");
    spawnBurst(width * 0.5, y + rand(-10, 10), 0, "ok");
    spawnBurst(width * 0.75, y, 0, "ok");
  };

  const queueResize = () => {
    if (resizeQueued) return;
    resizeQueued = true;
    window.requestAnimationFrame(() => {
      resizeQueued = false;
      resize();
    });
  };

  window.addEventListener("resize", queueResize, { passive: true });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    } else {
      ensureLoop();
    }
  });

  if (reduceQuery) {
    const handleMotion = (event) => {
      reduced = event.matches;
      if (reduced) {
        if (rafId) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
        bursts = [];
        render(0, 0);
      } else {
        ensureLoop();
      }
    };
    if (reduceQuery.addEventListener) reduceQuery.addEventListener("change", handleMotion);
    else if (reduceQuery.addListener) reduceQuery.addListener(handleMotion);
  }

  window.InjectFx = { burst: spawnBurst, celebrate };

  resize();
  if (reduced) render(0, 0);
  else ensureLoop();
})();
