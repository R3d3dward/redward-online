/* POCKETS // SYNTH — High-Entropy Protein Synthesis.
   Lightweight Canvas 2D projected wireframe: rotate (X, Y, Z) in 5° steps
   until the candidate fold matches the resident silhouette. No 3D library
   and no animation loop; the stage redraws only on input or resize. */
(function () {
  "use strict";

  const STORAGE_KEY = "redward-protein-v1";
  const COMPLETE_KEY = "redward-protein-complete";
  const STEP = 5;
  const CAMERA = 5.2;
  const MAX_DPR = 2;
  const TWO_PI = Math.PI * 2;

  const COLOR = {
    ink: "241, 241, 243",
    coral: "255, 129, 122",
    mint: "139, 227, 194",
    amber: "255, 208, 138",
    ghost: "148, 160, 186",
  };

  const LINE_STYLES = {
    helix: { tint: COLOR.coral, width: 2.1, alpha: 0.92 },
    ribbon: { tint: COLOR.amber, width: 2.7, alpha: 0.9 },
    loop: { tint: COLOR.ink, width: 1.35, alpha: 0.76 },
    link: { tint: COLOR.ink, width: 1.15, alpha: 0.7 },
    rod: { tint: COLOR.mint, width: 1.2, alpha: 0.82 },
    lobe: { tint: COLOR.amber, width: 1.8, alpha: 0.9 },
  };

  const DOT_STYLES = {
    nodeStrong: { tint: COLOR.ink, size: 4.3, alpha: 1 },
    node: { tint: COLOR.coral, size: 3.0, alpha: 0.95 },
    side: { tint: COLOR.mint, size: 2.6, alpha: 0.9 },
    ribbonNode: { tint: COLOR.amber, size: 3.0, alpha: 0.95 },
    lobe: { tint: COLOR.amber, size: 3.7, alpha: 1 },
  };

  const rgba = (tint, alpha) => "rgba(" + tint + ", " + alpha + ")";

  /* ---------- Deterministic model ---------- */

  const pseudo = (n) => {
    const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
    return x - Math.floor(x);
  };

  const buildModel = () => {
    const points = [];
    const segments = [];
    const dots = [];

    const addPoint = (x, y, z) => {
      points.push({ x, y, z });
      return points.length - 1;
    };

    const addSegment = (a, b, kind) => {
      if (a === undefined || b === undefined || a === b) return;
      segments.push({ a, b, kind });
    };

    const addDot = (index, kind) => {
      dots.push({ index, kind });
    };

    const addHelix = (config) => {
      const indices = [];
      const cosZ = Math.cos(config.tiltZ || 0);
      const sinZ = Math.sin(config.tiltZ || 0);
      const cosX = Math.cos(config.tiltX || 0);
      const sinX = Math.sin(config.tiltX || 0);
      for (let i = 0; i < config.count; i++) {
        const t = i / (config.count - 1);
        const angle = config.phase + t * TWO_PI * config.turns;
        const lx = Math.cos(angle) * config.rx;
        const lz = Math.sin(angle) * config.rz;
        const ly = (t - 0.5) * config.height;
        const x1 = lx * cosZ - ly * sinZ;
        const y1 = lx * sinZ + ly * cosZ;
        const y2 = y1 * cosX - lz * sinX;
        const z2 = y1 * sinX + lz * cosX;
        const idx = addPoint(config.cx + x1, config.cy + y2, config.cz + z2);
        indices.push(idx);
        if (i > 0) addSegment(indices[i - 1], idx, "helix");
        if (i % 6 === 0 || i === config.count - 1) {
          addDot(idx, i % 12 === 0 ? "nodeStrong" : "node");
        }
      }
      return indices;
    };

    const helixConfigA = {
      count: 64,
      cx: 0,
      cy: -0.16,
      cz: 0,
      rx: 0.33,
      rz: 0.31,
      height: 1.52,
      turns: 1.6,
      phase: 0.3,
      tiltX: -0.1,
      tiltZ: 0.12,
    };

    const helixConfigB = {
      count: 44,
      cx: 0.64,
      cy: 0.18,
      cz: -0.1,
      rx: 0.23,
      rz: 0.23,
      height: 0.96,
      turns: 1.25,
      phase: 2.4,
      tiltX: 0.16,
      tiltZ: -0.3,
    };

    const helixA = addHelix(helixConfigA);
    const helixB = addHelix(helixConfigB);

    const helixATop = helixA[helixA.length - 1];
    const helixATopPoint = points[helixATop];
    const helixBTop = helixB[helixB.length - 1];
    const helixBTopPoint = points[helixBTop];
    const helixBBottom = helixB[0];
    const helixBBottomPoint = points[helixBBottom];

    // Loop over the top connecting the two helices.
    const topY = Math.max(helixATopPoint.y, helixBTopPoint.y);
    const loop1 = addPoint(
      (helixATopPoint.x + helixBTopPoint.x) / 2 - 0.02,
      topY + 0.22,
      (helixATopPoint.z + helixBTopPoint.z) / 2 + 0.16
    );
    const loop2 = addPoint(
      helixBTopPoint.x - 0.02,
      topY + 0.18,
      helixBTopPoint.z - 0.14
    );
    addSegment(helixATop, loop1, "loop");
    addSegment(loop1, loop2, "loop");
    addSegment(loop2, helixBTop, "loop");
    addDot(loop1, "node");
    addDot(loop2, "node");

    // Beta-strand ribbon sweeping across the bottom toward the left lobe.
    const strandCoords = [
      {
        x: helixBBottomPoint.x + 0.06,
        y: helixBBottomPoint.y - 0.18,
        z: helixBBottomPoint.z + 0.24,
      },
      { x: 0.44, y: -0.78, z: 0.5 },
      { x: 0.14, y: -0.9, z: 0.4 },
      { x: -0.2, y: -0.8, z: 0.22 },
      { x: -0.48, y: -0.58, z: 0.18 },
      { x: -0.66, y: -0.32, z: 0.26 },
    ];
    const strandIndices = [];
    let previousStrand = helixBBottom;
    for (let i = 0; i < strandCoords.length; i++) {
      const coord = strandCoords[i];
      const idx = addPoint(coord.x, coord.y, coord.z);
      strandIndices.push(idx);
      addSegment(previousStrand, idx, "ribbon");
      previousStrand = idx;
      if (i % 2 === 1) addDot(idx, "ribbonNode");
    }

    // Small asymmetric lobe cluster at the end of the strand.
    const lobeCenter = { x: -0.8, y: 0.02, z: 0.34 };
    const lobeCount = 8;
    const lobeIndices = [];
    for (let i = 0; i < lobeCount; i++) {
      const angle = (i / lobeCount) * TWO_PI;
      const idx = addPoint(
        lobeCenter.x + Math.cos(angle) * 0.17,
        lobeCenter.y + Math.sin(angle) * 0.19,
        lobeCenter.z + Math.sin(angle * 2 + 0.6) * 0.07
      );
      lobeIndices.push(idx);
      addDot(idx, "lobe");
      if (i > 0) addSegment(lobeIndices[i - 1], idx, "lobe");
    }
    addSegment(lobeIndices[lobeCount - 1], lobeIndices[0], "lobe");

    const strandEnd = strandIndices[strandIndices.length - 1];
    const strandEndPoint = points[strandEnd];
    let nearestLobe = lobeIndices[0];
    let nearestDistance = Infinity;
    for (let i = 0; i < lobeIndices.length; i++) {
      const lobePoint = points[lobeIndices[i]];
      const dx = lobePoint.x - strandEndPoint.x;
      const dy = lobePoint.y - strandEndPoint.y;
      const dz = lobePoint.z - strandEndPoint.z;
      const distance = dx * dx + dy * dy + dz * dz;
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearestLobe = lobeIndices[i];
      }
    }
    addSegment(strandEnd, nearestLobe, "link");

    // Side chains radiate outward from both helices.
    const addSideChains = (indices, config, seed) => {
      for (let i = 2; i < indices.length - 2; i += 3) {
        const idx = indices[i];
        const p = points[idx];
        const theta = i * 2.399963229728653 + config.phase * 0.7;
        const u = pseudo(i + seed) * 2 - 1;
        const phi = Math.acos(Math.max(-1, Math.min(1, u)));
        const length = 0.22 + pseudo(i + seed + 17) * 0.32;
        let dx = Math.sin(phi) * Math.cos(theta);
        let dy = Math.cos(phi) * 0.6;
        let dz = Math.sin(phi) * Math.sin(theta);
        const ox = p.x - config.cx;
        const oy = p.y - config.cy;
        const oz = p.z - config.cz;
        const on = Math.hypot(ox, oy, oz) || 1;
        dx = dx * 0.7 + (ox / on) * 0.65;
        dy = dy * 0.5 + (oy / on) * 0.25;
        dz = dz * 0.7 + (oz / on) * 0.65;
        const dn = Math.hypot(dx, dy, dz) || 1;
        const end = addPoint(
          p.x + (dx / dn) * length,
          p.y + (dy / dn) * length,
          p.z + (dz / dn) * length
        );
        addSegment(idx, end, "rod");
        addDot(end, "side");
      }
    };
    addSideChains(helixA, helixConfigA, 3.1);
    addSideChains(helixB, helixConfigB, 9.7);

    let radius = 0;
    for (let i = 0; i < points.length; i++) {
      radius = Math.max(radius, Math.hypot(points[i].x, points[i].y, points[i].z));
    }

    return { points, segments, dots, radius };
  };

  const model = buildModel();

  /* ---------- Projection ---------- */

  const rotatePoints = (angles) => {
    const rx = (angles.x * Math.PI) / 180;
    const ry = (angles.y * Math.PI) / 180;
    const rz = (angles.z * Math.PI) / 180;
    const cosX = Math.cos(rx);
    const sinX = Math.sin(rx);
    const cosY = Math.cos(ry);
    const sinY = Math.sin(ry);
    const cosZ = Math.cos(rz);
    const sinZ = Math.sin(rz);
    const rotated = new Array(model.points.length);
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < model.points.length; i++) {
      const p = model.points[i];
      const y1 = p.y * cosX - p.z * sinX;
      const z1 = p.y * sinX + p.z * cosX;
      const x2 = p.x * cosY + z1 * sinY;
      const z2 = -p.x * sinY + z1 * cosY;
      const x3 = x2 * cosZ - y1 * sinZ;
      const y3 = x2 * sinZ + y1 * cosZ;
      const point = { x: x3, y: y3, z: z2 };
      rotated[i] = point;
      if (point.z < minZ) minZ = point.z;
      if (point.z > maxZ) maxZ = point.z;
    }
    return { points: rotated, minZ, maxZ };
  };

  const projectPoints = (rotated, scale, centerX, centerY) => {
    const projected = new Array(rotated.points.length);
    for (let i = 0; i < rotated.points.length; i++) {
      const p = rotated.points[i];
      const perspective = CAMERA / Math.max(0.8, CAMERA - p.z);
      projected[i] = {
        x: centerX + p.x * perspective * scale,
        y: centerY - p.y * perspective * scale,
      };
    }
    return projected;
  };

  /* ---------- DOM refs ---------- */

  const refs = {
    canvas: document.querySelector("[data-canvas]"),
    stage: document.querySelector("[data-stage]"),
    stagePanel: document.querySelector("[data-stage-panel]"),
    hudX: document.querySelector("[data-hud-x]"),
    hudY: document.querySelector("[data-hud-y]"),
    hudZ: document.querySelector("[data-hud-z]"),
    hudStatus: document.querySelector("[data-hud-status]"),
    moves: document.querySelector("[data-moves]"),
    status: document.querySelector("[data-status]"),
    chamberMeta: document.querySelector("[data-chamber-meta]"),
    winEl: document.querySelector("[data-win]"),
    winTitle: document.querySelector("[data-win-title]"),
    winStats: document.querySelector("[data-win-stats]"),
    resetBtns: document.querySelectorAll("[data-reset]"),
    axisBtns: document.querySelectorAll("[data-axis]"),
  };

  const ctx =
    refs.canvas && typeof refs.canvas.getContext === "function"
      ? refs.canvas.getContext("2d")
      : null;

  if (!ctx || !refs.stage) return;

  const silhouetteCanvas = document.createElement("canvas");
  const silhouetteCtx = silhouetteCanvas.getContext("2d");

  let width = 0;
  let height = 0;
  let dpr = 1;
  let baseScale = 1;
  let silhouetteDirty = true;
  let resizeFrame = 0;

  /* ---------- State ---------- */

  const normalizeAngle = (value) => {
    const safe = Number.isFinite(value) ? value : 0;
    let angle = ((((safe + 180) % 360) + 360) % 360) - 180;
    if (Object.is(angle, -0)) angle = 0;
    return angle;
  };

  const snapAngle = (value) => normalizeAngle(Math.round(Number(value) / STEP) * STEP);

  const sanitizeAngles = (value) => {
    if (!value || typeof value !== "object") return null;
    const x = Number(value.x);
    const y = Number(value.y);
    const z = Number(value.z);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return null;
    return { x: snapAngle(x), y: snapAngle(y), z: snapAngle(z) };
  };

  const randomAngle = (min, max) => {
    const steps = Math.round((max - min) / STEP);
    return min + Math.floor(Math.random() * (steps + 1)) * STEP;
  };

  const createTarget = () => {
    let target;
    let guard = 0;
    do {
      target = {
        x: randomAngle(-80, 80),
        y: randomAngle(-70, 70),
        z: randomAngle(-85, 85),
      };
      guard += 1;
    } while (
      guard < 100 &&
      (Math.abs(target.x) + Math.abs(target.y) + Math.abs(target.z) < 30 ||
        (target.x === 0 && target.z === 0))
    );
    return target;
  };

  const createState = () => ({
    target: createTarget(),
    angles: { x: 0, y: 0, z: 0 },
    moves: 0,
    status: "playing",
  });

  const loadState = () => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (!data || typeof data !== "object") return null;
      const target = sanitizeAngles(data.target);
      const angles = sanitizeAngles(data.angles);
      if (!target || !angles) return null;
      const status = data.status === "won" ? "won" : "playing";
      const moves = Number.isFinite(Number(data.moves))
        ? Math.max(0, Math.floor(Number(data.moves)))
        : 0;
      if (status === "won") {
        return { target, angles: { ...target }, moves, status };
      }
      return { target, angles, moves, status };
    } catch (error) {
      return null;
    }
  };

  const saveState = () => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (error) {}
  };

  const markComplete = () => {
    try {
      localStorage.setItem(COMPLETE_KEY, "1");
    } catch (error) {}
  };

  let state = loadState() || createState();

  const isMatched = () =>
    state.angles.x === state.target.x &&
    state.angles.y === state.target.y &&
    state.angles.z === state.target.z;

  /* ---------- Rendering ---------- */

  const measure = () => {
    const rect = refs.stage.getBoundingClientRect();
    const nextWidth = Math.max(1, Math.round(rect.width));
    const nextHeight = Math.max(1, Math.round(rect.height));
    const nextDpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    if (nextWidth === width && nextHeight === height && nextDpr === dpr) return false;
    width = nextWidth;
    height = nextHeight;
    dpr = nextDpr;
    refs.canvas.width = Math.round(width * dpr);
    refs.canvas.height = Math.round(height * dpr);
    silhouetteCanvas.width = refs.canvas.width;
    silhouetteCanvas.height = refs.canvas.height;
    const maxPerspective = CAMERA / Math.max(0.8, CAMERA - model.radius);
    baseScale = (Math.min(width, height) * 0.43) / (model.radius * maxPerspective);
    silhouetteDirty = true;
    return true;
  };

  const renderSilhouette = () => {
    if (!silhouetteCtx) return;
    silhouetteCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    silhouetteCtx.clearRect(0, 0, width, height);
    const rotated = rotatePoints(state.target);
    const projected = projectPoints(rotated, baseScale, width / 2, height / 2);

    silhouetteCtx.lineCap = "round";
    silhouetteCtx.lineJoin = "round";

    for (let i = 0; i < model.segments.length; i++) {
      const seg = model.segments[i];
      const style = LINE_STYLES[seg.kind] || LINE_STYLES.helix;
      const a = projected[seg.a];
      const b = projected[seg.b];
      silhouetteCtx.strokeStyle = rgba(COLOR.ghost, 0.12);
      silhouetteCtx.lineWidth = style.width + 5.5;
      silhouetteCtx.beginPath();
      silhouetteCtx.moveTo(a.x, a.y);
      silhouetteCtx.lineTo(b.x, b.y);
      silhouetteCtx.stroke();
    }

    for (let i = 0; i < model.segments.length; i++) {
      const seg = model.segments[i];
      const style = LINE_STYLES[seg.kind] || LINE_STYLES.helix;
      const a = projected[seg.a];
      const b = projected[seg.b];
      silhouetteCtx.strokeStyle = rgba(COLOR.ghost, 0.3);
      silhouetteCtx.lineWidth = style.width + 2.1;
      silhouetteCtx.beginPath();
      silhouetteCtx.moveTo(a.x, a.y);
      silhouetteCtx.lineTo(b.x, b.y);
      silhouetteCtx.stroke();
    }

    for (let i = 0; i < model.dots.length; i++) {
      const dot = model.dots[i];
      const style = DOT_STYLES[dot.kind] || DOT_STYLES.node;
      const p = projected[dot.index];
      const size = style.size + 3.8;
      silhouetteCtx.fillStyle = rgba(COLOR.ghost, 0.34);
      silhouetteCtx.fillRect(Math.round(p.x - size / 2), Math.round(p.y - size / 2), size, size);
    }

    silhouetteDirty = false;
  };

  const render = () => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    if (silhouetteDirty) renderSilhouette();
    if (silhouetteCanvas.width && silhouetteCanvas.height) {
      ctx.drawImage(silhouetteCanvas, 0, 0, width, height);
    }

    const rotated = rotatePoints(state.angles);
    const projected = projectPoints(rotated, baseScale, width / 2, height / 2);
    const span = Math.max(1e-6, rotated.maxZ - rotated.minZ);
    const depthOf = (z) => Math.max(0, Math.min(1, (z - rotated.minZ) / span));

    const items = [];
    for (let i = 0; i < model.segments.length; i++) {
      const seg = model.segments[i];
      const a = rotated.points[seg.a];
      const b = rotated.points[seg.b];
      const pa = projected[seg.a];
      const pb = projected[seg.b];
      items.push({
        type: "line",
        kind: seg.kind,
        z: (a.z + b.z) / 2,
        ax: pa.x,
        ay: pa.y,
        bx: pb.x,
        by: pb.y,
      });
    }
    for (let i = 0; i < model.dots.length; i++) {
      const dot = model.dots[i];
      const p = rotated.points[dot.index];
      const pp = projected[dot.index];
      items.push({
        type: "dot",
        kind: dot.kind,
        z: p.z,
        x: pp.x,
        y: pp.y,
      });
    }

    items.sort((a, b) => a.z - b.z);

    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const t = depthOf(item.z);
      const brightness = 0.38 + 0.62 * t;

      if (item.type === "line") {
        const style = LINE_STYLES[item.kind] || LINE_STYLES.helix;
        const lineWidth = style.width * (0.68 + 0.5 * t);
        const alpha = style.alpha * brightness;

        ctx.strokeStyle = rgba(style.tint, Math.min(1, alpha * 0.16));
        ctx.lineWidth = lineWidth + 2.6;
        ctx.beginPath();
        ctx.moveTo(item.ax, item.ay);
        ctx.lineTo(item.bx, item.by);
        ctx.stroke();

        ctx.strokeStyle = rgba(style.tint, Math.min(1, alpha));
        ctx.lineWidth = lineWidth;
        ctx.beginPath();
        ctx.moveTo(item.ax, item.ay);
        ctx.lineTo(item.bx, item.by);
        ctx.stroke();
      } else {
        const style = DOT_STYLES[item.kind] || DOT_STYLES.node;
        const size = style.size * (0.68 + 0.5 * t);
        const alpha = style.alpha * brightness;
        const glowSize = size + 2.4;

        ctx.fillStyle = rgba(style.tint, Math.min(1, alpha * 0.18));
        ctx.fillRect(
          Math.round(item.x - glowSize / 2),
          Math.round(item.y - glowSize / 2),
          glowSize,
          glowSize
        );

        ctx.fillStyle = rgba(style.tint, Math.min(1, alpha));
        ctx.fillRect(
          Math.round(item.x - size / 2),
          Math.round(item.y - size / 2),
          size,
          size
        );
      }
    }
  };

  const requestRender = () => {
    if (!width || !height) measure();
    if (!width || !height) return;
    render();
  };

  /* ---------- UI ---------- */

  const formatAngle = (value) => value + "\u00b0";

  const updateUi = () => {
    const won = state.status === "won";
    if (refs.hudX) refs.hudX.textContent = formatAngle(state.angles.x);
    if (refs.hudY) refs.hudY.textContent = formatAngle(state.angles.y);
    if (refs.hudZ) refs.hudZ.textContent = formatAngle(state.angles.z);
    if (refs.hudStatus) {
      refs.hudStatus.textContent = won ? "LOCKED" : "SEEKING";
      refs.hudStatus.classList.toggle("is-locked", won);
    }
    if (refs.moves) refs.moves.textContent = String(state.moves).padStart(2, "0");
    if (refs.status) {
      refs.status.textContent = won
        ? "FOLD LOCKED // X " +
          formatAngle(state.target.x) +
          " Y " +
          formatAngle(state.target.y) +
          " Z " +
          formatAngle(state.target.z)
        : "CANDIDATE // X " +
          formatAngle(state.angles.x) +
          " Y " +
          formatAngle(state.angles.y) +
          " Z " +
          formatAngle(state.angles.z) +
          " \u2014 align with the resident silhouette.";
      refs.status.classList.toggle("is-locked", won);
    }
    if (refs.chamberMeta) {
      refs.chamberMeta.textContent = won
        ? "FOLD LOCKED // PAYLOAD STABLE"
        : "RESIDENT FOLD // UNRESOLVED";
    }
    if (refs.stagePanel) refs.stagePanel.classList.toggle("is-locked", won);
    for (let i = 0; i < refs.axisBtns.length; i++) {
      refs.axisBtns[i].disabled = won;
    }
  };

  const showWin = (fresh) => {
    if (refs.winEl) refs.winEl.hidden = false;
    if (refs.winStats) {
      const moves = state.moves;
      refs.winStats.textContent =
        "FOLDED IN " +
        moves +
        " MOVE" +
        (moves === 1 ? "" : "S") +
        " // TARGET X " +
        formatAngle(state.target.x) +
        " Y " +
        formatAngle(state.target.y) +
        " Z " +
        formatAngle(state.target.z);
    }
    if (window.ParticleText && typeof window.ParticleText.initPageTitles === "function") {
      window.ParticleText.initPageTitles();
    }
    if (fresh && window.InjectFx && typeof window.InjectFx.celebrate === "function") {
      window.InjectFx.celebrate();
    }
    if (fresh && refs.winEl) {
      const reduce =
        window.matchMedia &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      refs.winEl.scrollIntoView({
        behavior: reduce ? "auto" : "smooth",
        block: "center",
      });
      if (refs.winTitle) refs.winTitle.focus({ preventScroll: true });
    }
  };

  const applyMove = (axis, delta) => {
    if (state.status === "won") return;
    if (axis !== "x" && axis !== "y" && axis !== "z") return;
    if (!Number.isFinite(delta)) return;
    const current = state.angles[axis];
    const next = normalizeAngle(current + delta);
    if (next === current) return;
    state.angles[axis] = next;
    state.moves += 1;
    if (isMatched()) {
      state.status = "won";
      markComplete();
      saveState();
      updateUi();
      requestRender();
      showWin(true);
      return;
    }
    saveState();
    updateUi();
    requestRender();
  };

  const resetGame = () => {
    state = createState();
    saveState();
    if (refs.winEl) refs.winEl.hidden = true;
    silhouetteDirty = true;
    updateUi();
    requestRender();
  };

  /* ---------- Events ---------- */

  for (let i = 0; i < refs.axisBtns.length; i++) {
    const button = refs.axisBtns[i];
    button.addEventListener("click", () => {
      applyMove(button.getAttribute("data-axis"), Number(button.getAttribute("data-delta")));
    });
  }

  for (let i = 0; i < refs.resetBtns.length; i++) {
    refs.resetBtns[i].addEventListener("click", resetGame);
  }

  window.addEventListener("keydown", (event) => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
    const target = event.target;
    if (
      target &&
      (target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.tagName === "SELECT" ||
        target.isContentEditable)
    ) {
      return;
    }
    const key = event.key.toLowerCase();
    if (key === "q") {
      event.preventDefault();
      applyMove("x", -STEP);
    } else if (key === "e") {
      event.preventDefault();
      applyMove("x", STEP);
    } else if (key === "a") {
      event.preventDefault();
      applyMove("y", -STEP);
    } else if (key === "d") {
      event.preventDefault();
      applyMove("y", STEP);
    } else if (key === "w") {
      event.preventDefault();
      applyMove("z", -STEP);
    } else if (key === "s") {
      event.preventDefault();
      applyMove("z", STEP);
    }
  });

  const handleResize = () => {
    if (resizeFrame) return;
    resizeFrame = window.requestAnimationFrame(() => {
      resizeFrame = 0;
      if (measure()) requestRender();
    });
  };

  if (typeof ResizeObserver === "function") {
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(refs.stage);
  } else {
    window.addEventListener("resize", handleResize);
  }

  /* ---------- Init ---------- */

  if (state.status === "playing" && isMatched()) {
    state.status = "won";
    markComplete();
    saveState();
  } else if (state.status === "won") {
    markComplete();
  }

  saveState();
  measure();
  updateUi();
  requestRender();
  if (state.status === "won") showWin(false);
})();
