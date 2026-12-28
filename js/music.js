(function () {
  "use strict";

  const library = window.MUSIC_LIBRARY;
  if (!library || !library.albums || !library.albums.length) return;

  const albums = library.albums;
  const totalTracks = albums.reduce((total, album) => total + album.tracks.length, 0);

  function createPlayerBar() {
    const bar = document.createElement("div");
    bar.className = "player-bar";
    bar.id = "player-bar";
    bar.setAttribute("aria-label", "Music player");
    bar.innerHTML = `
      <div class="player-visualizer" aria-hidden="true">
        <canvas id="player-visualizer"></canvas>
      </div>

      <section class="player-library" id="player-library" aria-label="Music library" aria-hidden="true" inert>
        <div class="player-library-inner">
          <div class="player-library-content">
            <div class="player-library-head">
              <div>
                <p class="player-library-eyebrow">Library</p>
                <h2 class="player-library-title">Browse releases</h2>
              </div>
              <p class="player-library-count" id="player-library-count"></p>
            </div>

            <div class="album-tabs player-library-tabs" id="player-library-tabs" role="group" aria-label="Releases"></div>

            <div class="player-library-album-head">
              <div>
                <h3 id="player-library-album-title"></h3>
                <p id="player-library-album-meta"></p>
              </div>
              <button class="player-library-play" id="player-library-play-album" type="button">Play album</button>
            </div>

            <ol class="track-list player-library-track-list" id="player-library-track-list" role="list"></ol>
          </div>
        </div>
      </section>

      <div class="container player-inner">
        <button class="player-now" id="player-now" type="button" aria-expanded="false" aria-controls="player-library" title="Browse releases">
          <span class="player-hex" aria-hidden="true">
            <svg viewBox="0 0 24 24"><path d="M9 18V5l10-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="16" cy="16" r="3"/></svg>
          </span>
          <span class="player-text">
            <span class="player-track" id="player-track"></span>
            <span class="player-album" id="player-album"></span>
          </span>
          <span class="player-expand" aria-hidden="true">
            <svg viewBox="0 0 24 24"><path d="m6 15 6-6 6 6"/></svg>
          </span>
        </button>

        <div class="player-controls">
          <button class="player-btn" id="prev-track" type="button" aria-label="Previous track" title="Previous track">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5h2v14H6zM9 12l10-7v14z"/></svg>
          </button>
          <button class="player-btn player-btn--play" id="play-toggle" type="button" aria-label="Play" title="Play">
            <svg class="icon-play" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7Z"/></svg>
            <svg class="icon-pause" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>
          </button>
          <button class="player-btn" id="next-track" type="button" aria-label="Next track" title="Next track">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 5h2v14h-2zM15 12L5 5v14z"/></svg>
          </button>
        </div>

        <div class="player-timeline">
          <span id="current-time">0:00</span>
          <input class="player-seek" id="seek-bar" type="range" min="0" max="1000" value="0" step="1" aria-label="Seek through track">
          <span id="duration">0:00</span>
        </div>
      </div>
      <audio id="audio" preload="none"></audio>
    `;
    document.body.appendChild(bar);
    return bar;
  }

  const playerBar = document.getElementById("player-bar") || createPlayerBar();

  const audio = playerBar.querySelector("#audio");
  const playerTrack = playerBar.querySelector("#player-track");
  const playerAlbum = playerBar.querySelector("#player-album");
  const playToggle = playerBar.querySelector("#play-toggle");
  const prevBtn = playerBar.querySelector("#prev-track");
  const nextBtn = playerBar.querySelector("#next-track");
  const seekBar = playerBar.querySelector("#seek-bar");
  const currentTimeEl = playerBar.querySelector("#current-time");
  const durationEl = playerBar.querySelector("#duration");

  const playerNow = playerBar.querySelector("#player-now");
  const libraryPanel = playerBar.querySelector("#player-library");
  const libraryTabs = playerBar.querySelector("#player-library-tabs");
  const libraryTrackList = playerBar.querySelector("#player-library-track-list");
  const libraryAlbumTitle = playerBar.querySelector("#player-library-album-title");
  const libraryAlbumMeta = playerBar.querySelector("#player-library-album-meta");
  const libraryPlayAlbum = playerBar.querySelector("#player-library-play-album");
  const libraryCount = playerBar.querySelector("#player-library-count");
  const canvas = playerBar.querySelector("#player-visualizer");

  const state = {
    browsingAlbum: 0,
    currentAlbum: 0,
    currentTrack: 0,
    hasSelection: true,
    playing: false,
  };

  const formatTime = (seconds) => {
    if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${String(secs).padStart(2, "0")}`;
  };

  const getAlbum = (index) => albums[index] || albums[0];

  const updatePlayerMeta = () => {
    const album = getAlbum(state.currentAlbum);
    const track = album.tracks[state.currentTrack];
    if (!track) return;
    playerTrack.textContent = track.title;
    playerAlbum.textContent = album.title;
    if ("mediaSession" in navigator && typeof MediaMetadata === "function") {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: track.title,
        artist: library.artist,
        album: album.title,
      });
    }
  };

  const syncPlayButton = () => {
    playerBar.classList.toggle("is-playing", state.playing);
    if (!playToggle) return;
    playToggle.classList.toggle("is-playing", state.playing);
    playToggle.setAttribute("aria-label", state.playing ? "Pause" : "Play");
    playToggle.setAttribute("title", state.playing ? "Pause" : "Play");
  };

  const getSections = () => {
    const sections = [
      {
        tabs: libraryTabs,
        trackList: libraryTrackList,
        albumTitle: libraryAlbumTitle,
        albumMeta: libraryAlbumMeta,
        playAlbumBtn: libraryPlayAlbum,
        musicCount: libraryCount,
      },
    ];

    const worksTabs = document.querySelector("#album-tabs");
    const worksTrackList = document.querySelector("#track-list");
    if (worksTabs && worksTrackList) {
      sections.push({
        tabs: worksTabs,
        trackList: worksTrackList,
        albumTitle: document.querySelector("#album-title"),
        albumMeta: document.querySelector("#album-meta"),
        playAlbumBtn: document.querySelector("#play-album"),
        musicCount: document.querySelector("#music-count"),
      });
    }

    return sections;
  };

  const updateActiveRows = () => {
    getSections().forEach((ui) => {
      if (!ui.trackList || !ui.trackList.isConnected) return;
      ui.trackList.querySelectorAll(".track-btn").forEach((button) => {
        const trackIndex = Number(button.dataset.trackIndex);
        const isCurrent =
          state.hasSelection &&
          state.currentAlbum === state.browsingAlbum &&
          state.currentTrack === trackIndex;
        button.classList.toggle("is-active", isCurrent);
        button.classList.toggle("is-playing", isCurrent && state.playing);
        if (isCurrent) button.setAttribute("aria-current", "true");
        else button.removeAttribute("aria-current");
        const action = button.querySelector(".track-action");
        if (action) action.textContent = isCurrent ? (state.playing ? "Playing" : "Paused") : "";
      });
    });
  };

  const renderSection = (ui) => {
    const album = getAlbum(state.browsingAlbum);

    if (ui.albumTitle) ui.albumTitle.textContent = album.title;
    if (ui.albumMeta) ui.albumMeta.textContent = `${album.tracks.length} tracks · ${library.artist}`;
    if (ui.musicCount) ui.musicCount.textContent = `${albums.length} releases · ${totalTracks} tracks`;

    if (ui.tabs) {
      ui.tabs.textContent = "";
      albums.forEach((item, index) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "album-tab" + (index === state.browsingAlbum ? " is-active" : "");
        button.textContent = item.title;
        button.setAttribute("aria-pressed", String(index === state.browsingAlbum));
        button.addEventListener("click", () => {
          state.browsingAlbum = index;
          renderAll();
        });
        ui.tabs.appendChild(button);
      });
    }

    if (ui.trackList) {
      ui.trackList.textContent = "";
      album.tracks.forEach((track, index) => {
        const item = document.createElement("li");
        item.className = "track-item";
        const button = document.createElement("button");
        button.type = "button";
        button.className = "track-btn";
        button.dataset.trackIndex = String(index);
        const num = document.createElement("span");
        num.className = "track-num";
        num.textContent = String(index + 1).padStart(2, "0");
        const title = document.createElement("span");
        title.className = "track-title";
        title.textContent = track.title;
        const action = document.createElement("span");
        action.className = "track-action";
        action.setAttribute("aria-hidden", "true");
        button.append(num, title, action);
        button.addEventListener("click", () => {
          if (
            state.hasSelection &&
            state.currentAlbum === state.browsingAlbum &&
            state.currentTrack === index
          ) {
            togglePlay();
          } else {
            loadTrack(state.browsingAlbum, index, true);
          }
        });
        item.appendChild(button);
        ui.trackList.appendChild(item);
      });
    }
  };

  const renderAll = () => {
    getSections().forEach(renderSection);
    updateActiveRows();
  };

  const bindSection = () => {
    const worksPlayAlbum = document.querySelector("#play-album");
    if (worksPlayAlbum && !worksPlayAlbum.dataset.bound) {
      worksPlayAlbum.dataset.bound = "true";
      worksPlayAlbum.addEventListener("click", () => {
        loadTrack(state.browsingAlbum, 0, true);
      });
    }
    if (state.browsingAlbum >= albums.length) state.browsingAlbum = 0;
    renderAll();
  };

  const loadTrack = (albumIndex, trackIndex, shouldPlay) => {
    const album = getAlbum(albumIndex);
    const track = album.tracks[trackIndex];
    if (!track) return;
    state.currentAlbum = albumIndex;
    state.currentTrack = trackIndex;
    state.hasSelection = true;
    audio.src = track.src;
    audio.load();
    currentTimeEl.textContent = "0:00";
    durationEl.textContent = "0:00";
    seekBar.value = "0";
    seekBar.style.setProperty("--seek-progress", "0%");
    updatePlayerMeta();
    updateActiveRows();
    if (shouldPlay) {
      ensureAudioGraph();
      audio.play().catch(() => {
        state.playing = false;
        syncPlayButton();
        updateActiveRows();
      });
    }
  };

  const stepTrack = (direction, shouldPlay) => {
    if (!state.hasSelection) {
      loadTrack(state.browsingAlbum, 0, true);
      return;
    }
    const album = getAlbum(state.currentAlbum);
    const nextIndex = (state.currentTrack + direction + album.tracks.length) % album.tracks.length;
    loadTrack(state.currentAlbum, nextIndex, shouldPlay);
  };

  const playCurrentOrFirst = () => {
    if (!state.hasSelection) {
      loadTrack(state.browsingAlbum, 0, true);
      return;
    }
    ensureAudioGraph();
    audio.play().catch(() => {});
  };

  const togglePlay = () => {
    if (!state.hasSelection) {
      loadTrack(state.browsingAlbum, 0, true);
    } else if (audio.paused) {
      playCurrentOrFirst();
    } else {
      audio.pause();
    }
  };

  const setLibraryOpen = (open) => {
    const isOpen = Boolean(open);
    playerBar.classList.toggle("is-expanded", isOpen);
    playerNow.setAttribute("aria-expanded", String(isOpen));
    libraryPanel.setAttribute("aria-hidden", String(!isOpen));
    if ("inert" in libraryPanel) libraryPanel.inert = !isOpen;
    if (isOpen) renderAll();
  };

  playerNow.addEventListener("click", () => {
    setLibraryOpen(!playerBar.classList.contains("is-expanded"));
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && playerBar.classList.contains("is-expanded")) {
      setLibraryOpen(false);
      playerNow.focus();
    }
  });

  document.addEventListener("click", (event) => {
    if (!playerBar.classList.contains("is-expanded")) return;
    // Album tab clicks rebuild the tab list, detaching the clicked button before
    // the event bubbles here; the composed path still includes the player bar.
    const path = typeof event.composedPath === "function" ? event.composedPath() : [];
    const targetInside =
      event.target && event.target.nodeType ? playerBar.contains(event.target) : false;
    if (!path.includes(playerBar) && !targetInside) setLibraryOpen(false);
  });

  libraryPlayAlbum.addEventListener("click", () => {
    loadTrack(state.browsingAlbum, 0, true);
  });

  audio.addEventListener("play", () => {
    state.playing = true;
    ensureAudioGraph();
    if (audioContext && audioContext.state === "suspended") {
      audioContext.resume().catch(() => {});
    }
    syncPlayButton();
    updateActiveRows();
  });

  audio.addEventListener("pause", () => {
    state.playing = false;
    syncPlayButton();
    updateActiveRows();
  });

  audio.addEventListener("loadedmetadata", () => {
    durationEl.textContent = formatTime(audio.duration);
  });

  audio.addEventListener("timeupdate", () => {
    currentTimeEl.textContent = formatTime(audio.currentTime);
    if (audio.duration > 0) {
      const ratio = Math.max(0, Math.min(1, audio.currentTime / audio.duration));
      seekBar.value = String(Math.round(ratio * 1000));
      seekBar.style.setProperty("--seek-progress", (ratio * 100).toFixed(2) + "%");
    }
  });

  audio.addEventListener("ended", () => {
    if (state.hasSelection) stepTrack(1, true);
  });

  audio.addEventListener("error", () => {
    state.playing = false;
    syncPlayButton();
    playerAlbum.textContent = "Playback error — try another track";
  });

  playToggle.addEventListener("click", togglePlay);
  prevBtn.addEventListener("click", () => stepTrack(-1, state.playing));
  nextBtn.addEventListener("click", () => stepTrack(1, state.playing));
  seekBar.addEventListener("input", () => {
    if (!Number.isFinite(audio.duration) || audio.duration <= 0) return;
    audio.currentTime = (Number(seekBar.value) / 1000) * audio.duration;
    currentTimeEl.textContent = formatTime(audio.currentTime);
    seekBar.style.setProperty("--seek-progress", (Number(seekBar.value) / 10).toFixed(2) + "%");
  });

  if ("mediaSession" in navigator) {
    try {
      navigator.mediaSession.setActionHandler("play", () => playCurrentOrFirst());
      navigator.mediaSession.setActionHandler("pause", () => audio.pause());
      navigator.mediaSession.setActionHandler("previoustrack", () => stepTrack(-1, true));
      navigator.mediaSession.setActionHandler("nexttrack", () => stepTrack(1, true));
    } catch (error) {
      /* Media Session handlers are best-effort. */
    }
  }

  /* ---------- Web Audio graph ---------- */

  let audioContext = null;
  let analyser = null;
  let sourceNode = null;
  let audioGraphFailed = false;

  const ensureAudioGraph = () => {
    if (sourceNode || audioGraphFailed) return;
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) {
      audioGraphFailed = true;
      return;
    }
    try {
      audioContext = audioContext || new AudioCtor();
      sourceNode = audioContext.createMediaElementSource(audio);
      analyser = audioContext.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.8;
      analyser.minDecibels = -88;
      analyser.maxDecibels = -18;
      sourceNode.connect(analyser);
      analyser.connect(audioContext.destination);
      if (audioContext.state === "suspended") {
        audioContext.resume().catch(() => {});
      }
    } catch (error) {
      audioGraphFailed = true;
      analyser = null;
      sourceNode = null;
    }
  };

  /* ---------- Particle EQ visualizer ---------- */

  const COLUMN_COUNT = 64;
  const MAX_PARTICLES = 220;
  const BAR_MAX_HEIGHT = 58;
  const DOT_SIZE = 2;
  const DOT_PITCH_X = 5;
  const DOT_PITCH_Y = 4;
  const levels = new Array(COLUMN_COUNT).fill(0);
  const targets = new Array(COLUMN_COUNT).fill(0);
  const particles = [];
  const binRanges = [];

  const centerIndex = (COLUMN_COUNT - 1) / 2;
  for (let column = 0; column < COLUMN_COUNT; column++) {
    const distance = Math.abs(column - centerIndex) / centerIndex;
    const start = Math.min(95, Math.floor(Math.pow(distance, 1.75) * 96) + 1);
    const end = Math.min(
      96,
      Math.max(start + 1, Math.floor(Math.pow(Math.min(1, distance + 0.09), 1.75) * 96) + 1)
    );
    binRanges.push([start, end]);
  }

  const reducedMotionQuery =
    typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)")
      : null;
  let reducedMotion = Boolean(reducedMotionQuery && reducedMotionQuery.matches);
  if (reducedMotionQuery) {
    const handleMotionChange = (event) => {
      reducedMotion = event.matches;
      if (reducedMotion) particles.length = 0;
    };
    if (reducedMotionQuery.addEventListener) {
      reducedMotionQuery.addEventListener("change", handleMotionChange);
    } else if (reducedMotionQuery.addListener) {
      reducedMotionQuery.addListener(handleMotionChange);
    }
  }

  let visualizerWidth = 0;
  let visualizerHeight = 0;
  let visualizerDpr = 1;
  let frequencyData = null;
  let particleBudget = 0;
  let idlePhase = 1.2;
  let lastFrameTime = 0;
  let lastReducedDraw = 0;
  let animationTime = 0;
  let baselineGradient = null;
  let baselineGradientWidth = 0;

  const resizeVisualizer = () => {
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width));
    const height = Math.max(1, Math.round(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (width === visualizerWidth && height === visualizerHeight && dpr === visualizerDpr) return;
    visualizerWidth = width;
    visualizerHeight = height;
    visualizerDpr = dpr;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    baselineGradient = null;
  };

  const spawnParticle = (column, level) => {
    if (particles.length >= MAX_PARTICLES) return;
    const columnWidth = visualizerWidth / COLUMN_COUNT;
    particles.push({
      x: (column + 0.5) * columnWidth + (Math.random() - 0.5) * columnWidth * 1.4,
      y: visualizerHeight - 2 - level * BAR_MAX_HEIGHT,
      vx: (Math.random() - 0.5) * 0.32,
      vy: -(0.3 + Math.random() * 0.55 + level * 1.35),
      life: 0,
      maxLife: 70 + Math.random() * 80 + level * 50,
      size: 1 + Math.random() * 1.1 + level * 0.7,
      heat: 0.25 + level * 0.75,
      wobble: Math.random() * Math.PI * 2,
      wobbleSpeed: 0.012 + Math.random() * 0.028,
    });
  };

  const tick = (timestamp) => {
    window.requestAnimationFrame(tick);
    if (!canvas) return;

    if (reducedMotion && lastReducedDraw !== 0 && timestamp - lastReducedDraw < 350) return;
    if (reducedMotion) lastReducedDraw = timestamp;

    resizeVisualizer();
    if (!visualizerWidth || !visualizerHeight) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const width = visualizerWidth;
    const height = visualizerHeight;
    const dt = lastFrameTime ? Math.min(64, timestamp - lastFrameTime) : 16.67;
    lastFrameTime = timestamp;
    const dtScale = Math.max(0.35, Math.min(2.2, dt / 16.667));

    const hasAudio = Boolean(analyser) && state.playing;
    if (hasAudio) {
      if (!frequencyData || frequencyData.length !== analyser.frequencyBinCount) {
        frequencyData = new Uint8Array(analyser.frequencyBinCount);
      }
      analyser.getByteFrequencyData(frequencyData);
    }

    let energy = 0;
    for (let column = 0; column < COLUMN_COUNT; column++) {
      if (hasAudio && frequencyData) {
        const range = binRanges[column];
        const start = Math.min(frequencyData.length - 1, range[0]);
        const end = Math.min(frequencyData.length, Math.max(start + 1, range[1]));
        let sum = 0;
        let peak = 0;
        for (let bin = start; bin < end; bin++) {
          const value = frequencyData[bin];
          sum += value;
          if (value > peak) peak = value;
        }
        const average = sum / (end - start);
        const level = (average * 0.45 + peak * 0.55) / 255;
        targets[column] = Math.max(0, Math.min(1, Math.pow(level, 1.1) * 1.7));
      } else {
        const distance = Math.abs(column - centerIndex) / centerIndex;
        const wave =
          Math.sin(idlePhase + column * 0.3) * 0.5 +
          Math.sin(idlePhase * 0.62 - column * 0.18) * 0.3 +
          Math.sin(idlePhase * 1.35 + column * 0.68) * 0.2;
        targets[column] = Math.max(0.02, (0.17 + wave * 0.11) * (1 - distance * 0.5));
      }
      energy += targets[column];
    }
    energy /= COLUMN_COUNT;

    if (!hasAudio && !reducedMotion) idlePhase += 0.045 * dtScale;
    if (!reducedMotion) animationTime += dt;

    for (let column = 0; column < COLUMN_COUNT; column++) {
      const target = targets[column];
      const rate = target > levels[column] ? 0.55 : 0.11;
      levels[column] += (target - levels[column]) * Math.min(1, rate * dtScale * 1.5);
    }

    ctx.setTransform(visualizerDpr, 0, 0, visualizerDpr, 0, 0);
    ctx.globalCompositeOperation = "source-over";
    ctx.clearRect(0, 0, width, height);
    ctx.globalCompositeOperation = "lighter";

    const phase = reducedMotion ? 1.7 : animationTime * 0.0042;

    // EQ bars built entirely from small pixel dots on a fixed lattice.
    const latticeCount = Math.max(1, Math.floor(width / DOT_PITCH_X));
    const latticeOffset = (width - latticeCount * DOT_PITCH_X) / 2;
    for (let cell = 0; cell < latticeCount; cell++) {
      const cellX = latticeOffset + cell * DOT_PITCH_X;
      const freqColumn = Math.min(
        COLUMN_COUNT - 1,
        Math.max(0, Math.floor(((cellX + DOT_SIZE / 2) / width) * COLUMN_COUNT))
      );
      const level = levels[freqColumn];
      const barHeight = level * BAR_MAX_HEIGHT;
      if (barHeight < 1) continue;
      const rowsFloat = barHeight / DOT_PITCH_Y;
      const fullRows = Math.floor(rowsFloat);
      const partial = rowsFloat - fullRows;
      const rows = fullRows + (partial > 0.25 ? 1 : 0);
      if (!rows) continue;
      for (let row = 0; row < rows; row++) {
        const isTop = row === rows - 1;
        const seed = cell * 12.9898 + row * 78.233;
        if (isTop && !reducedMotion && Math.sin(phase * 2.6 + seed * 1.9) < -0.72) continue;
        const shimmer = Math.sin(phase * (1.9 + (row % 3) * 0.65) + seed * 0.85);
        let alpha = 0.56 + 0.26 * shimmer;
        if (isTop) alpha += 0.24;
        if (isTop && partial > 0.25) alpha *= Math.max(0.35, partial);
        alpha = Math.max(0.08, Math.min(1, alpha));
        const lift = reducedMotion ? 0 : Math.sin(phase * 1.5 + seed) * 0.6;
        const x = Math.round(cellX + (reducedMotion ? 0 : Math.round(lift * 0.35)));
        const y = Math.round(height - 2 - row * DOT_PITCH_Y - DOT_SIZE + lift);
        const green = isTop ? 168 : 104;
        const blue = isTop ? 134 : 98;
        ctx.fillStyle = "rgba(250, " + green + ", " + blue + ", " + alpha + ")";
        ctx.fillRect(x, y, DOT_SIZE, DOT_SIZE);
      }
    }

    if (!reducedMotion) {
      const spawnRate = hasAudio ? 130 : 24;
      particleBudget += Math.min(2.4, dtScale) * (spawnRate / 60) * (hasAudio ? 0.7 + energy * 1.5 : 1);
      while (particleBudget >= 1 && particles.length < MAX_PARTICLES) {
        particleBudget -= 1;
        let column = Math.floor(Math.random() * COLUMN_COUNT);
        if (hasAudio) {
          let totalWeight = 0;
          for (let i = 0; i < COLUMN_COUNT; i++) totalWeight += levels[i] + 0.03;
          let pick = Math.random() * totalWeight;
          for (let i = 0; i < COLUMN_COUNT; i++) {
            pick -= levels[i] + 0.03;
            if (pick <= 0) {
              column = i;
              break;
            }
          }
        }
        spawnParticle(column, hasAudio ? levels[column] : 0);
      }

      for (let i = particles.length - 1; i >= 0; i--) {
        const particle = particles[i];
        particle.life += dtScale;
        if (particle.life >= particle.maxLife || particle.y < -16) {
          particles.splice(i, 1);
          continue;
        }
        particle.wobble += particle.wobbleSpeed * dtScale;
        particle.x += (particle.vx + Math.sin(particle.wobble) * 0.22) * dtScale;
        particle.y += particle.vy * dtScale;
        particle.vy *= Math.pow(0.998, dtScale);

        const progress = particle.life / particle.maxLife;
        const fade = Math.sin(Math.min(1, progress) * Math.PI);
        const alpha = Math.max(0, Math.min(1, fade * (0.4 + particle.heat * 0.6)));
        const pixel = Math.max(1, Math.round(particle.size));
        const green = Math.round(104 + particle.heat * 80);
        const blue = Math.round(98 + particle.heat * 36);
        ctx.fillStyle = "rgba(250, " + green + ", " + blue + ", " + alpha + ")";
        ctx.fillRect(Math.round(particle.x), Math.round(particle.y), pixel, pixel);
      }
    }

    if (!baselineGradient || baselineGradientWidth !== width) {
      baselineGradient = ctx.createLinearGradient(0, 0, width, 0);
      baselineGradient.addColorStop(0, "rgba(250, 104, 98, 0)");
      baselineGradient.addColorStop(0.5, "rgba(255, 158, 132, 0.32)");
      baselineGradient.addColorStop(1, "rgba(250, 104, 98, 0)");
      baselineGradientWidth = width;
    }
    ctx.fillStyle = baselineGradient;
    ctx.fillRect(0, height - 2, width, 2);
  };

  if (canvas) {
    resizeVisualizer();
    if (typeof ResizeObserver === "function") {
      const resizeObserver = new ResizeObserver(resizeVisualizer);
      resizeObserver.observe(canvas.parentElement || canvas);
    }
    window.addEventListener("resize", resizeVisualizer, { passive: true });
    window.requestAnimationFrame(tick);
  }

  /* ---------- Init ---------- */

  loadTrack(0, 0, false);
  state.playing = false;
  syncPlayButton();
  updateActiveRows();
  playerBar.hidden = false;
  document.body.classList.add("has-player");

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bindSection);
  } else {
    bindSection();
  }
  document.addEventListener("redward:pagechange", bindSection);
})();
