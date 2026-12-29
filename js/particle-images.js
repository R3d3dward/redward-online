/* redward.online — particle halftone images.
   Replaces marked <img> elements with a canvas of crisp dots rendered in the
   same style as the music player's particle visualizer: small squares on a
   regular lattice, coral in dark mode and near-black in light mode. */

(function () {
  "use strict";

  const DARK_COLOR = [255, 132, 114];
  const LIGHT_COLOR = [10, 14, 20];
  const SELECTOR = "img[data-particle-image]";

  // Tuning knobs:
  // TARGET_COLUMNS sets how many dots span a large image's width.
  // MIN_PITCH / MAX_PITCH bound the dot spacing (CSS px); small portraits get
  // a denser lattice so faces stay recognizable.
  // DOT_MIN_RATIO / DOT_MAX_RATIO scale dot size relative to the pitch.
  // MIN_DOT / MAX_DOT_FLOOR keep dots visible on small avatars.
  // ALPHA_FLOOR / ALPHA_GAIN shape dot opacity against tone.
  // CONTRAST_LOW / CONTRAST_HIGH are the percentile levels used to stretch
  // each photo's luminance range before mapping it to dots.
  // SHARPEN adds an unsharp pass over the sampled luminance grid so eyes and
  // edges survive downsampling into dots.
  // DARK_GAMMA / LIGHT_GAMMA suppress midtone background dots: dark mode glows
  // where the photo is light, light mode prints ink where the photo is dark.
  // TRANSPARENT_CUTOFF skips cells that are see-through (e.g. cutout PNG/WebP).
  const TARGET_COLUMNS = 100;
  const MIN_PITCH = 1.8;
  const MAX_PITCH = 4.0;
  const DOT_MIN_RATIO = 0.16;
  const DOT_MAX_RATIO = 0.66;
  const MIN_DOT = 0.5;
  const MAX_DOT_FLOOR = 1.6;
  const ALPHA_FLOOR = 0.07;
  const ALPHA_GAIN = 0.92;
  const CONTRAST_LOW = 0.03;
  const CONTRAST_HIGH = 0.97;
  const SHARPEN = 0.7;
  const DARK_GAMMA = 2.1;
  const LIGHT_GAMMA = 2.1;
  const TRANSPARENT_CUTOFF = 0.08;
  const EDGE_ALPHA_POWER = 0.6;
  const GAMMA_SIZE = 0.9;
  const GAMMA_ALPHA = 1.0;
  // Backlit photos (dark subject against a bright background) read better in
  // dark mode when the dots follow the subject instead of the background.
  const BACKLIT_THRESHOLD = 0.16;

  const instances = new Set();
  let themeObserver = null;
  let resizeQueued = false;

  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
  const isDark = () => document.documentElement.getAttribute("data-theme") === "dark";

  const getPitch = (cssWidth) => clamp(cssWidth / TARGET_COLUMNS, MIN_PITCH, MAX_PITCH);

  const sampleImage = (image, cols, rows) => {
    const naturalWidth = image.naturalWidth || image.width;
    const naturalHeight = image.naturalHeight || image.height;
    if (!naturalWidth || !naturalHeight) return null;

    // Cover-crop the source to the canvas aspect (matches object-fit: cover).
    const targetAspect = cols / rows;
    let sourceX = 0;
    let sourceY = 0;
    let sourceWidth = naturalWidth;
    let sourceHeight = naturalHeight;
    if (naturalWidth / naturalHeight > targetAspect) {
      sourceWidth = naturalHeight * targetAspect;
      sourceX = (naturalWidth - sourceWidth) / 2;
    } else {
      sourceHeight = naturalWidth / targetAspect;
      sourceY = (naturalHeight - sourceHeight) / 2;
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
      sourceX,
      sourceY,
      sourceWidth,
      sourceHeight,
      0,
      0,
      cols,
      rows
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
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const index = row * cols + col;
        if (alpha[index] <= 0.5) continue;
        const xRatio = (col + 0.5) / cols;
        const yRatio = (row + 0.5) / rows;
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

    return { tone, alpha, preferInk };
  };

  const renderCanvas = (record) => {
    const canvas = record.canvas;
    if (!canvas.isConnected) return;
    const cssWidth = canvas.clientWidth;
    const cssHeight = canvas.clientHeight;
    if (cssWidth < 1 || cssHeight < 1) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const bufferWidth = Math.max(1, Math.round(cssWidth * dpr));
    const bufferHeight = Math.max(1, Math.round(cssHeight * dpr));

    const pitch = getPitch(cssWidth);
    const cols = Math.max(1, Math.round(cssWidth / pitch));
    const rows = Math.max(1, Math.round(cssHeight / pitch));
    if (!record.sample || record.cols !== cols || record.rows !== rows) {
      const sample = sampleImage(record.image, cols, rows);
      if (!sample) return;
      record.sample = sample;
      record.cols = cols;
      record.rows = rows;
    }

    if (canvas.width !== bufferWidth) canvas.width = bufferWidth;
    if (canvas.height !== bufferHeight) canvas.height = bufferHeight;

    const context = canvas.getContext("2d");
    if (!context) return;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.globalCompositeOperation = "source-over";
    context.clearRect(0, 0, bufferWidth, bufferHeight);

    const dark = isDark();
    const color = dark ? DARK_COLOR : LIGHT_COLOR;
    const colorPrefix = "rgba(" + color[0] + ", " + color[1] + ", " + color[2] + ", ";
    const gamma = dark ? DARK_GAMMA : LIGHT_GAMMA;

    const pitchX = cssWidth / cols;
    const pitchY = cssHeight / rows;
    const basePitch = Math.min(pitchX, pitchY);
    const minDot = Math.max(MIN_DOT, basePitch * DOT_MIN_RATIO);
    const maxDot = Math.max(MAX_DOT_FLOOR, basePitch * DOT_MAX_RATIO);
    const maxSizeCss = basePitch * 0.92;

    const { tone, alpha, preferInk } = record.sample;
    const darkInk = dark && preferInk;
    const maxDeviceSize = Math.max(1, Math.floor(basePitch * dpr * 0.86));

    for (let row = 0; row < rows; row++) {
      const centerY = (row + 0.5) * pitchY * dpr;
      for (let col = 0; col < cols; col++) {
        const index = row * cols + col;
        const cellAlpha = alpha[index];
        if (cellAlpha < TRANSPARENT_CUTOFF) continue;

        const sourceTone = tone[index];
        // Dark mode: bright areas glow as dots (or the dark subject glows for
        // backlit photos). Light mode: dark areas print as ink dots. The gamma
        // keeps midtone backgrounds from filling in.
        const mapped = dark && !darkInk ? sourceTone : 1 - sourceTone;
        const shapedTone = Math.pow(mapped, gamma);
        if (shapedTone < 0.03) continue;

        const sizeFactor = Math.pow(shapedTone, GAMMA_SIZE);
        const dotCss = clamp(
          minDot + (maxDot - minDot) * sizeFactor,
          minDot,
          maxSizeCss
        );
        let size = Math.max(1, Math.round(dotCss * dpr));
        if (size > maxDeviceSize) size = maxDeviceSize;
        const centerX = (col + 0.5) * pitchX * dpr;
        const x = Math.round(centerX - size / 2);
        const y = Math.round(centerY - size / 2);
        const alphaValue =
          clamp(ALPHA_FLOOR + ALPHA_GAIN * Math.pow(shapedTone, GAMMA_ALPHA), 0, 1) *
          Math.pow(cellAlpha, EDGE_ALPHA_POWER);

        context.fillStyle = colorPrefix + alphaValue.toFixed(3) + ")";
        context.fillRect(x, y, size, size);
      }
    }

    record.renderedWidth = cssWidth;
    record.renderedHeight = cssHeight;
  };

  const refreshAll = (resample) => {
    instances.forEach((record) => {
      if (!record.canvas.isConnected) {
        instances.delete(record);
        return;
      }
      if (resample) {
        const width = record.canvas.clientWidth;
        const height = record.canvas.clientHeight;
        if (width < 1 || height < 1) return;
        if (width === record.renderedWidth && height === record.renderedHeight) return;
      }
      renderCanvas(record);
    });
  };

  const queueResize = () => {
    if (resizeQueued) return;
    resizeQueued = true;
    window.requestAnimationFrame(() => {
      resizeQueued = false;
      refreshAll(true);
    });
  };

  const enhanceImage = (image) => {
    if (!image || image.dataset.particleState) return;
    image.dataset.particleState = "pending";
    // Particle rendering needs the pixels up front; portraits are tiny, so
    // load eagerly instead of waiting for a lazy intersection callback.
    if (image.loading === "lazy") image.loading = "eager";

    const build = () => {
      delete image.dataset.particleState;
      if (!image.isConnected || !image.naturalWidth) return;

      const rect = image.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) return;

      const canvas = document.createElement("canvas");
      canvas.className = (image.className ? image.className + " " : "") + "particle-image";
      canvas.style.aspectRatio = image.naturalWidth + " / " + image.naturalHeight;
      const alt = image.getAttribute("alt") || "";
      if (alt) {
        canvas.setAttribute("role", "img");
        canvas.setAttribute("aria-label", alt);
      } else {
        canvas.setAttribute("aria-hidden", "true");
      }

      const record = {
        canvas,
        image,
        sample: null,
        cols: 0,
        rows: 0,
        renderedWidth: 0,
        renderedHeight: 0,
      };
      image.replaceWith(canvas);
      instances.add(record);

      renderCanvas(record);
      if (!record.sample) {
        // Sampling failed; restore the original image.
        instances.delete(record);
        if (canvas.isConnected) canvas.replaceWith(image);
      }
    };

    if (image.complete && image.naturalWidth > 0) {
      build();
    } else {
      image.addEventListener(
        "load",
        () => {
          build();
        },
        { once: true }
      );
      image.addEventListener(
        "error",
        () => {
          delete image.dataset.particleState;
        },
        { once: true }
      );
    }
  };

  const initParticleImages = () => {
    if (!themeObserver && typeof MutationObserver === "function") {
      themeObserver = new MutationObserver(() => refreshAll(false));
      themeObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["data-theme"],
      });
    }
    document.querySelectorAll(SELECTOR).forEach(enhanceImage);
  };

  window.addEventListener("resize", queueResize, { passive: true });
  document.addEventListener("DOMContentLoaded", initParticleImages);
  document.addEventListener("redward:pagechange", initParticleImages);

  if (document.readyState !== "loading") initParticleImages();
})();
