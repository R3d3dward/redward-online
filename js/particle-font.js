/* redward.online — particle font extraction, text layout, and morph plans.
   System 1 of docs/particle-font-system.md.

   Rasterizes each needed glyph at a high em size, samples it on a shared
   em-space lattice so slot ids correspond 1:1 across fonts, lays out strings
   with wrapping/alignment into screen-space particle targets, and builds
   matched morph plans between two layouts.

   Public API (window.ParticleFont):
     extractParticleFont(fontSpec, options) -> Promise<ParticleFont|null>
     layoutParticleText(font, input, options) -> ParticleTextLayout
     buildMorphPlan(fromLayout, toLayout, options) -> MorphPlan

   ParticleFont:
     { id, spec, metrics, grid, glyphs: Map<codePoint, GlyphTemplate>,
       ensureGlyphs(input) }

   GlyphTemplate:
     { codepoint, char, advance, bounds:{x,y,w,h}, particleCount,
       u: Float32Array, v: Float32Array, weight: Float32Array,
       seed: Float32Array, slot: Uint16Array,
       coverage: Float32Array, slotIndex: Int16Array }

   ParticleTextLayout:
     { count, x, y, weight, seed, accent, slot, charIndex,
       lines:[{ text, x, y, width, startIndex }],
       placements:[{ charIndex, char, penX, baseline, accent, lineIndex }],
       width, height, baseline, boxWidth, boxHeight, fontSize, lineHeight, text }

   MorphPlan:
     { count, fromX, fromY, toX, toY, weightFrom, weightTo, accent,
       delay, seed, fadeIn, fadeOut, scatterX, scatterY }
*/

