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
          <button class="player-btn player-btn--mode" id="shuffle-toggle" type="button" aria-label="Shuffle album: off" aria-pressed="false" title="Shuffle album: off">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 3h5v5"/><path d="M4 20 21 3"/><path d="M21 16v5h-5"/><path d="m15 15 6 6"/><path d="m4 4 5 5"/></svg>
          </button>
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
          <button class="player-btn player-btn--mode player-btn--repeat" id="repeat-toggle" type="button" aria-label="Repeat: off" aria-pressed="false" title="Repeat: off">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m17 1 4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><path d="m7 23-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>
            <span class="player-repeat-badge" aria-hidden="true">1</span>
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
  const shuffleBtn = playerBar.querySelector("#shuffle-toggle");
  const repeatBtn = playerBar.querySelector("#repeat-toggle");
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
    shuffle: false,
    repeat: "off",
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

  const syncModeButtons = () => {
    if (shuffleBtn) {
      shuffleBtn.classList.toggle("is-active", state.shuffle);
      shuffleBtn.setAttribute("aria-pressed", String(state.shuffle));
      const shuffleLabel = state.shuffle ? "Shuffle album: on" : "Shuffle album: off";
      shuffleBtn.setAttribute("aria-label", shuffleLabel);
      shuffleBtn.title = shuffleLabel;
    }
    if (repeatBtn) {
      const repeatMode = state.repeat;
      repeatBtn.classList.toggle("is-active", repeatMode !== "off");
      repeatBtn.classList.toggle("is-one", repeatMode === "one");
      repeatBtn.setAttribute("aria-pressed", String(repeatMode !== "off"));
      const repeatLabel =
        repeatMode === "one" ? "Repeat: track" : repeatMode === "all" ? "Repeat: album" : "Repeat: off";
      repeatBtn.setAttribute("aria-label", repeatLabel);
      repeatBtn.title = repeatLabel;
    }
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

  const randomIndexForAlbum = (album, excludeIndex) => {
    const count = album.tracks.length;
    if (count <= 1) return 0;
    let index = Math.floor(Math.random() * count);
    if (index === excludeIndex) {
      index = (index + 1 + Math.floor(Math.random() * (count - 1))) % count;
    }
    return index;
  };

  const stepTrack = (direction, shouldPlay) => {
    if (!state.hasSelection) {
      loadTrack(state.browsingAlbum, 0, true);
      return;
    }
    const album = getAlbum(state.currentAlbum);
    if (state.shuffle) {
      loadTrack(state.currentAlbum, randomIndexForAlbum(album, state.currentTrack), shouldPlay);
      return;
    }
    let nextIndex = state.currentTrack + direction;
    if (nextIndex < 0) {
      if (state.repeat !== "all") return;
      nextIndex = album.tracks.length - 1;
    } else if (nextIndex >= album.tracks.length) {
      if (state.repeat !== "all") return;
      nextIndex = 0;
    }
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
    if (!state.hasSelection) return;
    if (state.repeat === "one") {
      audio.currentTime = 0;
      ensureAudioGraph();
      audio.play().catch(() => {
        state.playing = false;
        syncPlayButton();
        updateActiveRows();
      });
      return;
    }
    const album = getAlbum(state.currentAlbum);
    if (state.shuffle) {
      loadTrack(state.currentAlbum, randomIndexForAlbum(album, state.currentTrack), true);
      return;
    }
    if (state.currentTrack + 1 < album.tracks.length) {
      loadTrack(state.currentAlbum, state.currentTrack + 1, true);
    } else if (state.repeat === "all") {
      loadTrack(state.currentAlbum, 0, true);
    } else {
      state.playing = false;
      syncPlayButton();
      updateActiveRows();
    }
  });

  audio.addEventListener("error", () => {
    state.playing = false;
    syncPlayButton();
    playerAlbum.textContent = "Playback error — try another track";
  });

  playToggle.addEventListener("click", togglePlay);
  prevBtn.addEventListener("click", () => stepTrack(-1, state.playing));
  nextBtn.addEventListener("click", () => stepTrack(1, state.playing));
  shuffleBtn.addEventListener("click", () => {
    state.shuffle = !state.shuffle;
    syncModeButtons();
  });
  repeatBtn.addEventListener("click", () => {
    state.repeat = state.repeat === "off" ? "all" : state.repeat === "all" ? "one" : "off";
    syncModeButtons();
  });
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
      analyser.smoothingTimeConstant = 0.62;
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

  // Tuning knobs: TOTAL_PARTICLES caps the particle pool (band density),
  // PARTICLE_LIFETIME is the maximum particle age, RISE_SPEED is the constant
  // climb speed (px per 60fps frame), BAND_FLOOR keeps the band continuous,
  // and PARTICLE_BRIGHTNESS scales dot alpha to keep the controls legible.
  const TOTAL_PARTICLES = 6000;
  const PARTICLE_LIFETIME = 5.2; // seconds, maximum particle age
  const RISE_SPEED = 0.42; // pixels per 60fps frame, constant (no ramp)
  const BAND_FLOOR = 10; // minimum continuous band height (px) while playing
  const PARTICLE_BRIGHTNESS = 0.8; // global alpha multiplier
  const COLUMN_COUNT = 64;
  const BAR_MAX_HEIGHT = 62;
  const DOT_SIZE = 2;
  const DOT_PITCH_X = 5;

  const levels = new Array(COLUMN_COUNT).fill(0);
  const targets = new Array(COLUMN_COUNT).fill(0);
  const smoothPass = new Array(COLUMN_COUNT).fill(0);
  const smoothLevels = new Array(COLUMN_COUNT).fill(0);
  let bandCells = [];
  let cellHeights = [];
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
  let lastFrameTime = 0;
  let lastReducedDraw = 0;
  let animationTime = 0;
  let baselineGradient = null;
  let baselineGradientWidth = 0;
  let baselineGradientDark = null;

  const rebuildBandCells = () => {
    const count = Math.max(1, Math.floor(visualizerWidth / DOT_PITCH_X));
    const offset = (visualizerWidth - count * DOT_PITCH_X) / 2;
    bandCells = new Array(count);
    for (let cell = 0; cell < count; cell++) {
      const x = offset + cell * DOT_PITCH_X;
      const normalized = (x + DOT_SIZE / 2) / visualizerWidth;
      const distance = Math.min(1, Math.abs(normalized - 0.5) * 2);
      const position = centerIndex - distance * centerIndex;
      const i0 = Math.max(0, Math.min(COLUMN_COUNT - 1, Math.floor(position)));
      const i1 = Math.min(COLUMN_COUNT - 1, i0 + 1);
      bandCells[cell] = { x, i0, i1, frac: position - i0 };
    }
    cellHeights = new Array(count).fill(0);
  };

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
    rebuildBandCells();
  };

  const spawnParticle = (cell) => {
    if (particles.length >= TOTAL_PARTICLES || !bandCells[cell]) return;
    const startY = visualizerHeight - DOT_SIZE - 2;
    particles.push({
      cell,
      x: bandCells[cell].x,
      y: startY,
      startY,
      speed: RISE_SPEED * (0.85 + Math.random() * 0.3),
      life: 0,
      lifetimeFrames: PARTICLE_LIFETIME * 60 * (0.9 + Math.random() * 0.2),
      fadeIn: 3 + Math.random() * 2,
      wobble: Math.random() * Math.PI * 2,
      wobbleSpeed: 0.006 + Math.random() * 0.014,
      wobbleAmp: 0.1 + Math.random() * 0.22,
      seed: Math.random() * Math.PI * 2,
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
        targets[column] = 0;
      }
    }

    if (!reducedMotion) animationTime += dt;

    for (let column = 0; column < COLUMN_COUNT; column++) {
      const target = targets[column];
      const rate = target > levels[column] ? 0.9 : 0.24;
      levels[column] += (target - levels[column]) * Math.min(1, rate * dtScale * 1.6);
    }

    // Blur the spectrum horizontally and resample it per lattice cell so the
    // visualizer reads as one continuous band instead of discrete bars.
    for (let column = 0; column < COLUMN_COUNT; column++) {
      const prev = levels[Math.max(0, column - 1)];
      const next = levels[Math.min(COLUMN_COUNT - 1, column + 1)];
      smoothPass[column] = (prev + levels[column] * 2 + next) * 0.25;
    }
    for (let column = 0; column < COLUMN_COUNT; column++) {
      const prev = smoothPass[Math.max(0, column - 1)];
      const next = smoothPass[Math.min(COLUMN_COUNT - 1, column + 1)];
      smoothLevels[column] = (prev + smoothPass[column] * 2 + next) * 0.25;
    }
    for (let cell = 0; cell < bandCells.length; cell++) {
      const info = bandCells[cell];
      const a = smoothLevels[info.i0];
      const level = a + (smoothLevels[info.i1] - a) * info.frac;
      cellHeights[cell] = Math.max(
        BAND_FLOOR,
        Math.min(BAR_MAX_HEIGHT, level * BAR_MAX_HEIGHT)
      );
    }

    const darkTheme = document.documentElement.getAttribute("data-theme") === "dark";
    const dotRgb = darkTheme ? "255, 132, 114" : "10, 14, 20";
    const alphaScale = PARTICLE_BRIGHTNESS * (darkTheme ? 1 : 0.9);

    ctx.setTransform(visualizerDpr, 0, 0, visualizerDpr, 0, 0);
    ctx.globalCompositeOperation = "source-over";
    ctx.clearRect(0, 0, width, height);
    ctx.globalCompositeOperation = darkTheme ? "lighter" : "source-over";

    if (reducedMotion) {
      // Static dot-band fallback for reduced-motion users; only while audio plays.
      if (hasAudio) {
        for (let cell = 0; cell < bandCells.length; cell++) {
          const rows = Math.floor(cellHeights[cell] / 5);
          for (let row = 0; row < rows; row++) {
            const alpha = Math.max(0.16, 0.78 - row * 0.03) * alphaScale;
            ctx.fillStyle = "rgba(" + dotRgb + ", " + alpha + ")";
            ctx.fillRect(bandCells[cell].x, height - 2 - DOT_SIZE - row * 5, DOT_SIZE, DOT_SIZE);
          }
        }
      }
    } else {
      if (!hasAudio) {
        particleBudget = 0;
      } else {
        // Steady-state rate matches the particle lifetime; the deficit term
        // refills the pool quickly when playback starts or the pool is drained.
        const deficit = Math.max(0, TOTAL_PARTICLES - particles.length);
        const expectedLife = Math.max(0.7, Math.min(PARTICLE_LIFETIME, 1.2));
        const spawnRate = TOTAL_PARTICLES / expectedLife + deficit / 0.25;
        particleBudget = Math.min(140, particleBudget + (dt / 1000) * spawnRate);
        while (particleBudget >= 1 && particles.length < TOTAL_PARTICLES) {
          particleBudget -= 1;
          spawnParticle(Math.floor(Math.random() * bandCells.length));
        }
      }

      for (let i = particles.length - 1; i >= 0; i--) {
        const particle = particles[i];
        particle.life += dtScale;
        const progress = particle.life / particle.lifetimeFrames;
        if (progress >= 1) {
          particles[i] = particles[particles.length - 1];
          particles.pop();
          continue;
        }
        particle.wobble += particle.wobbleSpeed * dtScale;
        particle.y -= particle.speed * dtScale;
        const barHeight = cellHeights[particle.cell];
        const distance = particle.startY - particle.y;

        let alpha = 1;
        if (distance > barHeight) {
          // Fade over a tail equal to the live band height: keeps the band
          // dense, lets tall bands shed dots above the panel, and never ramps.
          const tail = Math.max(12, barHeight);
          alpha = 1 - (distance - barHeight) / tail;
          if (alpha <= 0) {
            particles[i] = particles[particles.length - 1];
            particles.pop();
            continue;
          }
        }
        alpha *= Math.min(1, particle.life / particle.fadeIn);
        alpha *= 0.88 + 0.12 * Math.sin(animationTime * 0.01 + particle.seed);
        alpha = Math.max(0, Math.min(1, alpha)) * alphaScale;

        const x = Math.round(particle.x + Math.sin(particle.wobble) * particle.wobbleAmp);
        const y = Math.round(particle.y);
        ctx.fillStyle = "rgba(" + dotRgb + ", " + alpha + ")";
        ctx.fillRect(x, y, DOT_SIZE, DOT_SIZE);
      }
    }

    if (!baselineGradient || baselineGradientWidth !== width || baselineGradientDark !== darkTheme) {
      baselineGradient = ctx.createLinearGradient(0, 0, width, 0);
      if (darkTheme) {
        baselineGradient.addColorStop(0, "rgba(250, 104, 98, 0)");
        baselineGradient.addColorStop(0.5, "rgba(255, 158, 132, 0.28)");
        baselineGradient.addColorStop(1, "rgba(250, 104, 98, 0)");
      } else {
        baselineGradient.addColorStop(0, "rgba(10, 14, 20, 0)");
        baselineGradient.addColorStop(0.5, "rgba(10, 14, 20, 0.16)");
        baselineGradient.addColorStop(1, "rgba(10, 14, 20, 0)");
      }
      baselineGradientWidth = width;
      baselineGradientDark = darkTheme;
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
  syncModeButtons();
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
