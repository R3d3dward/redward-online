/* redward.online — living particle halftone images.
   Replaces marked <img> elements with a canvas of crisp dots rendered in the
   same style as the music player's particle visualizer: small squares on a
   regular lattice, coral glow in dark mode and near-black ink in light mode.
   Each dot has a slow rise/fade/respawn lifecycle and a gentle depth wave. */

(function () {
  "use strict";

  const DARK_COLOR = [255, 132, 114];
  const LIGHT_COLOR = [11, 11, 12];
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

  // Multi-source photos (data-particle-srcs) cycle through the list
  // automatically: a wave or Voronoi front sweeps across the grid, new image
  // dots fade in while the outgoing image's dots linger and fade out.
  const TRANSITION_INTERVAL = 10; // seconds between transition starts
  const TRANSITION_WAVE_DURATION = 2.4; // seconds
  const TRANSITION_VORONOI_DURATION = 2.6; // seconds
  const TRANSITION_FADE_IN = 0.08; // progress fraction for incoming dots
  const TRANSITION_FADE_OUT = 0.22; // progress fraction for lingering dots
  const TRANSITION_THRESHOLD_MAX = 1 - TRANSITION_FADE_OUT;
  const TRANSITION_SITE_COUNT = 6;
  const TRANSITION_INTERVAL_JITTER = 1.5; // +/- seconds around the interval
  const TRANSITION_PREPARE_LEAD = 2.5; // seconds before a transition to sample the next photo

  const DARK_FILL = "rgb(255, 132, 114)";
  const LIGHT_FILL = "rgb(11, 11, 12)";

  const instances = new Set();
  let themeObserver = null;
  let intersectionObserver = null;
  let resizeQueued = false;
  let rafId = 0;
  let lastDrawTime = 0;

  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
  const isDark = () => document.documentElement.getAttribute("data-theme") === "dark";

  const hash = (value) => {
    const x = Math.sin(value * 127.1 + 311.7) * 43758.5453123;
    return x - Math.floor(x);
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

  // Build all per-dot arrays for one sampled image, theme and canvas size.
  // Split out from the record so a transition can keep outgoing and incoming
  // dot sets side by side on the same grid.
  const deriveArrays = (sample, cols, rows, cssWidth, cssHeight, dark) => {
    const count = cols * rows;
    const darkInk = dark && sample.preferInk;
    const gamma = dark ? DARK_GAMMA : LIGHT_GAMMA;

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

    return {
      dotSize,
      alphaBase,
      rise,
      lifetime,
      invLifetime,
      lifeOffset,
      zTarget,
      offsetX,
      offsetY,
      depthSin,
      depthCos,
      wobbleAmp,
      wobbleSin,
      wobbleCos,
      pitch: basePitch,
    };
  };

  // Build the active dot arrays for the current theme and canvas size, and
  // re-derive the incoming set when a photo transition is in flight.
  const deriveRecord = (record) => {
    const canvas = record.canvas;
    const source = record.sources[record.activeIndex];
    const sample = source && source.sample;
    if (!sample) return;

    const cols = record.cols;
    const rows = record.rows;
    const count = cols * rows;
    const dark = isDark();
    const derived = deriveArrays(
      sample,
      cols,
      rows,
      record.cssWidth,
      record.cssHeight,
      dark
    );
    source.derived = derived;
    record.sample = sample;
    record.derived = derived;
    record.dark = dark;
    record.count = count;
    record.pitch = derived.pitch;
    canvas.dataset.particleCutout = sample.cutout ? "true" : "false";

    if (record.transition) {
      const incomingSource = record.sources[record.transition.toIndex];
      if (incomingSource && incomingSource.sample) {
        const incomingDerived = deriveArrays(
          incomingSource.sample,
          cols,
          rows,
          record.cssWidth,
          record.cssHeight,
          dark
        );
        incomingSource.derived = incomingDerived;
        record.transition.incomingDerived = incomingDerived;
      } else {
        record.transition = null;
      }
    }
  };

  const ensureLayers = (record) => {
    const canvas = record.canvas;
    const width = record.bufferWidth;
    const height = record.bufferHeight;
    if (width !== canvas.width) canvas.width = width;
    if (height !== canvas.height) canvas.height = height;

    if (!record.context) record.context = canvas.getContext("2d");
    if (record.gl) {
      buildGlAttributes(record);
      return;
    }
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

    const source = record.sources[record.activeIndex];
    if (!source || !source.image) return false;
    if (
      !source.sample ||
      source.sampleCols !== cols ||
      source.sampleRows !== rows
    ) {
      const sample = sampleImage(source.image, cols, rows);
      if (!sample) return false;
      source.sample = sample;
      source.sampleCols = cols;
      source.sampleRows = rows;
      source.derived = null;
    }
    // Other sources were sampled for the previous grid; resample lazily.
    for (let i = 0; i < record.sources.length; i++) {
      const entry = record.sources[i];
      if (entry === source) continue;
      entry.sample = null;
      entry.sampleCols = 0;
      entry.sampleRows = 0;
      entry.derived = null;
    }

    record.cssWidth = cssWidth;
    record.cssHeight = cssHeight;
    record.dpr = dpr;
    record.cols = cols;
    record.rows = rows;
    record.bufferWidth = bufferWidth;
    record.bufferHeight = bufferHeight;
    record.transition = null;
    record.nextTransitionAt = 0;
    record.nextSourceIndex = -1;

    const context = canvas.getContext("2d");
    if (!context) return false;
    record.context = context;

    if (!record.glEnabled) {
      record.glEnabled = true;
      ensureRecordGl(record);
    }

    deriveRecord(record);
    ensureLayers(record);
    return true;
  };

  /* ---------- WebGL dot renderer ---------- */

  // The 2D path issues one fillRect + globalAlpha per dot per frame; for dense
  // photos (~20k dots) that is >1M canvas calls per second and pegs a CPU core.
  // When WebGL is available the same motion math runs in a vertex shader and
  // every dot is drawn with one gl.POINTS call into a single shared offscreen
  // WebGL canvas, which is then blitted into each record's 2D canvas. The 2D
  // loop stays as a fallback when WebGL is unavailable or the context is lost.
  const sharedGl = {
    ready: false,
    failed: false,
    canvas: null,
    gl: null,
    particleProgram: null,
    copyProgram: null,
    quadBuffer: null,
    particleLoc: null,
    copyLoc: null,
  };

  const GL_ATTRIBUTES = [
    ["a_offset", 2],
    ["a_size", 1],
    ["a_alpha", 1],
    ["a_rise", 1],
    ["a_lifetime", 1],
    ["a_lifeOffset", 1],
    ["a_z", 1],
    ["a_depth", 2],
    ["a_wobbleAmp", 1],
    ["a_wobble", 2],
    ["a_threshold", 1],
  ];
  const GL_STRIDE_FLOATS = 14;

  const GL_VERTEX_SHADER = [
    "precision highp float;",
    "attribute vec2 a_offset;",
    "attribute float a_size;",
    "attribute float a_alpha;",
    "attribute float a_rise;",
    "attribute float a_lifetime;",
    "attribute float a_lifeOffset;",
    "attribute float a_z;",
    "attribute vec2 a_depth;",
    "attribute float a_wobbleAmp;",
    "attribute vec2 a_wobble;",
    "attribute float a_threshold;",
    "uniform vec2 u_center;",
    "uniform vec2 u_size;",
    "uniform float u_dpr;",
    "uniform float u_time;",
    "uniform float u_static;",
    "uniform float u_depthSpeed;",
    "uniform float u_wobbleSpeed;",
    "uniform float u_depthAmp;",
    "uniform float u_depthSize;",
    "uniform float u_depthParallax;",
    "uniform float u_fadeIn;",
    "uniform float u_fadeOut;",
    "uniform float u_transitionMode;",
    "uniform float u_transitionProgress;",
    "uniform float u_transitionFadeIn;",
    "uniform float u_transitionFadeOut;",
    "varying float v_alpha;",
    "void main() {",
    "  bool animated = u_static < 0.5;",
    "  float progress = 0.5;",
    "  float lifeAlpha = 1.0;",
    "  if (animated) {",
    "    float age = mod(u_time + a_lifeOffset, a_lifetime);",
    "    progress = age / a_lifetime;",
    "    float fadeIn = clamp(progress / u_fadeIn, 0.0, 1.0);",
    "    float fadeOut = clamp((1.0 - progress) / u_fadeOut, 0.0, 1.0);",
    "    fadeIn = fadeIn * fadeIn * (3.0 - 2.0 * fadeIn);",
    "    fadeOut = fadeOut * fadeOut * (3.0 - 2.0 * fadeOut);",
    "    lifeAlpha = fadeIn * fadeOut;",
    "  }",
    "  float depthWave = 0.0;",
    "  float wobble = 0.0;",
    "  if (animated) {",
    "    float depthSinT = sin(u_time * u_depthSpeed);",
    "    float depthCosT = cos(u_time * u_depthSpeed);",
    "    float wobbleSinT = sin(u_time * u_wobbleSpeed);",
    "    float wobbleCosT = cos(u_time * u_wobbleSpeed);",
    "    depthWave = depthSinT * a_depth.x + depthCosT * a_depth.y;",
    "    wobble = wobbleSinT * a_wobble.x + wobbleCosT * a_wobble.y;",
    "  }",
    "  float z = a_z * (1.0 + u_depthAmp * depthWave);",
    "  float sizeScale = 1.0 + z * u_depthSize;",
    "  float persp = 1.0 + z * u_depthParallax;",
    "  float xCss = u_center.x + a_offset.x * persp + wobble * a_wobbleAmp;",
    "  float yCss = u_center.y + a_offset.y * persp + (animated ? (0.5 - progress) * a_rise : 0.0);",
    "  float depthFade = 0.88 + 0.12 * (z * 0.5 + 0.5);",
    "  float transitionAlpha = 1.0;",
    "  if (u_transitionMode > 0.5) {",
    "    float local = u_transitionProgress - a_threshold;",
    "    if (u_transitionMode < 1.5) {",
    "      float outT = clamp(1.0 - local / u_transitionFadeOut, 0.0, 1.0);",
    "      transitionAlpha = outT * outT * (3.0 - 2.0 * outT);",
    "    } else {",
    "      float inT = clamp(local / u_transitionFadeIn, 0.0, 1.0);",
    "      transitionAlpha = inT * inT * (3.0 - 2.0 * inT);",
    "    }",
    "  }",
    "  float alpha = min(1.0, a_alpha * lifeAlpha * depthFade * transitionAlpha);",
    "  float xDev = xCss * u_dpr;",
    "  float yDev = yCss * u_dpr;",
    "  float sizeDev = max(0.6, a_size * sizeScale * u_dpr);",
    "  float halfDev = sizeDev * 0.5;",
    "  float widthDev = u_size.x * u_dpr;",
    "  float heightDev = u_size.y * u_dpr;",
    "  if (alpha <= 0.005 || lifeAlpha <= 0.01 || transitionAlpha <= 0.004 ||",
    "      xDev - halfDev < 0.0 || yDev - halfDev < 0.0 ||",
    "      xDev + halfDev > widthDev || yDev + halfDev > heightDev) {",
    "    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);",
    "    gl_PointSize = 0.0;",
    "    v_alpha = 0.0;",
    "    return;",
    "  }",
    "  gl_Position = vec4((xDev / widthDev) * 2.0 - 1.0, 1.0 - (yDev / heightDev) * 2.0, 0.0, 1.0);",
    "  gl_PointSize = sizeDev;",
    "  v_alpha = alpha;",
    "}",
  ].join("\n");

  const GL_FRAGMENT_SHADER = [
    "precision mediump float;",
    "uniform vec3 u_color;",
    "varying float v_alpha;",
    "void main() {",
    "  gl_FragColor = vec4(u_color, v_alpha);",
    "}",
  ].join("\n");

  const GL_COPY_VERTEX_SHADER = [
    "precision mediump float;",
    "attribute vec2 a_pos;",
    "varying vec2 v_uv;",
    "void main() {",
    "  v_uv = a_pos * 0.5 + 0.5;",
    "  gl_Position = vec4(a_pos, 0.0, 1.0);",
    "}",
  ].join("\n");

  const GL_COPY_FRAGMENT_SHADER = [
    "precision mediump float;",
    "uniform sampler2D u_tex;",
    "uniform float u_alpha;",
    "varying vec2 v_uv;",
    "void main() {",
    "  gl_FragColor = texture2D(u_tex, v_uv) * u_alpha;",
    "}",
  ].join("\n");

  const compileGlShader = (gl, type, source) => {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  };

  const linkGlProgram = (gl, vertexSource, fragmentSource) => {
    const vs = compileGlShader(gl, gl.VERTEX_SHADER, vertexSource);
    const fs = compileGlShader(gl, gl.FRAGMENT_SHADER, fragmentSource);
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      return null;
    }
    const program = gl.createProgram();
    if (!program) {
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      return null;
    }
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      return null;
    }
    return program;
  };

  const createGlTarget = (gl, width, height) => {
    const texture = gl.createTexture();
    const framebuffer = gl.createFramebuffer();
    if (!texture || !framebuffer) return null;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { texture, framebuffer, width, height };
  };

  const ensureGlTarget = (gl, target, width, height) => {
    if (target && target.width === width && target.height === height) return target;
    if (!target) return createGlTarget(gl, width, height);
    gl.bindTexture(gl.TEXTURE_2D, target.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    target.width = width;
    target.height = height;
    return target;
  };

  const initSharedGl = () => {
    if (sharedGl.ready) return true;
    if (sharedGl.failed) return false;
    try {
      const canvas = document.createElement("canvas");
      canvas.width = 1;
      canvas.height = 1;
      const gl =
        canvas.getContext("webgl", {
          alpha: true,
          antialias: false,
          depth: false,
          stencil: false,
          premultipliedAlpha: true,
          preserveDrawingBuffer: false,
          powerPreference: "low-power",
        }) || canvas.getContext("experimental-webgl");
      if (!gl) throw new Error("WebGL unavailable");
      const particleProgram = linkGlProgram(gl, GL_VERTEX_SHADER, GL_FRAGMENT_SHADER);
      const copyProgram = linkGlProgram(gl, GL_COPY_VERTEX_SHADER, GL_COPY_FRAGMENT_SHADER);
      if (!particleProgram || !copyProgram) throw new Error("WebGL programs failed");
      const quadBuffer = gl.createBuffer();
      if (!quadBuffer) throw new Error("WebGL buffer failed");
      gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
        gl.STATIC_DRAW
      );
      const particleLoc = {};
      GL_ATTRIBUTES.forEach(([name]) => {
        particleLoc[name] = gl.getAttribLocation(particleProgram, name);
      });
      [
        "u_center",
        "u_size",
        "u_dpr",
        "u_time",
        "u_static",
        "u_depthSpeed",
        "u_wobbleSpeed",
        "u_depthAmp",
        "u_depthSize",
        "u_depthParallax",
        "u_fadeIn",
        "u_fadeOut",
        "u_transitionMode",
        "u_transitionProgress",
        "u_transitionFadeIn",
        "u_transitionFadeOut",
        "u_color",
      ].forEach((name) => {
        particleLoc[name] = gl.getUniformLocation(particleProgram, name);
      });
      sharedGl.canvas = canvas;
      sharedGl.gl = gl;
      sharedGl.particleProgram = particleProgram;
      sharedGl.copyProgram = copyProgram;
      sharedGl.quadBuffer = quadBuffer;
      sharedGl.particleLoc = particleLoc;
      sharedGl.copyLoc = {
        a_pos: gl.getAttribLocation(copyProgram, "a_pos"),
        u_tex: gl.getUniformLocation(copyProgram, "u_tex"),
        u_alpha: gl.getUniformLocation(copyProgram, "u_alpha"),
      };
      sharedGl.ready = true;
      canvas.addEventListener(
        "webglcontextlost",
        (event) => {
          event.preventDefault();
          sharedGl.ready = false;
          sharedGl.failed = true;
          sharedGl.gl = null;
          instances.forEach((record) => {
            record.gl = null;
          });
        },
        false
      );
      return true;
    } catch (error) {
      sharedGl.failed = true;
      return false;
    }
  };

  const ensureRecordGl = (record) => {
    if (record.gl) return true;
    if (!initSharedGl()) return false;
    const buffer = sharedGl.gl.createBuffer();
    if (!buffer) return false;
    record.gl = {
      buffer,
      count: 0,
      incomingBuffer: null,
      incomingCount: 0,
      layer: null,
      bloom: null,
      bloomAlpha: BLOOM_ALPHA,
    };
    return true;
  };

  const buildGlAttributesFor = (gl, buffer, derived, count, thresholds) => {
    const dotSize = derived.dotSize;
    let visible = 0;
    for (let i = 0; i < count; i++) {
      if (dotSize[i] > 0) visible++;
    }
    const data = new Float32Array(visible * GL_STRIDE_FLOATS);
    let o = 0;
    for (let i = 0; i < count; i++) {
      const size = dotSize[i];
      if (size <= 0) continue;
      data[o++] = derived.offsetX[i];
      data[o++] = derived.offsetY[i];
      data[o++] = size;
      data[o++] = derived.alphaBase[i];
      data[o++] = derived.rise[i];
      data[o++] = derived.lifetime[i];
      data[o++] = derived.lifeOffset[i];
      data[o++] = derived.zTarget[i];
      data[o++] = derived.depthSin[i];
      data[o++] = derived.depthCos[i];
      data[o++] = derived.wobbleAmp[i];
      data[o++] = derived.wobbleSin[i];
      data[o++] = derived.wobbleCos[i];
      data[o++] = thresholds ? thresholds[i] : 0;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    return visible;
  };

  const buildGlAttributes = (record) => {
    const glData = record.gl;
    if (!glData || !record.derived) return;
    const gl = sharedGl.gl;
    if (!gl) return;
    const transition = record.transition;
    const thresholds = transition ? transition.thresholds : null;
    glData.count = buildGlAttributesFor(
      gl,
      glData.buffer,
      record.derived,
      record.count,
      thresholds
    );
    if (transition && transition.incomingDerived) {
      if (!glData.incomingBuffer) {
        glData.incomingBuffer = gl.createBuffer();
      }
      if (glData.incomingBuffer) {
        glData.incomingCount = buildGlAttributesFor(
          gl,
          glData.incomingBuffer,
          transition.incomingDerived,
          record.count,
          thresholds
        );
      } else {
        glData.incomingCount = 0;
      }
    } else {
      glData.incomingCount = 0;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
  };

  const drawFrameGl = (record, timeSeconds, staticMode, phase) => {
    const canvas = record.canvas;
    const context = record.context;
    const glData = record.gl;
    const gl = sharedGl.gl;
    if (!context) return;
    const hasActive = Boolean(glData && glData.count > 0);
    const hasIncoming = Boolean(
      phase && glData && glData.incomingBuffer && glData.incomingCount > 0
    );
    if (
      !glData ||
      !gl ||
      (!hasActive && !hasIncoming) ||
      (gl.isContextLost && gl.isContextLost())
    ) {
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }

    const width = canvas.width;
    const height = canvas.height;
    if (width !== record.bufferWidth || height !== record.bufferHeight) return;

    const sharedCanvas = sharedGl.canvas;
    if (sharedCanvas.width < width || sharedCanvas.height < height) {
      sharedCanvas.width = Math.max(sharedCanvas.width, width);
      sharedCanvas.height = Math.max(sharedCanvas.height, height);
    }

    const dark = record.dark;
    if (dark) {
      const layer = ensureGlTarget(gl, glData.layer, width, height);
      if (!layer) return;
      glData.layer = layer;
      const small = record.cssWidth < SMALL_CANVAS_WIDTH;
      const scale = small ? SMALL_BLOOM_SCALE : BLOOM_SCALE;
      glData.bloomAlpha = small ? SMALL_BLOOM_ALPHA : BLOOM_ALPHA;
      const bloomWidth = Math.max(1, Math.round(width * scale));
      const bloomHeight = Math.max(1, Math.round(height * scale));
      const bloom = ensureGlTarget(gl, glData.bloom, bloomWidth, bloomHeight);
      if (!bloom) return;
      glData.bloom = bloom;
    }

    const transitionProgress = phase ? phase.progress : 0;
    const outgoingMode = phase ? 1 : 0;
    const drawPoints = (buffer, count, mode, progress) => {
      if (!count) return;
      const loc = sharedGl.particleLoc;
      gl.useProgram(sharedGl.particleProgram);
      gl.uniform2f(loc.u_center, record.cssWidth / 2, record.cssHeight / 2);
      gl.uniform2f(loc.u_size, record.cssWidth, record.cssHeight);
      gl.uniform1f(loc.u_dpr, record.dpr);
      gl.uniform1f(loc.u_time, staticMode ? 0 : timeSeconds % 3600);
      gl.uniform1f(loc.u_static, staticMode ? 1 : 0);
      gl.uniform1f(loc.u_depthSpeed, DEPTH_SPEED);
      gl.uniform1f(loc.u_wobbleSpeed, WOBBLE_SPEED);
      gl.uniform1f(loc.u_depthAmp, DEPTH_AMPLITUDE);
      gl.uniform1f(loc.u_depthSize, DEPTH_SIZE);
      gl.uniform1f(loc.u_depthParallax, DEPTH_PARALLAX);
      gl.uniform1f(loc.u_fadeIn, FADE_IN_RATIO);
      gl.uniform1f(loc.u_fadeOut, FADE_OUT_RATIO);
      gl.uniform1f(loc.u_transitionMode, mode);
      gl.uniform1f(loc.u_transitionProgress, progress);
      gl.uniform1f(loc.u_transitionFadeIn, TRANSITION_FADE_IN);
      gl.uniform1f(loc.u_transitionFadeOut, TRANSITION_FADE_OUT);
      if (dark) gl.uniform3f(loc.u_color, 255 / 255, 132 / 255, 114 / 255);
      else gl.uniform3f(loc.u_color, 11 / 255, 11 / 255, 12 / 255);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      let offset = 0;
      for (let i = 0; i < GL_ATTRIBUTES.length; i++) {
        const attrLoc = loc[GL_ATTRIBUTES[i][0]];
        const size = GL_ATTRIBUTES[i][1];
        if (attrLoc >= 0) {
          gl.enableVertexAttribArray(attrLoc);
          gl.vertexAttribPointer(
            attrLoc,
            size,
            gl.FLOAT,
            false,
            GL_STRIDE_FLOATS * 4,
            offset * 4
          );
        }
        offset += size;
      }
      gl.drawArrays(gl.POINTS, 0, count);
      for (let i = 0; i < GL_ATTRIBUTES.length; i++) {
        const attrLoc = loc[GL_ATTRIBUTES[i][0]];
        if (attrLoc >= 0) gl.disableVertexAttribArray(attrLoc);
      }
    };
    const drawPointSets = () => {
      drawPoints(glData.buffer, glData.count, outgoingMode, transitionProgress);
      if (hasIncoming) {
        drawPoints(
          glData.incomingBuffer,
          glData.incomingCount,
          2,
          transitionProgress
        );
      }
    };

    const blit = (texture, alpha, destination, viewportWidth, viewportHeight, additive) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, destination);
      gl.viewport(0, 0, viewportWidth, viewportHeight);
      if (additive) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
      } else {
        gl.disable(gl.BLEND);
      }
      gl.useProgram(sharedGl.copyProgram);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.uniform1i(sharedGl.copyLoc.u_tex, 0);
      gl.uniform1f(sharedGl.copyLoc.u_alpha, alpha);
      const posLoc = sharedGl.copyLoc.a_pos;
      gl.bindBuffer(gl.ARRAY_BUFFER, sharedGl.quadBuffer);
      gl.enableVertexAttribArray(posLoc);
      gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.disableVertexAttribArray(posLoc);
    };

    if (dark) {
      // Dots go onto the transparent layer; its quarter-res copy is blended
      // back additively as a brightness-driven bloom, matching the 2D path.
      gl.bindFramebuffer(gl.FRAMEBUFFER, glData.layer.framebuffer);
      gl.viewport(0, 0, width, height);
      gl.disable(gl.BLEND);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      drawPointSets();

      blit(
        glData.layer.texture,
        1,
        glData.bloom.framebuffer,
        glData.bloom.width,
        glData.bloom.height,
        false
      );

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, width, height);
      gl.disable(gl.BLEND);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      blit(glData.layer.texture, 1, null, width, height, false);
      blit(glData.bloom.texture, glData.bloomAlpha, null, width, height, true);
      gl.disable(gl.BLEND);
    } else {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, width, height);
      gl.disable(gl.BLEND);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      drawPointSets();
    }

    // Present the shared GL canvas region on the record's 2D canvas.
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.globalAlpha = 1;
    context.globalCompositeOperation = "source-over";
    context.clearRect(0, 0, width, height);
    const sourceY = sharedCanvas.height - height;
    context.drawImage(sharedCanvas, 0, sourceY, width, height, 0, 0, width, height);
  };

  // Draw one sampled dot set (the active photo, or one side of a transition)
  // onto a 2D context. `mode` is 0 for a normal frame, 1 for outgoing dots and
  // 2 for incoming dots during a transition.
  const drawDots2D = (
    target,
    record,
    derived,
    timeSeconds,
    staticMode,
    mode,
    transitionProgress,
    thresholds,
    depthSinT,
    depthCosT,
    wobbleSinT,
    wobbleCosT
  ) => {
    if (!derived) return;
    const dpr = record.dpr;
    const width = record.bufferWidth;
    const height = record.bufferHeight;
    const centerX = record.cssWidth / 2;
    const centerY = record.cssHeight / 2;
    const count = record.cols * record.rows;
    const {
      dotSize,
      alphaBase,
      rise,
      lifetime,
      invLifetime,
      lifeOffset,
      zTarget,
      offsetX,
      offsetY,
      depthSin,
      depthCos,
      wobbleAmp,
      wobbleSin,
      wobbleCos,
    } = derived;

    for (let i = 0; i < count; i++) {
      const baseSize = dotSize[i];
      if (baseSize === 0) continue;

      let transitionAlpha = 1;
      if (mode) {
        const local = transitionProgress - thresholds[i];
        if (mode === 1) {
          let outT = 1 - local / TRANSITION_FADE_OUT;
          if (outT <= 0) continue;
          if (outT > 1) outT = 1;
          transitionAlpha = outT * outT * (3 - 2 * outT);
        } else {
          let inT = local / TRANSITION_FADE_IN;
          if (inT <= 0) continue;
          if (inT > 1) inT = 1;
          transitionAlpha = inT * inT * (3 - 2 * inT);
        }
        if (transitionAlpha <= 0.004) continue;
      }

      let lifeProgress = 0.5;
      let lifeAlpha = 1;
      if (!staticMode) {
        const life = lifetime[i];
        const age = (timeSeconds + lifeOffset[i]) % life;
        lifeProgress = age * invLifetime[i];
        let fadeIn = lifeProgress / FADE_IN_RATIO;
        if (fadeIn > 1) fadeIn = 1;
        let fadeOut = (1 - lifeProgress) / FADE_OUT_RATIO;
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
        centerY + offsetY[i] * persp + (staticMode ? 0 : (0.5 - lifeProgress) * rise[i]);
      const xDev = xCss * dpr;
      const yDev = yCss * dpr;
      const sizeDev = Math.max(0.6, baseSize * sizeScale * dpr);
      const depthFade = 0.88 + 0.12 * (z * 0.5 + 0.5);

      const alpha = alphaBase[i] * lifeAlpha * depthFade * transitionAlpha;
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
  };

  // Draw all dots for a frame. In dark mode the dots go onto a transparent
  // layer; that layer is composited over the background and a downscaled copy
  // is blended back additively as a brightness-driven bloom. Light mode draws
  // ink dots directly on the transparent canvas.
  const drawFrame = (record, timeSeconds, staticMode) => {
    const phase = staticMode ? null : getTransitionPhase(record, timeSeconds);
    if (record.gl && sharedGl.ready) {
      drawFrameGl(record, timeSeconds, staticMode, phase);
      return;
    }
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

    if (!staticMode) {
      timeSeconds = timeSeconds % 3600; // keep modulo math well-conditioned
    }

    if (phase && record.transition && record.transition.incomingDerived) {
      drawDots2D(
        target,
        record,
        record.derived,
        timeSeconds,
        false,
        1,
        phase.progress,
        phase.thresholds,
        depthSinT,
        depthCosT,
        wobbleSinT,
        wobbleCosT
      );
      drawDots2D(
        target,
        record,
        record.transition.incomingDerived,
        timeSeconds,
        false,
        2,
        phase.progress,
        phase.thresholds,
        depthSinT,
        depthCosT,
        wobbleSinT,
        wobbleCosT
      );
    } else {
      drawDots2D(
        target,
        record,
        record.derived,
        timeSeconds,
        staticMode,
        0,
        0,
        null,
        depthSinT,
        depthCosT,
        wobbleSinT,
        wobbleCosT
      );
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

  // ---------- multi-source photo transitions ----------

  const transitionDelay = () =>
    TRANSITION_INTERVAL + (Math.random() * 2 - 1) * TRANSITION_INTERVAL_JITTER;

  // Precompute the per-cell front threshold on the shared dot lattice: a wave
  // sweeping across the photo, or the nearest of several Voronoi sites with
  // staggered start delays. Thresholds are capped at TRANSITION_THRESHOLD_MAX
  // so the outgoing dots finish fading before progress reaches 1.
  const buildTransitionThresholds = (record, pattern) => {
    const cols = record.cols;
    const rows = record.rows;
    const count = cols * rows;
    const raw = new Float32Array(count);
    const colSpan = Math.max(1, cols - 1);
    const rowSpan = Math.max(1, rows - 1);
    let minRaw = Infinity;
    let maxRaw = -Infinity;

    if (pattern === "voronoi") {
      const prng = createRandom(
        (record.seed ^ Math.imul(record.transitionCount + 1, 0x9e3779b1)) >>> 0
      );
      const siteCount = TRANSITION_SITE_COUNT;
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
          x: prng(),
          y: prng(),
          delay: ((delays[i] + prng() * 0.7) / siteCount) * 0.7,
        });
      }
      const aspect = rows / cols;
      for (let row = 0; row < rows; row++) {
        const v = row / rowSpan;
        for (let col = 0; col < cols; col++) {
          const u = col / colSpan;
          let best = Infinity;
          let nearest = sites[0];
          for (let s = 0; s < sites.length; s++) {
            const site = sites[s];
            const dx = u - site.x;
            const dy = (v - site.y) * aspect;
            const distance = dx * dx + dy * dy;
            if (distance < best) {
              best = distance;
              nearest = site;
            }
          }
          const value = nearest.delay + Math.sqrt(best) * 0.3;
          const index = row * cols + col;
          raw[index] = value;
          if (value < minRaw) minRaw = value;
          if (value > maxRaw) maxRaw = value;
        }
      }
    } else {
      const seedPhase = hash(record.transitionCount * 12.713 + 4.37) * TAU;
      const direction = record.transitionCount % 2 === 0 ? 1 : -1;
      for (let row = 0; row < rows; row++) {
        const v = row / rowSpan;
        for (let col = 0; col < cols; col++) {
          const u = col / colSpan;
          const uu = direction > 0 ? u : 1 - u;
          const value =
            uu * 0.82 +
            v * 0.18 +
            0.1 * Math.sin(v * 6.2 + seedPhase) +
            0.065 * Math.sin(uu * 9.6 - v * 3.7 + seedPhase * 1.9);
          const index = row * cols + col;
          raw[index] = value;
          if (value < minRaw) minRaw = value;
          if (value > maxRaw) maxRaw = value;
        }
      }
    }

    const inv = maxRaw - minRaw > 1e-6 ? 1 / (maxRaw - minRaw) : 0;
    const thresholds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const normalized = (raw[i] - minRaw) * inv;
      const jitter = (hash(i * 1.37 + (record.transitionCount + 1) * 5.17) - 0.5) * 0.08;
      thresholds[i] = clamp(
        (normalized * 0.94 + 0.03 + jitter) * TRANSITION_THRESHOLD_MAX,
        0,
        TRANSITION_THRESHOLD_MAX
      );
    }
    return thresholds;
  };

  const ensureSourceSample = (record, index) => {
    const entry = record.sources[index];
    if (!entry || !entry.image) return false;
    if (
      entry.sample &&
      entry.sampleCols === record.cols &&
      entry.sampleRows === record.rows
    ) {
      return true;
    }
    const sample = sampleImage(entry.image, record.cols, record.rows);
    if (!sample) return false;
    entry.sample = sample;
    entry.sampleCols = record.cols;
    entry.sampleRows = record.rows;
    entry.derived = null;
    return true;
  };

  const chooseNextSourceIndex = (record) => {
    const pool = [];
    for (let i = 0; i < record.sources.length; i++) {
      if (i !== record.activeIndex && record.sources[i].image) pool.push(i);
    }
    if (!pool.length) return -1;
    return pool[Math.floor(Math.random() * pool.length)];
  };

  const prepareNextSource = (record) => {
    let index = record.nextSourceIndex;
    if (index < 0 || index === record.activeIndex || !record.sources[index]) {
      index = chooseNextSourceIndex(record);
      record.nextSourceIndex = index;
    }
    if (index >= 0) ensureSourceSample(record, index);
  };

  const beginTransition = (record, nowSeconds) => {
    if (record.sources.length < 2) return;
    let nextIndex = record.nextSourceIndex;
    if (nextIndex < 0 || nextIndex === record.activeIndex || !record.sources[nextIndex]) {
      nextIndex = chooseNextSourceIndex(record);
    }
    if (nextIndex < 0 || !ensureSourceSample(record, nextIndex)) {
      record.nextSourceIndex = -1;
      record.nextTransitionAt = nowSeconds + transitionDelay();
      return;
    }
    record.nextSourceIndex = -1;
    const pattern = record.transitionCount % 2 === 0 ? "wave" : "voronoi";
    const duration =
      pattern === "voronoi" ? TRANSITION_VORONOI_DURATION : TRANSITION_WAVE_DURATION;
    const thresholds = buildTransitionThresholds(record, pattern);
    const entry = record.sources[nextIndex];
    // Derive against the current geometry and theme: a prepped preview may
    // have been built for the other theme.
    const incomingDerived = deriveArrays(
      entry.sample,
      record.cols,
      record.rows,
      record.cssWidth,
      record.cssHeight,
      isDark()
    );
    entry.derived = incomingDerived;
    record.transition = {
      fromIndex: record.activeIndex,
      toIndex: nextIndex,
      pattern,
      startTime: nowSeconds,
      duration,
      thresholds,
      incomingDerived,
    };
    record.transitionCount += 1;
    if (record.gl && sharedGl.ready) buildGlAttributes(record);
  };

  const finishTransition = (record, nowSeconds) => {
    const transition = record.transition;
    if (!transition) return;
    const previous = record.sources[record.activeIndex];
    const source = record.sources[transition.toIndex];
    record.transition = null;
    record.activeIndex = transition.toIndex;
    record.nextSourceIndex = -1;
    if (source) {
      source.derived = source.derived || transition.incomingDerived;
      record.sample = source.sample;
      record.derived = source.derived;
      record.canvas.dataset.particleCutout =
        source.sample && source.sample.cutout ? "true" : "false";
    }
    if (previous && previous !== source) previous.derived = null;
    if (record.gl) {
      const gl = sharedGl.gl;
      if (gl && record.gl.incomingBuffer && record.gl.incomingCount > 0) {
        if (record.gl.buffer) gl.deleteBuffer(record.gl.buffer);
        record.gl.buffer = record.gl.incomingBuffer;
        record.gl.count = record.gl.incomingCount;
      } else {
        if (gl && record.gl.incomingBuffer) gl.deleteBuffer(record.gl.incomingBuffer);
        record.gl.incomingBuffer = null;
        record.gl.incomingCount = 0;
        // Rebuild in case the incoming set has no visible dots (e.g. a
        // uniform white photo in light mode) and the old buffer held the
        // outgoing dots.
        if (gl) buildGlAttributes(record);
      }
      record.gl.incomingBuffer = null;
      record.gl.incomingCount = 0;
    }
    record.nextTransitionAt = nowSeconds + transitionDelay();
  };

  const cancelTransition = (record) => {
    if (!record.transition) return;
    record.transition = null;
    record.nextSourceIndex = -1;
    if (record.gl) record.gl.incomingCount = 0;
  };

  const updateTransition = (record, nowSeconds) => {
    if (record.sources.length < 2) return;
    if (record.transition) {
      if (nowSeconds - record.transition.startTime >= record.transition.duration) {
        finishTransition(record, nowSeconds);
      }
      return;
    }
    if (!record.nextTransitionAt) {
      record.nextTransitionAt = nowSeconds + transitionDelay();
      return;
    }
    if (nowSeconds >= record.nextTransitionAt) {
      beginTransition(record, nowSeconds);
      return;
    }
    if (nowSeconds >= record.nextTransitionAt - TRANSITION_PREPARE_LEAD) {
      prepareNextSource(record);
    }
  };

  const getTransitionPhase = (record, timeSeconds) => {
    const transition = record.transition;
    if (!transition || !transition.incomingDerived) return null;
    let progress = (timeSeconds - transition.startTime) / transition.duration;
    if (!isFinite(progress) || progress < 0) progress = 0;
    return { thresholds: transition.thresholds, progress };
  };

  const anyVisibleRecord = () => {
    let found = false;
    instances.forEach((record) => {
      if (record.canvas.isConnected && record.visible) found = true;
    });
    return found;
  };

  // Cap rendering at ~60 fps so 120/144 Hz displays don't run the particle
  // loop (and the shared WebGL blit) at double the necessary rate.
  const FRAME_INTERVAL_MS = 12;

  const frame = (now) => {
    rafId = 0;
    if (reducedMotion || document.visibilityState === "hidden") return;
    if (lastDrawTime && now - lastDrawTime < FRAME_INTERVAL_MS) {
      rafId = window.requestAnimationFrame(frame);
      return;
    }
    lastDrawTime = now;
    let anyVisible = false;
    const nowSeconds = now / 1000;
    instances.forEach((record) => {
      if (!record.canvas.isConnected || !record.visible || !record.context) return;
      anyVisible = true;
      updateTransition(record, nowSeconds);
      drawFrame(record, nowSeconds, false);
    });
    if (anyVisible) {
      rafId = window.requestAnimationFrame(frame);
    } else {
      lastDrawTime = 0;
    }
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

  // Load the remaining photos in a multi-source image off-DOM so the canvas
  // can cycle through them. They join the record as they arrive; failures are
  // silently skipped.
  const loadRemainingSources = (record, candidates, activeSrc) => {
    candidates.forEach((src) => {
      if (src === activeSrc) return;
      if (record.sources.some((entry) => entry.src === src)) return;
      const loader = new Image();
      loader.decoding = "async";
      const accept = () => {
        if (!loader.naturalWidth) return;
        if (!record.canvas.isConnected) return;
        if (record.sources.some((entry) => entry.src === src)) return;
        record.sources.push({
          src,
          image: loader,
          sample: null,
          sampleCols: 0,
          sampleRows: 0,
          derived: null,
        });
        ensureLoop();
      };
      loader.addEventListener("load", accept, { once: true });
      loader.addEventListener("error", () => {}, { once: true });
      loader.src = src;
    });
  };

  const enhanceImage = (image) => {
    if (!image || image.dataset.particleState) return;
    image.dataset.particleState = "pending";

    // The real bitmap is never attached to the DOM, so the browser cannot
    // paint it: it is loaded off-DOM purely to sample the halftone canvas.
    // data-particle-src gives one source; data-particle-srcs holds a rotation
    // of sources that the canvas cycles through with particle transitions.
    const listedSource = (image.dataset.particleSrc || "").trim();
    const randomSources = [];
    (image.dataset.particleSrcs || "")
      .split(",")
      .forEach((value) => {
        const trimmed = value.trim();
        if (trimmed && randomSources.indexOf(trimmed) === -1) {
          randomSources.push(trimmed);
        }
      });
    const currentSrc = image.getAttribute("src") || "";
    const candidateSources = [];
    if (randomSources.length > 1) {
      randomSources.forEach((src) => candidateSources.push(src));
      if (listedSource && candidateSources.indexOf(listedSource) === -1) {
        candidateSources.push(listedSource);
      }
    } else if (randomSources.length === 1) {
      candidateSources.push(randomSources[0]);
    } else if (listedSource) {
      candidateSources.push(listedSource);
    }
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
    if (candidateSources.indexOf(source) === -1) candidateSources.push(source);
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

      const firstSource = {
        src: source,
        image: loader,
        sample: null,
        sampleCols: 0,
        sampleRows: 0,
        derived: null,
      };
      const record = {
        canvas,
        sources: [firstSource],
        activeIndex: 0,
        derived: null,
        sample: null,
        transition: null,
        nextTransitionAt: 0,
        nextSourceIndex: -1,
        transitionCount: 0,
        seed: Math.floor(Math.random() * 0xffffffff) >>> 0,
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
        gl: null,
        glEnabled: false,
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

      if (candidateSources.length > 1) {
        loadRemainingSources(record, candidateSources, source);
      }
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
        cancelTransition(record);
        if (record.canvas.isConnected && record.context) drawStatic(record);
      });
    } else {
      instances.forEach((record) => {
        record.nextTransitionAt = 0;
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