(function () {
  "use strict";

  const TAU = Math.PI * 2;
  const EMPTY_F32 = new Float32Array(0);
  const EMPTY_U16 = new Uint16Array(0);

  // Shared lattice config. Both fonts are sampled on the same em-space grid so
  // a slot id (row * cols + col) is directly comparable across fonts.
  // perEm sets the dot density relative to the font size; emSize is the
  // rasterization resolution used to find each cell's coverage centroid.
  // Bounds cover the widest/tallest display faces in the rotation (Fleur De
  // Leah swashes/descenders reach ~1.64em right, -0.41em left, 0.49em below
  // baseline), so overhanging glyphs are not clipped by the lattice.
  const DEFAULT_OPTIONS = {
    perEm: 22,
    emSize: 160,
    xMin: -0.48,
    xMax: 1.72,
    yMin: -1.12,
    yMax: 0.58,
    threshold: 0.08,
  };

  const FONT_SAMPLE =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 .,!?;:'\"()-&/";

  const fontCache = new Map();
  const pendingFonts = new Map();

  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

  const hash01 = (value) => {
    const x = Math.sin(value * 127.1 + 311.7) * 43758.5453123;
    return x - Math.floor(x);
  };

  const fontString = (spec, size) =>
    `${spec.style || "normal"} ${spec.weight || 400} ${size}px "${spec.family}"`;

  const normalizeConfig = (options) => {
    const config = {};
    for (const key of Object.keys(DEFAULT_OPTIONS)) {
      const value = options && options[key];
      config[key] = Number.isFinite(value) ? value : DEFAULT_OPTIONS[key];
    }
    return config;
  };

  let fontsReadyPromise = null;
  const waitForFonts = async (spec, sample) => {
    if (!document.fonts || typeof document.fonts.load !== "function") return true;
    try {
      const text = `${sample || ""} ${FONT_SAMPLE}`.trim();
      const faces = await document.fonts.load(fontString(spec, 96), text);
      if (!faces || !faces.length) return false;
      if (!fontsReadyPromise) {
        fontsReadyPromise = document.fonts.ready
          ? document.fonts.ready.catch(() => {})
          : Promise.resolve();
      }
      await fontsReadyPromise;
      return true;
    } catch (error) {
      return false;
    }
  };

  const createFont = (spec, config) => {
    const { perEm, emSize, threshold } = config;
    const xMin = config.xMin;
    const yMin = config.yMin;
    const cols = Math.max(1, Math.ceil((config.xMax - xMin) * perEm - 1e-6));
    const rows = Math.max(1, Math.ceil((config.yMax - yMin) * perEm - 1e-6));
    const cellSize = emSize / perEm;
    const originX = -xMin * emSize;
    const originY = -yMin * emSize;
    const rasterWidth = Math.max(1, Math.ceil(cols * cellSize));
    const rasterHeight = Math.max(1, Math.ceil(rows * cellSize));

    const canvas = document.createElement("canvas");
    canvas.width = rasterWidth;
    canvas.height = rasterHeight;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;

    const cssFont = fontString(spec, emSize);
    ctx.font = cssFont;
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = "#ffffff";

    const cellX = new Int32Array(cols + 1);
    for (let col = 0; col <= cols; col++) {
      cellX[col] = Math.min(rasterWidth, Math.round(col * cellSize));
    }
    cellX[cols] = rasterWidth;
    const cellY = new Int32Array(rows + 1);
    for (let row = 0; row <= rows; row++) {
      cellY[row] = Math.min(rasterHeight, Math.round(row * cellSize));
    }
    cellY[rows] = rasterHeight;

    const measureCap = ctx.measureText("H");
    const measureX = ctx.measureText("x");
    const measureTall = ctx.measureText("Mg");
    const ascent =
      (measureTall.fontBoundingBoxAscent || emSize * 0.8) / emSize;
    const descent =
      (measureTall.fontBoundingBoxDescent || emSize * 0.2) / emSize;
    const capHeight =
      (measureCap.actualBoundingBoxAscent || emSize * 0.7) / emSize;
    const xHeight =
      (measureX.actualBoundingBoxAscent || emSize * 0.5) / emSize;

    const metrics = {
      ascent,
      descent,
      lineHeight: ascent + descent,
      capHeight,
      xHeight,
    };

    const glyphs = new Map();
    const slotCount = cols * rows;
    const blankCoverage = new Float32Array(slotCount);
    const blankSlotIndex = new Int16Array(slotCount);
    blankSlotIndex.fill(-1);

    const rasterizeGlyph = (char) => {
      const codepoint = char.codePointAt(0);
      const advance = ctx.measureText(char).width / emSize;

      if (!char.trim() || /\s/.test(char)) {
        return {
          codepoint,
          char,
          advance,
          bounds: { x: 0, y: 0, w: 0, h: 0 },
          particleCount: 0,
          u: EMPTY_F32,
          v: EMPTY_F32,
          weight: EMPTY_F32,
          seed: EMPTY_F32,
          slot: EMPTY_U16,
          coverage: blankCoverage,
          slotIndex: blankSlotIndex,
        };
      }

      ctx.clearRect(0, 0, rasterWidth, rasterHeight);
      ctx.fillText(char, originX, originY);
      const data = ctx.getImageData(0, 0, rasterWidth, rasterHeight).data;

      const us = [];
      const vs = [];
      const weights = [];
      const seeds = [];
      const slots = [];
      const coverageGrid = new Float32Array(slotCount);
      const slotIndex = new Int16Array(slotCount);
      slotIndex.fill(-1);
      let minU = Infinity;
      let maxU = -Infinity;
      let minV = Infinity;
      let maxV = -Infinity;

      for (let row = 0; row < rows; row++) {
        const y0 = cellY[row];
        const y1 = cellY[row + 1];
        if (y1 <= y0) continue;
        for (let col = 0; col < cols; col++) {
          const x0 = cellX[col];
          const x1 = cellX[col + 1];
          if (x1 <= x0) continue;

          let sum = 0;
          let sumX = 0;
          let sumY = 0;
          for (let py = y0; py < y1; py++) {
            let index = (py * rasterWidth + x0) * 4 + 3;
            for (let px = x0; px < x1; px++, index += 4) {
              const alpha = data[index];
              if (alpha === 0) continue;
              sum += alpha;
              sumX += alpha * (px + 0.5);
              sumY += alpha * (py + 0.5);
            }
          }

          const area = (x1 - x0) * (y1 - y0);
          const coverage = sum / (area * 255);
          const slot = row * cols + col;
          if (coverage > 0) coverageGrid[slot] = coverage;
          if (coverage < threshold) continue;

          const cx = sumX / sum;
          const cy = sumY / sum;
          const u = (cx - originX) / emSize;
          const v = (cy - originY) / emSize;

          slotIndex[slot] = us.length;
          us.push(u);
          vs.push(v);
          weights.push(Math.min(1, Math.sqrt(coverage)));
          seeds.push(hash01(slot * 12.9898 + codepoint * 78.233));
          slots.push(slot);

          if (u < minU) minU = u;
          if (u > maxU) maxU = u;
          if (v < minV) minV = v;
          if (v > maxV) maxV = v;
        }
      }

      const count = us.length;
      return {
        codepoint,
        char,
        advance,
        bounds:
          count > 0
            ? { x: minU, y: minV, w: maxU - minU, h: maxV - minV }
            : { x: 0, y: 0, w: 0, h: 0 },
        particleCount: count,
        u: Float32Array.from(us),
        v: Float32Array.from(vs),
        weight: Float32Array.from(weights),
        seed: Float32Array.from(seeds),
        slot: Uint16Array.from(slots),
        coverage: coverageGrid,
        slotIndex,
      };
    };

    const ensureGlyphs = (input) => {
      if (!input) return;
      const text = Array.isArray(input)
        ? input.join("")
        : typeof input === "string"
          ? input
          : String(input);
      for (const char of text) {
        if (char === "\n" || char === "\r") continue;
        const codepoint = char.codePointAt(0);
        if (glyphs.has(codepoint)) continue;
        glyphs.set(codepoint, rasterizeGlyph(char));
      }
    };

    return {
      id: `${spec.family}:${spec.weight || 400}:${spec.style || "normal"}:${perEm}:${emSize}`,
      spec: {
        family: spec.family,
        weight: spec.weight || 400,
        style: spec.style || "normal",
      },
      metrics,
      grid: {
        perEm,
        emSize,
        xMin,
        yMin,
        xMax: xMin + cols / perEm,
        yMax: yMin + rows / perEm,
        cols,
        rows,
        threshold,
      },
      glyphs,
      ensureGlyphs,
    };
  };

  const extractParticleFont = (fontSpec, options = {}) => {
    if (!fontSpec || !fontSpec.family) return Promise.resolve(null);
    const config = normalizeConfig(options);
    const key = [
      fontSpec.family,
      fontSpec.weight || 400,
      fontSpec.style || "normal",
      config.perEm,
      config.emSize,
      config.xMin,
      config.xMax,
      config.yMin,
      config.yMax,
      config.threshold,
    ].join("|");

    const ensure = (font) => {
      if (font && options.chars) font.ensureGlyphs(options.chars);
      return font;
    };

    if (fontCache.has(key)) {
      return Promise.resolve(ensure(fontCache.get(key)));
    }

    if (pendingFonts.has(key)) {
      return pendingFonts.get(key).then(ensure);
    }

    const pending = (async () => {
      const loaded = await waitForFonts(fontSpec, options.sample);
      if (!loaded) return null;
      const cached = fontCache.get(key);
      if (cached) return cached;
      const font = createFont(fontSpec, config);
      if (font) fontCache.set(key, font);
      return font;
    })();

    pendingFonts.set(key, pending);
    pending.then(
      () => pendingFonts.delete(key),
      () => pendingFonts.delete(key)
    );
    return pending.then(ensure);
  };

  const layoutParticleText = (font, input, options = {}) => {
    const fontSize =
      Number(options.fontSize) > 0 ? Number(options.fontSize) : 48;
    if (!font) {
      return {
        count: 0,
        x: EMPTY_F32,
        y: EMPTY_F32,
        weight: EMPTY_F32,
        seed: EMPTY_F32,
        accent: new Uint8Array(0),
        slot: EMPTY_U16,
        charIndex: new Uint32Array(0),
        lines: [],
        placements: [],
        width: 0,
        height: 0,
        baseline: 0,
        boxWidth: Number(options.boxWidth) || 1,
        boxHeight: Number(options.boxHeight) || 1,
        fontSize,
        lineHeight:
          (Number(options.lineHeight) > 0 ? Number(options.lineHeight) : 1.22) *
          fontSize,
        text: "",
      };
    }
    const letterSpacing = Number(options.letterSpacing) || 0;
    const letterSpacingPx = letterSpacing * fontSize;
    const lineHeightRatio =
      Number(options.lineHeight) > 0 ? Number(options.lineHeight) : 1.22;
    const lineHeightPx = lineHeightRatio * fontSize;
    const transform =
      options.transform === "uppercase"
        ? "uppercase"
        : options.transform === "lowercase"
          ? "lowercase"
          : "none";
    const align =
      options.align === "center" || options.align === "right"
        ? options.align
        : "left";

    // Normalize whitespace across runs while keeping each character's accent flag.
    const source = typeof input === "string" ? [{ text: input, accent: false }] : input || [];
    const chars = [];
    const accents = [];
    let pendingSpace = false;
    let pendingSpaceAccent = false;

    for (const run of source) {
      if (!run || typeof run.text !== "string") continue;
      const text =
        transform === "uppercase"
          ? run.text.toUpperCase()
          : transform === "lowercase"
            ? run.text.toLowerCase()
            : run.text;
      for (const char of text) {
        if (char === "\n") {
          pendingSpace = false;
          chars.push("\n");
          accents.push(false);
        } else if (/\s/.test(char)) {
          if (chars.length > 0 && chars[chars.length - 1] !== "\n") {
            pendingSpace = true;
            pendingSpaceAccent = Boolean(run.accent);
          }
        } else {
          if (pendingSpace) {
            chars.push(" ");
            accents.push(pendingSpaceAccent);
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

    const emptyLayout = () => ({
      count: 0,
      x: EMPTY_F32,
      y: EMPTY_F32,
      weight: EMPTY_F32,
      seed: EMPTY_F32,
      accent: new Uint8Array(0),
      slot: EMPTY_U16,
      charIndex: new Uint32Array(0),
      lines: [],
      placements: [],
      width: 0,
      height: 0,
      baseline: 0,
      boxWidth: Number(options.boxWidth) || 1,
      boxHeight: Number(options.boxHeight) || 1,
      fontSize,
      lineHeight: lineHeightPx,
      text: "",
    });

    if (!chars.length) return emptyLayout();

    font.ensureGlyphs(chars.join(""));
    const glyphs = font.glyphs;

    const advanceFor = (char) => {
      const glyph = glyphs.get(char.codePointAt(0));
      return glyph ? glyph.advance * fontSize : 0;
    };
    const charCost = (char) => advanceFor(char) + letterSpacingPx;
    const spaceGlyph = glyphs.get(32);
    const spaceAdvance = (spaceGlyph ? spaceGlyph.advance : 0.25) * fontSize;
    const spaceCost = spaceAdvance + letterSpacingPx;

    const paragraphs = [];
    let paragraph = [];
    for (let i = 0; i < chars.length; i++) {
      if (chars[i] === "\n") {
        paragraphs.push(paragraph);
        paragraph = [];
      } else {
        paragraph.push(i);
      }
    }
    paragraphs.push(paragraph);

    const requestedMaxWidth =
      Number.isFinite(options.maxWidth) && options.maxWidth > 0
        ? options.maxWidth
        : Infinity;
    const requestedBoxWidth =
      Number.isFinite(options.boxWidth) && options.boxWidth > 0
        ? options.boxWidth
        : null;
    const contentWidth =
      requestedMaxWidth !== Infinity
        ? requestedMaxWidth
        : requestedBoxWidth !== null
          ? requestedBoxWidth
          : Infinity;
    const breakSet =
      Array.isArray(options.lineBreaks) && options.lineBreaks.length
        ? new Set(options.lineBreaks)
        : null;
    const noWrap = Boolean(options.noWrap);

    const rawLines = [];
    for (const indices of paragraphs) {
      const words = [];
      let word = [];
      for (const index of indices) {
        if (chars[index] === " ") {
          if (word.length) {
            words.push(word);
            word = [];
          }
        } else {
          word.push(index);
        }
      }
      if (word.length) words.push(word);

      if (!words.length) {
        rawLines.push({ tokens: [], width: 0, startIndex: -1 });
        continue;
      }

      let tokens = [];
      let lineCost = 0;
      const pushLine = () => {
        const width = tokens.length
          ? Math.max(0, lineCost - letterSpacingPx)
          : 0;
        const startIndex = tokens.length ? tokens[0].indices[0] : -1;
        rawLines.push({ tokens, width, startIndex });
        tokens = [];
        lineCost = 0;
      };

      for (const wordIndices of words) {
        let wordCost = 0;
        for (const index of wordIndices) wordCost += charCost(chars[index]);
        if (breakSet && tokens.length && breakSet.has(wordIndices[0])) {
          pushLine();
        }
        const candidateCost = tokens.length
          ? lineCost + spaceCost + wordCost
          : wordCost;
        const candidateWidth = Math.max(0, candidateCost - letterSpacingPx);
        if (
          !breakSet &&
          !noWrap &&
          tokens.length &&
          contentWidth !== Infinity &&
          candidateWidth > contentWidth + 0.01
        ) {
          pushLine();
          tokens = [
            {
              indices: wordIndices,
              width: Math.max(0, wordCost - letterSpacingPx),
            },
          ];
          lineCost = wordCost;
        } else {
          tokens.push({
            indices: wordIndices,
            width: Math.max(0, wordCost - letterSpacingPx),
          });
          lineCost = candidateCost;
        }
      }
      pushLine();
    }

    let maxLineWidth = 0;
    for (const line of rawLines) {
      if (line.width > maxLineWidth) maxLineWidth = line.width;
    }

    let boxWidth =
      requestedBoxWidth !== null
        ? requestedBoxWidth
        : requestedMaxWidth !== Infinity
          ? requestedMaxWidth
          : maxLineWidth;
    if (!(boxWidth > 0)) boxWidth = Math.max(1, maxLineWidth);

    let layoutContentWidth =
      requestedMaxWidth !== Infinity
        ? requestedMaxWidth
        : requestedBoxWidth !== null
          ? requestedBoxWidth
          : boxWidth;
    if (!(layoutContentWidth > 0)) layoutContentWidth = boxWidth;
    const insetX = (boxWidth - layoutContentWidth) / 2;

    const totalBlockHeight = rawLines.length * lineHeightPx;
    const requestedBoxHeight =
      Number.isFinite(options.boxHeight) && options.boxHeight > 0
        ? options.boxHeight
        : null;
    const boxHeight =
      requestedBoxHeight !== null ? requestedBoxHeight : totalBlockHeight;
    const blockTop = (boxHeight - totalBlockHeight) / 2;
    const ascentPx = font.metrics.ascent * fontSize;
    const descentPx = font.metrics.descent * fontSize;
    const halfLeading = (lineHeightPx - (ascentPx + descentPx)) / 2;

    let count = 0;
    for (const line of rawLines) {
      for (const token of line.tokens) {
        for (const index of token.indices) {
          const glyph = glyphs.get(chars[index].codePointAt(0));
          if (glyph) count += glyph.particleCount;
        }
      }
    }

    const x = new Float32Array(count);
    const y = new Float32Array(count);
    const weight = new Float32Array(count);
    const seed = new Float32Array(count);
    const accent = new Uint8Array(count);
    const slot = new Uint16Array(count);
    const charIndex = new Uint32Array(count);
    const lines = [];
    const placements = [];

    let particle = 0;
    for (let lineIndex = 0; lineIndex < rawLines.length; lineIndex++) {
      const raw = rawLines[lineIndex];
      const baseline =
        blockTop + lineIndex * lineHeightPx + halfLeading + ascentPx;
      let startX = insetX;
      if (align === "center") {
        startX += Math.max(0, (layoutContentWidth - raw.width) / 2);
      } else if (align === "right") {
        startX += Math.max(0, layoutContentWidth - raw.width);
      }

      let penX = startX;
      let text = "";
      for (let tokenIndex = 0; tokenIndex < raw.tokens.length; tokenIndex++) {
        const token = raw.tokens[tokenIndex];
        if (tokenIndex > 0) {
          penX += spaceAdvance + letterSpacingPx;
          text += " ";
        }
        for (const index of token.indices) {
          const char = chars[index];
          text += char;
          const glyph = glyphs.get(char.codePointAt(0));
          if (!glyph) {
            penX += letterSpacingPx;
            continue;
          }
          const isAccent = accents[index] ? 1 : 0;
          placements.push({
            charIndex: index,
            char,
            penX,
            baseline,
            accent: isAccent,
            lineIndex,
          });
          for (let j = 0; j < glyph.particleCount; j++) {
            x[particle] = penX + glyph.u[j] * fontSize;
            y[particle] = baseline + glyph.v[j] * fontSize;
            weight[particle] = glyph.weight[j];
            seed[particle] = glyph.seed[j];
            accent[particle] = isAccent;
            slot[particle] = glyph.slot[j];
            charIndex[particle] = index;
            particle++;
          }
          penX += glyph.advance * fontSize + letterSpacingPx;
        }
      }

      lines.push({
        text,
        x: startX,
        y: baseline,
        width: raw.width,
        startIndex: raw.startIndex,
      });
    }

    return {
      count,
      x,
      y,
      weight,
      seed,
      accent,
      slot,
      charIndex,
      lines,
      placements,
      width: maxLineWidth,
      height: totalBlockHeight,
      baseline: lines.length ? lines[0].y : blockTop + halfLeading + ascentPx,
      boxWidth,
      boxHeight,
      fontSize,
      lineHeight: lineHeightPx,
      text: chars.join(""),
    };
  };

  const buildMorphPlan = (fromLayout, toLayout) => {
    if (!fromLayout || !toLayout) {
      return {
        count: 0,
        fromX: EMPTY_F32,
        fromY: EMPTY_F32,
        toX: EMPTY_F32,
        toY: EMPTY_F32,
        weightFrom: EMPTY_F32,
        weightTo: EMPTY_F32,
        accent: new Uint8Array(0),
        delay: EMPTY_F32,
        seed: EMPTY_F32,
        fadeIn: EMPTY_F32,
        fadeOut: EMPTY_F32,
        scatterX: EMPTY_F32,
        scatterY: EMPTY_F32,
      };
    }

    const countA = fromLayout.count;
    const countB = toLayout.count;
    const sameText = fromLayout.text === toLayout.text;

    const toByKey = new Map();
    const toByChar = new Map();
    const fromByChar = new Map();
    for (let j = 0; j < countB; j++) {
      const ci = toLayout.charIndex[j];
      if (sameText) {
        toByKey.set(ci * 65536 + toLayout.slot[j], j);
      }
      let bucket = toByChar.get(ci);
      if (!bucket) {
        bucket = [];
        toByChar.set(ci, bucket);
      }
      bucket.push(j);
    }
    for (let i = 0; i < countA; i++) {
      const ci = fromLayout.charIndex[i];
      let bucket = fromByChar.get(ci);
      if (!bucket) {
        bucket = [];
        fromByChar.set(ci, bucket);
      }
      bucket.push(i);
    }

    const matchedA = new Uint8Array(countA);
    const matchedB = new Uint8Array(countB);
    if (sameText) {
      for (let i = 0; i < countA; i++) {
        const key = fromLayout.charIndex[i] * 65536 + fromLayout.slot[i];
        const j = toByKey.get(key);
        if (j !== undefined) {
          matchedA[i] = 1;
          matchedB[j] = 1;
        }
      }
    }

    let bOnlyCount = 0;
    for (let j = 0; j < countB; j++) {
      if (!matchedB[j]) bOnlyCount++;
    }
    const total = countA + bOnlyCount;

    const fromX = new Float32Array(total);
    const fromY = new Float32Array(total);
    const toX = new Float32Array(total);
    const toY = new Float32Array(total);
    const weightFrom = new Float32Array(total);
    const weightTo = new Float32Array(total);
    const accent = new Uint8Array(total);
    const seed = new Float32Array(total);
    const delay = new Float32Array(total);
    const fadeIn = new Float32Array(total);
    const fadeOut = new Float32Array(total);
    const scatterX = new Float32Array(total);
    const scatterY = new Float32Array(total);

    const nearestIn = (layout, bucket, px, py) => {
      if (!bucket || !bucket.length) return -1;
      let best = -1;
      let bestDistance = Infinity;
      for (const index of bucket) {
        const dx = layout.x[index] - px;
        const dy = layout.y[index] - py;
        const distance = dx * dx + dy * dy;
        if (distance < bestDistance) {
          bestDistance = distance;
          best = index;
        }
      }
      return best;
    };

    let k = 0;
    for (let i = 0; i < countA; i++) {
      const ax = fromLayout.x[i];
      const ay = fromLayout.y[i];
      const ci = fromLayout.charIndex[i];
      fromX[k] = ax;
      fromY[k] = ay;
      weightFrom[k] = fromLayout.weight[i];
      accent[k] = fromLayout.accent[i];
      seed[k] = fromLayout.seed[i];

      if (matchedA[i]) {
        const key = ci * 65536 + fromLayout.slot[i];
        const j = toByKey.get(key);
        toX[k] = toLayout.x[j];
        toY[k] = toLayout.y[j];
        weightTo[k] = toLayout.weight[j];
        fadeIn[k] = 1;
        fadeOut[k] = 1;
      } else {
        const nearest = sameText
          ? nearestIn(toLayout, toByChar.get(ci), ax, ay)
          : -1;
        toX[k] = nearest >= 0 ? toLayout.x[nearest] : ax;
        toY[k] = nearest >= 0 ? toLayout.y[nearest] : ay;
        weightTo[k] = fromLayout.weight[i];
        fadeIn[k] = 0;
        fadeOut[k] = 1;
      }
      k++;
    }

    for (let j = 0; j < countB; j++) {
      if (matchedB[j]) continue;
      const bx = toLayout.x[j];
      const by = toLayout.y[j];
      const ci = toLayout.charIndex[j];
      const nearest = sameText
        ? nearestIn(fromLayout, fromByChar.get(ci), bx, by)
        : -1;
      fromX[k] = nearest >= 0 ? fromLayout.x[nearest] : bx;
      fromY[k] = nearest >= 0 ? fromLayout.y[nearest] : by;
      toX[k] = bx;
      toY[k] = by;
      weightFrom[k] = toLayout.weight[j];
      weightTo[k] = toLayout.weight[j];
      accent[k] = toLayout.accent[j];
      seed[k] = toLayout.seed[j];
      fadeIn[k] = 1;
      fadeOut[k] = 0;
      k++;
    }

    let minX = Infinity;
    let maxX = -Infinity;
    for (let i = 0; i < total; i++) {
      if (toX[i] < minX) minX = toX[i];
      if (toX[i] > maxX) maxX = toX[i];
    }
    const span = maxX - minX;

    for (let i = 0; i < total; i++) {
      const normalizedX = span > 0.001 ? (toX[i] - minX) / span : 0;
      delay[i] = clamp(normalizedX * 0.72 + seed[i] * 0.28, 0, 1);
      const angle = hash01(seed[i] * 71.3 + 2.7) * TAU;
      const radius = 0.35 + hash01(seed[i] * 37.9 + 11.3) * 0.85;
      scatterX[i] = Math.cos(angle) * radius;
      scatterY[i] = Math.sin(angle) * radius;
    }

    return {
      count: total,
      fromX,
      fromY,
      toX,
      toY,
      weightFrom,
      weightTo,
      accent,
      delay,
      seed,
      fadeIn,
      fadeOut,
      scatterX,
      scatterY,
    };
  };

  window.ParticleFont = {
    extractParticleFont,
    layoutParticleText,
    buildMorphPlan,
    defaults: Object.assign({}, DEFAULT_OPTIONS),
  };
})();
