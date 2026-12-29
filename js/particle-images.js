/* redward.online — living particle halftone images.
   Replaces marked <img> elements with a canvas of crisp dots rendered in the
   same style as the music player's particle visualizer: small squares on a
   regular lattice, coral glow in dark mode and near-black ink in light mode.
   Each dot has a slow rise/fade/respawn lifecycle and a gentle depth wave. */

(function () {
  "use strict";

  const DARK_COLOR = [255, 132, 114];
  const LIGHT_COLOR = [10, 14, 20];
  const SELECTOR = "img[data-particle-image]";
  const TAU = Math.PI * 2;

  document.documentElement.classList.add("particles-ready");

  // Tuning knobs:
  // TARGET_COLUMNS sets how many dots span a large image's width.
  // MIN_PITCH / MAX_PITCH bound the dot spacing (CSS px); small portraits get
  // a denser lattice so faces stay recognizable.
  // Canvases narrower than SMALL_PITCH_WIDTH (avatars) target
  // SMALL_PITCH_COLUMNS dots across, bounded below by SMALL_MIN_PITCH.
  // DOT_MIN_RATIO / DOT_MAX_RATIO scale dot size relative to the pitch;
  // sizes are continuous (not rounded) to avoid posterization.
  // ALPHA_FLOOR / ALPHA_GAIN / ALPHA_CURVE shape dot opacity against tone.
  // CONTRAST_LOW / CONTRAST_HIGH are the percentile levels used to stretch
  // each photo's luminance range before mapping it to dots.
  // SHARPEN adds a tight unsharp pass over the sampled luminance grid so eyes
  // and edges survive downsampling into dots; CLARITY adds a wider local
  // contrast pass so faces separate from similarly toned backgrounds.
  // DARK_GAMMA / LIGHT_GAMMA are gentle contrast curves (kept low so midtone
  // detail isn't crushed): dark mode glows where the photo is light, light
  // mode prints ink where the photo is dark.
  // BLOOM_* control the brightness-driven glow in dark mode: a downscaled copy
  // of the dots layer is blended back additively, so brighter/higher-density
  // areas bloom more, like amplitude drives the visualizer's glow.
  // LIFETIME_* / FADE_* / RISE_* give every dot a slow rise-fade-respawn cycle;
  // brighter dots rise farther, like the audio visualizer.
  // DEPTH_* project a luminance depth map: each dot's target z slowly
  // oscillates +/- DEPTH_AMPLITUDE (10%) and drives parallax, size and glow.
  const TARGET_COLUMNS = 256;
  const MIN_PITCH = 1.75;
  const MAX_PITCH = 4.0;
  const SMALL_PITCH_WIDTH = 193;
  const SMALL_PITCH_COLUMNS = 110;
  const SMALL_MIN_PITCH = 1.3;
  const DOT_MIN_RATIO = 0.16;
  const DOT_MAX_RATIO = 0.68;
  const MIN_DOT = 0.5;
  const MAX_DOT_FLOOR = 1.6;
  const DOT_SIZE_CURVE = 0.85;
  const ALPHA_FLOOR = 0.06;
  const ALPHA_GAIN = 0.84;
  const ALPHA_CURVE = 0.95;
  const CONTRAST_LOW = 0.02;
  const CONTRAST_HIGH = 0.98;
  const SHARPEN = 0.72;
  const CLARITY = 0.5;
  const CLARITY_RADIUS = 2;
  const DARK_GAMMA = 1.28;
  const LIGHT_GAMMA = 1.22;
  const TRANSPARENT_CUTOFF = 0.08;
  const EDGE_ALPHA_POWER = 0.6;
  const BACKLIT_THRESHOLD = 0.16;
  // Cutout photos (lots of transparent background) need a dark-mode shadow
  // lift; otherwise dark clothing barely emits any dots against the page.
  const CUTOUT_THRESHOLD = 0.15;
  const CUTOUT_SHADOW_FLOOR = 0.32;
  // Cutouts whose opaque pixels run into the source border (a portrait
  // cropped at the bottom/right) get a soft alpha feather along that border so
  // the dot field dissolves instead of ending in a hard rectangular cut.
  // BORDER_FEATHER is the band width as a fraction of the image dimension; a
  // side counts as touched when content covers more than BORDER_TOUCH_RATIO of
  // it within BORDER_TOUCH_BAND sampled cells of the edge (cells above
  // BORDER_TOUCH_ALPHA). The band catches crops whose content sits a pixel or
  // two inside the border, where a single border row would read as empty.
  // BORDER_INSET is a dead zone at the edge before the fade begins: the depth
  // parallax and rise motion push dots outward by up to ~4% of a side, so
  // without it those dots would land past the canvas boundary and hard-clip
  // there (and bloom would smear glow to the edge), leaving a faint straight
  // line under the feather.
  const BORDER_FEATHER = 0.11;
  const BORDER_INSET = 0.045;
  const BORDER_TOUCH_RATIO = 0.03;
  const BORDER_TOUCH_BAND = 3;
  const BORDER_TOUCH_ALPHA = 0.12;

  const BLOOM_SCALE = 0.25;
  const BLOOM_ALPHA = 0.5;
  const SMALL_CANVAS_WIDTH = 200; // avatars use a tighter, subtler bloom
  const SMALL_BLOOM_SCALE = 0.5;
  const SMALL_BLOOM_ALPHA = 0.36;

  const LIFETIME_MIN = 4.2; // seconds
  const LIFETIME_MAX = 8.2;
  const FADE_IN_RATIO = 0.04; // fraction of lifetime; brief so the image stays dense
  const FADE_OUT_RATIO = 0.1;
  // Rise is measured in dot pitches so tiny avatars keep their structure while
  // large photos get a gentle upward drift (offset is +/- half the rise).
  const RISE_MIN_RATIO = 0.06;
  const RISE_MAX_RATIO = 1.15;
  const RISE_CURVE = 1.2;

  const DEPTH_SPEED = 0.8; // rad/s
  const DEPTH_AMPLITUDE = 0.1; // z oscillates +/- 10% around its target
  const DEPTH_PARALLAX = 0.04;
  const DEPTH_SIZE = 0.2;
  const DEPTH_PHASE_COL = 0.16;
  const DEPTH_PHASE_ROW = 0.1;
  const WOBBLE_SPEED = 1.3;
  const WOBBLE_AMP_MIN = 0.04;
  const WOBBLE_AMP_GAIN = 0.22;

  const DARK_FILL = "rgb(255, 132, 114)";
  const LIGHT_FILL = "rgb(10, 14, 20)";

  const instances = new Set();
  let themeObserver = null;
  let intersectionObserver = null;
  let resizeQueued = false;
  let rafId = 0;

  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
  const isDark = () => document.documentElement.getAttribute("data-theme") === "dark";

  const hash = (value) => {
    const x = Math.sin(value * 127.1 + 311.7) * 43758.5453123;
    return x - Math.floor(x);
  };

  const smoothstep01 = (value) => {
    const t = clamp(value, 0, 1);
    return t * t * (3 - 2 * t);
  };

  const getPitch = (cssWidth) => {
    if (cssWidth < SMALL_PITCH_WIDTH) {
      return clamp(cssWidth / SMALL_PITCH_COLUMNS, SMALL_MIN_PITCH, MIN_PITCH);
    }
    return clamp(cssWidth / TARGET_COLUMNS, MIN_PITCH, MAX_PITCH);
  };
  const getDpr = () => Math.min(window.devicePixelRatio || 1, 2);

  const reducedMotionQuery =
    typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)")
      : null;
  let reducedMotion = Boolean(reducedMotionQuery && reducedMotionQuery.matches);

  const sampleImage = (image, cols, rows) => {
    const naturalWidth = image.naturalWidth || image.width;
    const naturalHeight = image.naturalHeight || image.height;
    if (!naturalWidth || !naturalHeight) return null;

    // Fit the whole source into the canvas ("contain"), centered on both axes:
    // wider crops keep their full width and get equal space above and below,
    // so sources with different aspect ratios share one consistent, centered
    // frame without cropping or stretching.
    const sourceAspect = naturalWidth / naturalHeight;
    const targetAspect = cols / rows;
    let innerLeft = 0;
    let innerTop = 0;
    let innerWidth = cols;
    let innerHeight = rows;
    if (sourceAspect > targetAspect) {
      innerHeight = Math.max(1, Math.round(cols / sourceAspect));
      innerTop = Math.round((rows - innerHeight) / 2);
    } else if (sourceAspect < targetAspect) {
      innerWidth = Math.max(1, Math.round(rows * sourceAspect));
      innerLeft = Math.round((cols - innerWidth) / 2);
    }

    const sampler = document.createElement("canvas");
    sampler.width = cols;
    sampler.height = rows;
    const samplerContext = sampler.getContext("2d", { willReadFrequently: true });
    if (!samplerContext) return null;
    samplerContext.imageSmoothingEnabled = true;
    samplerContext.imageSmoothingQuality = "high";
    samplerContext.drawImage(
      image,
      0,
      0,
      naturalWidth,
      naturalHeight,
      innerLeft,
      innerTop,
      innerWidth,
      innerHeight
    );

    let pixels;
    try {
      pixels = samplerContext.getImageData(0, 0, cols, rows).data;
    } catch (error) {
      // Tainted canvas (unexpected for same-origin assets): keep the <img>.
      return null;
    }

    const count = cols * rows;
    const luminance = new Float32Array(count);
    const alpha = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const r = pixels[i * 4] / 255;
      const g = pixels[i * 4 + 1] / 255;
      const b = pixels[i * 4 + 2] / 255;
      luminance[i] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      alpha[i] = pixels[i * 4 + 3] / 255;
    }
    const innerRight = innerLeft + innerWidth;
    const innerBottom = innerTop + innerHeight;
    const innerCount = innerWidth * innerHeight;
    let transparentCount = 0;
    for (let row = innerTop; row < innerBottom; row++) {
      const base = row * cols;
      for (let col = innerLeft; col < innerRight; col++) {
        if (alpha[base + col] < TRANSPARENT_CUTOFF) transparentCount += 1;
      }
    }
    const cutout = transparentCount / innerCount > CUTOUT_THRESHOLD;

    // Auto-levels: stretch the photo's own luminance range so flat or
    // low-contrast portraits make full use of the dot scale. Ignore
    // transparent cells so cutout backgrounds don't skew the range.
    const opaqueValues = [];
    for (let i = 0; i < count; i++) {
      if (alpha[i] > 0.5) opaqueValues.push(luminance[i]);
    }
    const statisticValues = opaqueValues.length ? opaqueValues : Array.from(luminance);
    statisticValues.sort((a, b) => a - b);
    const lowIndex = Math.floor((statisticValues.length - 1) * CONTRAST_LOW);
    const highIndex = Math.ceil((statisticValues.length - 1) * CONTRAST_HIGH);
    const low = statisticValues[lowIndex];
    const high = Math.max(low + 0.08, statisticValues[highIndex]);
    const range = high - low;

    const tone = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      tone[i] = clamp((luminance[i] - low) / range, 0, 1);
    }

    // Backlit detection: compare the opaque center region against the opaque
    // border. If the center is much darker, dark mode should dot the subject
    // (ink polarity) rather than glowing the background.
    let centerSum = 0;
    let centerCount = 0;
    let borderSum = 0;
    let borderCount = 0;
    for (let row = innerTop; row < innerBottom; row++) {
      for (let col = innerLeft; col < innerRight; col++) {
        const index = row * cols + col;
        if (alpha[index] <= 0.5) continue;
        const xRatio = (col - innerLeft + 0.5) / innerWidth;
        const yRatio = (row - innerTop + 0.5) / innerHeight;
        if (xRatio > 0.3 && xRatio < 0.7 && yRatio > 0.3 && yRatio < 0.7) {
          centerSum += luminance[index];
          centerCount += 1;
        } else if (xRatio < 0.2 || xRatio >= 0.8 || yRatio < 0.2 || yRatio >= 0.8) {
          borderSum += luminance[index];
          borderCount += 1;
        }
      }
    }
    const preferInk =
      centerCount > 0 &&
      borderCount > 0 &&
      borderSum / borderCount - centerSum / centerCount > BACKLIT_THRESHOLD;

    // Unsharp pass over the sampled grid: restores facial features and edges
    // that are normally lost when an image is reduced to a dot lattice.
    if (SHARPEN > 0) {
      const source = tone.slice();
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
          const index = row * cols + col;
          if (alpha[index] <= 0.1) continue;
          let sum = 0;
          let weight = 0;
          for (let dy = -1; dy <= 1; dy++) {
            const y = row + dy;
            if (y < 0 || y >= rows) continue;
            for (let dx = -1; dx <= 1; dx++) {
              const x = col + dx;
              if (x < 0 || x >= cols) continue;
              const neighbor = y * cols + x;
              if (alpha[neighbor] <= 0.1) continue;
              sum += source[neighbor];
              weight += 1;
            }
          }
          if (!weight) continue;
          const blurred = sum / weight;
          tone[index] = clamp(source[index] + (source[index] - blurred) * SHARPEN, 0, 1);
        }
      }
    }

    if (CLARITY > 0 && cols > 8 && rows > 8) {
      const source = tone.slice();
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
          const index = row * cols + col;
          if (alpha[index] <= 0.1) continue;
          let sum = 0;
          let weight = 0;
          for (let dy = -CLARITY_RADIUS; dy <= CLARITY_RADIUS; dy++) {
            const y = row + dy;
            if (y < 0 || y >= rows) continue;
            for (let dx = -CLARITY_RADIUS; dx <= CLARITY_RADIUS; dx++) {
              const x = col + dx;
              if (x < 0 || x >= cols) continue;
              const neighbor = y * cols + x;
              if (alpha[neighbor] <= 0.1) continue;
              sum += source[neighbor];
              weight += 1;
            }
          }
          if (!weight) continue;
          const blurred = sum / weight;
          tone[index] = clamp(source[index] + (source[index] - blurred) * CLARITY, 0, 1);
        }
      }
    }

    // Feather the edges of the placed image so the particle field dissolves
    // instead of ending in a hard cut. Opaque photos fade on all four sides.
    // Cutouts fade only the sides where their subject actually runs into the
    // source border (e.g. a portrait cropped at the bottom/right); untouched
    // sides keep their organic silhouette edge. Returned as a separate
    // per-cell fade applied after the soft-alpha edge curve, so it reaches
    // zero linearly at the edge.
    let touchTop;
    let touchRight;
    let touchBottom;
    let touchLeft;
    if (cutout) {
      const bandY = Math.min(BORDER_TOUCH_BAND, innerHeight);
      const bandX = Math.min(BORDER_TOUCH_BAND, innerWidth);
      let topHits = 0;
      let rightHits = 0;
      let bottomHits = 0;
      let leftHits = 0;
      for (let col = innerLeft; col < innerRight; col++) {
        for (let d = 0; d < bandY; d++) {
          if (alpha[(innerTop + d) * cols + col] > BORDER_TOUCH_ALPHA) {
            topHits += 1;
            break;
          }
        }
        for (let d = 0; d < bandY; d++) {
          if (alpha[(innerBottom - 1 - d) * cols + col] > BORDER_TOUCH_ALPHA) {
            bottomHits += 1;
            break;
          }
        }
      }
      for (let row = innerTop; row < innerBottom; row++) {
        for (let d = 0; d < bandX; d++) {
          if (alpha[row * cols + innerLeft + d] > BORDER_TOUCH_ALPHA) {
            leftHits += 1;
            break;
          }
        }
        for (let d = 0; d < bandX; d++) {
          if (alpha[row * cols + innerRight - 1 - d] > BORDER_TOUCH_ALPHA) {
            rightHits += 1;
            break;
          }
        }
      }
      touchTop = topHits / innerWidth > BORDER_TOUCH_RATIO;
      touchRight = rightHits / innerHeight > BORDER_TOUCH_RATIO;
      touchBottom = bottomHits / innerWidth > BORDER_TOUCH_RATIO;
      touchLeft = leftHits / innerHeight > BORDER_TOUCH_RATIO;
    } else {
      touchTop = true;
      touchRight = true;
      touchBottom = true;
      touchLeft = true;
    }
    let edgeFade = null;
    if (touchTop || touchRight || touchBottom || touchLeft) {
      edgeFade = new Float32Array(count);
      for (let row = innerTop; row < innerBottom; row++) {
        const yRatio = (row - innerTop + 0.5) / innerHeight;
        const fadeY =
          (touchTop ? smoothstep01((yRatio - BORDER_INSET) / BORDER_FEATHER) : 1) *
          (touchBottom ? smoothstep01((1 - yRatio - BORDER_INSET) / BORDER_FEATHER) : 1);
        for (let col = innerLeft; col < innerRight; col++) {
          const xRatio = (col - innerLeft + 0.5) / innerWidth;
          const fadeX =
            (touchLeft ? smoothstep01((xRatio - BORDER_INSET) / BORDER_FEATHER) : 1) *
            (touchRight ? smoothstep01((1 - xRatio - BORDER_INSET) / BORDER_FEATHER) : 1);
          edgeFade[row * cols + col] = fadeX * fadeY;
        }
      }
    }

    return { tone, alpha, preferInk, cutout, edgeFade };
  };

  // Build all per-dot arrays for the current theme and canvas size.
  const deriveRecord = (record) => {
    const canvas = record.canvas;
    const sample = record.sample;
    if (!sample) return;

    const cols = record.cols;
    const rows = record.rows;
    const count = cols * rows;
    const dark = isDark();
    const darkInk = dark && sample.preferInk;
    const gamma = dark ? DARK_GAMMA : LIGHT_GAMMA;
    const cssWidth = record.cssWidth;
    const cssHeight = record.cssHeight;

    const pitchX = cssWidth / cols;
    const pitchY = cssHeight / rows;
    const basePitch = Math.min(pitchX, pitchY);
    const minDot = Math.max(MIN_DOT, basePitch * DOT_MIN_RATIO);
    const maxDot = Math.max(MAX_DOT_FLOOR, basePitch * DOT_MAX_RATIO);
    const maxSizeCss = basePitch * 0.86;
    const centerX = cssWidth / 2;
    const centerY = cssHeight / 2;

    const dotSize = new Float32Array(count);
    const alphaBase = new Float32Array(count);
    const rise = new Float32Array(count);
    const lifetime = new Float32Array(count);
    const invLifetime = new Float32Array(count);
    const lifeOffset = new Float32Array(count);
    const zTarget = new Float32Array(count);
    const offsetX = new Float32Array(count);
    const offsetY = new Float32Array(count);
    const depthSin = new Float32Array(count);
    const depthCos = new Float32Array(count);
    const wobbleAmp = new Float32Array(count);
    const wobbleSin = new Float32Array(count);
    const wobbleCos = new Float32Array(count);

    const { tone, alpha, edgeFade } = sample;
    const liftCutout = dark && sample.cutout;

    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const index = row * cols + col;
        const cellAlpha = alpha[index];
        if (cellAlpha < TRANSPARENT_CUTOFF) continue;

        const sourceTone = tone[index];
        // Dark mode: bright areas glow (or the subject glows for backlit
        // photos). Light mode: dark areas print as ink. Cutout photos lift
        // their shadows in dark mode so the whole subject glows.
        const baseMapped = dark && !darkInk ? sourceTone : 1 - sourceTone;
        const mapped = liftCutout
          ? CUTOUT_SHADOW_FLOOR + (1 - CUTOUT_SHADOW_FLOOR) * baseMapped
          : baseMapped;
        const intensity = Math.pow(mapped, gamma);
        if (intensity < 0.012) continue;

        const edge = Math.pow(cellAlpha, EDGE_ALPHA_POWER) * (edgeFade ? edgeFade[index] : 1);
        if (edge <= 0.012) continue;
        const sizeFactor = Math.pow(intensity, DOT_SIZE_CURVE);
        const dot = clamp(
          minDot + (maxDot - minDot) * sizeFactor,
          minDot,
          maxSizeCss
        );

        dotSize[index] = dot;
        alphaBase[index] =
          Math.min(1, ALPHA_FLOOR + ALPHA_GAIN * Math.pow(intensity, ALPHA_CURVE)) * edge;
        rise[index] =
          basePitch *
          (RISE_MIN_RATIO + RISE_MAX_RATIO * Math.pow(intensity, RISE_CURVE));

        const h1 = hash(index + 1.3);
        const h2 = hash(index + 7.7);
        const h3 = hash(index + 15.1);
        const h4 = hash(index + 23.9);
        const life = LIFETIME_MIN + h1 * (LIFETIME_MAX - LIFETIME_MIN);
        lifetime[index] = life;
        invLifetime[index] = 1 / life;
        lifeOffset[index] = h2 * life;

        zTarget[index] = intensity * 2 - 1;
        offsetX[index] = (col + 0.5) * pitchX - centerX;
        offsetY[index] = (row + 0.5) * pitchY - centerY;

        const depthPhase = col * DEPTH_PHASE_COL + row * DEPTH_PHASE_ROW + h3 * TAU;
        depthSin[index] = Math.sin(depthPhase);
        depthCos[index] = Math.cos(depthPhase);

        wobbleAmp[index] = WOBBLE_AMP_MIN + WOBBLE_AMP_GAIN * intensity;
        const wobblePhase = h4 * TAU;
        wobbleSin[index] = Math.sin(wobblePhase);
        wobbleCos[index] = Math.cos(wobblePhase);
      }
    }

    record.dark = dark;
    record.count = count;
    record.pitch = basePitch;
    canvas.dataset.particleCutout = sample.cutout ? "true" : "false";
    record.dotSize = dotSize;
    record.alphaBase = alphaBase;
    record.rise = rise;
    record.lifetime = lifetime;
    record.invLifetime = invLifetime;
    record.lifeOffset = lifeOffset;
    record.zTarget = zTarget;
    record.offsetX = offsetX;
    record.offsetY = offsetY;
    record.depthSin = depthSin;
    record.depthCos = depthCos;
    record.wobbleAmp = wobbleAmp;
    record.wobbleSin = wobbleSin;
    record.wobbleCos = wobbleCos;
  };

  const ensureLayers = (record) => {
    const canvas = record.canvas;
    const width = record.bufferWidth;
    const height = record.bufferHeight;
    if (width !== canvas.width) canvas.width = width;
    if (height !== canvas.height) canvas.height = height;

    if (!record.context) record.context = canvas.getContext("2d");
    if (!record.dark) return;

    if (!record.layer) {
      record.layer = document.createElement("canvas");
      record.layerContext = record.layer.getContext("2d");
    }
    if (record.layer.width !== width) record.layer.width = width;
    if (record.layer.height !== height) record.layer.height = height;

    if (!record.bloom) {
      record.bloom = document.createElement("canvas");
      record.bloomContext = record.bloom.getContext("2d");
    }
    const small = record.cssWidth < SMALL_CANVAS_WIDTH;
    record.bloomAlpha = small ? SMALL_BLOOM_ALPHA : BLOOM_ALPHA;
    const bloomScale = small ? SMALL_BLOOM_SCALE : BLOOM_SCALE;
    const bloomWidth = Math.max(1, Math.round(width * bloomScale));
    const bloomHeight = Math.max(1, Math.round(height * bloomScale));
    if (record.bloom.width !== bloomWidth) record.bloom.width = bloomWidth;
    if (record.bloom.height !== bloomHeight) record.bloom.height = bloomHeight;
  };

  const layoutRecord = (record) => {
    const canvas = record.canvas;
    const cssWidth = canvas.clientWidth;
    const cssHeight = canvas.clientHeight;
    if (cssWidth < 1 || cssHeight < 1) return false;

    const dpr = getDpr();
    const bufferWidth = Math.max(1, Math.round(cssWidth * dpr));
    const bufferHeight = Math.max(1, Math.round(cssHeight * dpr));
    const pitch = getPitch(cssWidth);
    const cols = Math.max(1, Math.round(cssWidth / pitch));
    const rows = Math.max(1, Math.round(cssHeight / pitch));

    if (!record.sample || record.cols !== cols || record.rows !== rows) {
      const sample = sampleImage(record.image, cols, rows);
      if (!sample) return false;
      record.sample = sample;
    }

    record.cssWidth = cssWidth;
    record.cssHeight = cssHeight;
    record.dpr = dpr;
    record.cols = cols;
    record.rows = rows;
    record.bufferWidth = bufferWidth;
    record.bufferHeight = bufferHeight;

    const context = canvas.getContext("2d");
    if (!context) return false;
    record.context = context;

    deriveRecord(record);
    ensureLayers(record);
    return true;
  };

  // Draw all dots for a frame. In dark mode the dots go onto a transparent
  // layer; that layer is composited over the background and a downscaled copy
  // is blended back additively as a brightness-driven bloom. Light mode draws
  // ink dots directly on the transparent canvas.
  const drawFrame = (record, timeSeconds, staticMode) => {
    const canvas = record.canvas;
    const context = record.context;
    if (!context || !canvas.isConnected) return;

    const dpr = record.dpr;
    const width = record.bufferWidth;
    const height = record.bufferHeight;
    const dark = record.dark;
    if (canvas.width !== width || canvas.height !== height) return;

    const target =
      dark && record.layerContext
        ? record.layerContext
        : context;

    target.setTransform(1, 0, 0, 1, 0, 0);
    target.globalAlpha = 1;
    target.globalCompositeOperation = "source-over";
    target.clearRect(0, 0, width, height);
    target.fillStyle = dark ? DARK_FILL : LIGHT_FILL;

    const depthSinT = staticMode ? 0 : Math.sin(timeSeconds * DEPTH_SPEED);
    const depthCosT = staticMode ? 1 : Math.cos(timeSeconds * DEPTH_SPEED);
    const wobbleSinT = staticMode ? 0 : Math.sin(timeSeconds * WOBBLE_SPEED);
    const wobbleCosT = staticMode ? 1 : Math.cos(timeSeconds * WOBBLE_SPEED);
    const centerX = record.cssWidth / 2;
    const centerY = record.cssHeight / 2;

    const dotSize = record.dotSize;
    const alphaBase = record.alphaBase;
    const rise = record.rise;
    const lifetime = record.lifetime;
    const invLifetime = record.invLifetime;
    const lifeOffset = record.lifeOffset;
    const zTarget = record.zTarget;
    const offsetX = record.offsetX;
    const offsetY = record.offsetY;
    const depthSin = record.depthSin;
    const depthCos = record.depthCos;
    const wobbleAmp = record.wobbleAmp;
    const wobbleSin = record.wobbleSin;
    const wobbleCos = record.wobbleCos;
    const count = record.count;

    if (!staticMode) {
      timeSeconds = timeSeconds % 3600; // keep modulo math well-conditioned
    }

    for (let i = 0; i < count; i++) {
      const baseSize = dotSize[i];
      if (baseSize === 0) continue;

      let progress = 0.5;
      let lifeAlpha = 1;
      if (!staticMode) {
        const life = lifetime[i];
        const age = (timeSeconds + lifeOffset[i]) % life;
        progress = age * invLifetime[i];
        let fadeIn = progress / FADE_IN_RATIO;
        if (fadeIn > 1) fadeIn = 1;
        let fadeOut = (1 - progress) / FADE_OUT_RATIO;
        if (fadeOut > 1) fadeOut = 1;
        fadeIn = fadeIn * fadeIn * (3 - 2 * fadeIn);
        fadeOut = fadeOut * fadeOut * (3 - 2 * fadeOut);
        lifeAlpha = fadeIn * fadeOut;
        if (lifeAlpha <= 0.01) continue;
      }

      // Depth map: the target z slowly oscillates within +/-10% of itself.
      const depthWave = staticMode
        ? 0
        : depthSinT * depthSin[i] + depthCosT * depthCos[i];
      const z = zTarget[i] * (1 + DEPTH_AMPLITUDE * depthWave);
      const sizeScale = 1 + z * DEPTH_SIZE;
      const persp = 1 + z * DEPTH_PARALLAX;
      const wobble = staticMode ? 0 : wobbleSinT * wobbleSin[i] + wobbleCosT * wobbleCos[i];

      const xCss = centerX + offsetX[i] * persp + wobble * wobbleAmp[i];
      const yCss =
        centerY + offsetY[i] * persp + (staticMode ? 0 : (0.5 - progress) * rise[i]);
      const xDev = xCss * dpr;
      const yDev = yCss * dpr;
      const sizeDev = Math.max(0.6, baseSize * sizeScale * dpr);
      const depthFade = 0.88 + 0.12 * (z * 0.5 + 0.5);

      const alpha = alphaBase[i] * lifeAlpha * depthFade;
      if (alpha <= 0.005) continue;
      // Skip dots that would be sliced by the canvas boundary: outward
      // parallax and rise can push edge dots past the frame, where a clipped
      // square would read as a hard straight line under the feather.
      const half = sizeDev / 2;
      if (xDev - half < 0 || yDev - half < 0 || xDev + half > width || yDev + half > height) {
        continue;
      }
      target.globalAlpha = alpha > 1 ? 1 : alpha;
      target.fillRect(xDev - half, yDev - half, sizeDev, sizeDev);
    }

    target.globalAlpha = 1;
    target.globalCompositeOperation = "source-over";

    if (!dark || target !== record.layerContext) return;

    // Compose onto a transparent canvas: crisp coral dots + additive bloom.
    // Transparent cutouts float over the page, and opaque photos lose their
    // rectangular frame.
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.globalAlpha = 1;
    context.globalCompositeOperation = "source-over";
    context.clearRect(0, 0, width, height);
    context.drawImage(record.layer, 0, 0);

    // Bloom: quarter-res copy blended back with "lighter"; brightness drives it.
    const bloom = record.bloom;
    const bloomContext = record.bloomContext;
    if (bloom && bloomContext) {
      const bloomWidth = bloom.width;
      const bloomHeight = bloom.height;
      bloomContext.setTransform(1, 0, 0, 1, 0, 0);
      bloomContext.globalAlpha = 1;
      bloomContext.globalCompositeOperation = "source-over";
      bloomContext.clearRect(0, 0, bloomWidth, bloomHeight);
      bloomContext.imageSmoothingEnabled = true;
      bloomContext.drawImage(record.layer, 0, 0, width, height, 0, 0, bloomWidth, bloomHeight);

      context.globalCompositeOperation = "lighter";
      context.globalAlpha = record.bloomAlpha || BLOOM_ALPHA;
      context.imageSmoothingEnabled = true;
      context.drawImage(bloom, 0, 0, bloomWidth, bloomHeight, 0, 0, width, height);
      context.globalAlpha = 1;
      context.globalCompositeOperation = "source-over";
    }
  };

  const drawStatic = (record) => {
    if (record.context) drawFrame(record, 0, true);
  };

  const drawAnimated = (record, now) => {
    if (record.context) drawFrame(record, now / 1000, false);
  };

  const anyVisibleRecord = () => {
    let found = false;
    instances.forEach((record) => {
      if (record.canvas.isConnected && record.visible) found = true;
    });
    return found;
  };

  const frame = (now) => {
    rafId = 0;
    if (reducedMotion || document.visibilityState === "hidden") return;
    let anyVisible = false;
    instances.forEach((record) => {
      if (!record.canvas.isConnected || !record.visible || !record.context) return;
      anyVisible = true;
      drawFrame(record, now / 1000, false);
    });
    if (anyVisible) rafId = window.requestAnimationFrame(frame);
  };

  const ensureLoop = () => {
    if (rafId || reducedMotion) return;
    if (document.visibilityState === "hidden") return;
    if (!anyVisibleRecord()) return;
    rafId = window.requestAnimationFrame(frame);
  };

  const pruneInstances = () => {
    instances.forEach((record) => {
      if (record.canvas.isConnected) return;
      if (intersectionObserver) intersectionObserver.unobserve(record.canvas);
      instances.delete(record);
    });
  };

  const refreshAll = (resize) => {
    pruneInstances();
    const currentDpr = getDpr();
    instances.forEach((record) => {
      if (resize) {
        const width = record.canvas.clientWidth;
        const height = record.canvas.clientHeight;
        if (width < 1 || height < 1) return;
        if (
          width === record.cssWidth &&
          height === record.cssHeight &&
          currentDpr === record.dpr
        ) {
          return;
        }
        if (!layoutRecord(record)) return;
      } else {
        deriveRecord(record);
        ensureLayers(record);
      }
      if (reducedMotion || !record.visible) drawStatic(record);
      else drawAnimated(record, performance.now());
    });
    ensureLoop();
  };

  const queueResize = () => {
    if (resizeQueued) return;
    resizeQueued = true;
    window.requestAnimationFrame(() => {
      resizeQueued = false;
      refreshAll(true);
    });
  };

  const startObservers = () => {
    if (!themeObserver && typeof MutationObserver === "function") {
      themeObserver = new MutationObserver(() => refreshAll(false));
      themeObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["data-theme"],
      });
    }
    if (!intersectionObserver && typeof IntersectionObserver === "function") {
      intersectionObserver = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            const record = entry.target.__particleRecord;
            if (!record) return;
            record.visible = entry.isIntersecting;
            if (entry.isIntersecting && !reducedMotion) {
              drawAnimated(record, performance.now());
              ensureLoop();
            } else if (!entry.isIntersecting) {
              // Keep a crisp static frame ready while off-screen.
              drawStatic(record);
            }
          });
        },
        { rootMargin: "80px 0px" }
      );
    }
  };

  const enhanceImage = (image) => {
    if (!image || image.dataset.particleState) return;
    image.dataset.particleState = "pending";

    // The real bitmap is never attached to the DOM, so the browser cannot
    // paint it: it is loaded off-DOM purely to sample the halftone canvas.
    // data-particle-src gives one source; data-particle-srcs picks at random.
    const listedSource = (image.dataset.particleSrc || "").trim();
    const randomSources = (image.dataset.particleSrcs || "")
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean);
    const currentSrc = image.getAttribute("src") || "";
    let source = listedSource;
    if (randomSources.length > 1) {
      source = randomSources[Math.floor(Math.random() * randomSources.length)];
    } else if (!source && randomSources.length === 1) {
      source = randomSources[0];
    }
    if (!source && currentSrc && currentSrc.indexOf("data:") !== 0) source = currentSrc;
    if (!source) {
      delete image.dataset.particleState;
      return;
    }
    const hasExplicitSource = Boolean(listedSource || randomSources.length);

    const loader = new Image();
    loader.decoding = "async";

    const build = () => {
      delete image.dataset.particleState;
      if (!image.isConnected || !loader.naturalWidth) return;

      const rect = image.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) return;

      const canvas = document.createElement("canvas");
      canvas.className = (image.className ? image.className + " " : "") + "particle-image";
      canvas.style.aspectRatio = rect.width + " / " + rect.height;
      if (hasExplicitSource) canvas.dataset.particleSource = source;
      const alt = image.getAttribute("alt") || "";
      if (alt) {
        canvas.setAttribute("role", "img");
        canvas.setAttribute("aria-label", alt);
      } else {
        canvas.setAttribute("aria-hidden", "true");
      }

      const record = {
        canvas,
        image: loader,
        sample: null,
        context: null,
        layer: null,
        layerContext: null,
        bloom: null,
        bloomContext: null,
        cols: 0,
        rows: 0,
        count: 0,
        cssWidth: 0,
        cssHeight: 0,
        dpr: 1,
        bufferWidth: 0,
        bufferHeight: 0,
        visible: false,
        dark: false,
      };

      image.replaceWith(canvas);
      instances.add(record);
      canvas.__particleRecord = record;

      if (!layoutRecord(record)) {
        instances.delete(record);
        delete canvas.__particleRecord;
        if (canvas.isConnected) canvas.replaceWith(image);
        image.removeAttribute("data-particle-image");
        image.src = source;
        return;
      }

      startObservers();
      if (intersectionObserver) {
        intersectionObserver.observe(canvas);
      } else {
        record.visible = true;
      }

      if (reducedMotion || !record.visible) drawStatic(record);
      else drawAnimated(record, performance.now());
      ensureLoop();
    };

    loader.addEventListener(
      "error",
      () => {
        delete image.dataset.particleState;
        image.removeAttribute("data-particle-image");
        image.src = source;
      },
      { once: true }
    );
    loader.src = source;
    if (loader.complete && loader.naturalWidth > 0) {
      build();
    } else {
      loader.addEventListener("load", build, { once: true });
    }
  };

  const handleMotionChange = (event) => {
    reducedMotion = event.matches;
    if (reducedMotion) {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      instances.forEach((record) => {
        if (record.canvas.isConnected && record.context) drawStatic(record);
      });
    } else {
      instances.forEach((record) => {
        if (record.canvas.isConnected && record.visible && record.context) {
          drawAnimated(record, performance.now());
        }
      });
      ensureLoop();
    }
  };

  if (reducedMotionQuery) {
    if (reducedMotionQuery.addEventListener) {
      reducedMotionQuery.addEventListener("change", handleMotionChange);
    } else if (reducedMotionQuery.addListener) {
      reducedMotionQuery.addListener(handleMotionChange);
    }
  }

  const initParticleImages = () => {
    startObservers();
    pruneInstances();
    document.querySelectorAll(SELECTOR).forEach(enhanceImage);
    instances.forEach((record) => {
      if (record.canvas.isConnected && !record.visible && record.context) {
        drawStatic(record);
      }
    });
    ensureLoop();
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
  document.addEventListener("DOMContentLoaded", initParticleImages);
  document.addEventListener("redward:pagechange", initParticleImages);

  if (document.readyState !== "loading") initParticleImages();
})();
