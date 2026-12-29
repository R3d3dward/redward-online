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
    scheduleTick();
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
  const analysers = [null, null]; // [left, right]
  let sourceNode = null;
  let audioGraphFailed = false;

  // A 4096-point FFT (~11.7 Hz bins at 48 kHz) resolves bass properly without
  // the 187 Hz bins of the old 256-point FFT. The decibel window is kept to the
  // audible range so near-silent low-frequency noise maps to 0, not ~20-30%.
  const ANALYSIS_FFT_SIZE = 4096;
  const SMOOTHING = 0.5;
  const MIN_DECIBELS = -70;
  const MAX_DECIBELS = -16;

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

      // Split the stereo signal into separate left/right analysers instead of
      // relying on the AnalyserNode's mono down-mix. The analysers pass their
      // channel through to a merger so playback stays stereo.
      const splitter = audioContext.createChannelSplitter(2);
      const merger = audioContext.createChannelMerger(2);
      analysers[0] = audioContext.createAnalyser();
      analysers[1] = audioContext.createAnalyser();
      for (const node of analysers) {
        node.fftSize = ANALYSIS_FFT_SIZE;
        node.smoothingTimeConstant = SMOOTHING;
        node.minDecibels = MIN_DECIBELS;
        node.maxDecibels = MAX_DECIBELS;
      }
      sourceNode.connect(splitter);
      splitter.connect(analysers[0], 0, 0);
      splitter.connect(analysers[1], 1, 0);
      analysers[0].connect(merger, 0, 0);
      analysers[1].connect(merger, 0, 1);
      merger.connect(audioContext.destination);
      if (audioContext.state === "suspended") {
        audioContext.resume().catch(() => {});
      }
    } catch (error) {
      audioGraphFailed = true;
      analysers[0] = null;
      analysers[1] = null;
      sourceNode = null;
    }
  };

  /* ---------- Stereo particle waterfall visualizer ---------- */

  // Tuning knobs:
  // MAX_PARTICLES caps the pool; PARTICLE_LIFETIME is the maximum age.
  // RISE_SPEED is the constant climb speed (px per 60fps frame) — no ramp.
  // MIN_RISE / MAX_RISE set how far the quietest / loudest band's plume climbs.
  // BASE_EMIT / ENERGY_EMIT set emission (particles per second per lattice
  // cell) at silence and at full spectrum energy.
  // PARTICLE_BRIGHTNESS scales dot alpha to keep the controls legible.
  const MAX_PARTICLES = 10000;
  const PARTICLE_LIFETIME = 5.2; // seconds, maximum particle age
  const RISE_SPEED = 0.42; // pixels per 60fps frame, constant per particle
  const MIN_RISE = 10; // pixels climbed by the quietest bands
  const MAX_RISE = 126; // pixels climbed by full-energy bands
  const BASE_EMIT = 0; // particles per second per cell at silence
  const ENERGY_EMIT = 50; // extra particles per second per cell at full energy
  const PARTICLE_BRIGHTNESS = 0.8; // global alpha multiplier
  const DOT_SIZE = 2;
  const DOT_PITCH_X = 5;

  // Log-spaced spectrum per stereo channel: BAND_COUNT bands from F_MIN
  // (center/bass) to F_MAX (outer edges/treble). Left-half cells read the
  // left channel and right-half cells read the right channel, so bass sits in
  // the middle of each side and treble sits at the outer edges. Ranges are
  // built from the real sample rate and FFT size, so bass gets distinct bands
  // instead of sharing linear 187 Hz bins.
  const BAND_COUNT = 33;
  const F_MIN = 35; // Hz, lower edge of the center (bass) band
  const F_MAX = 16000; // Hz, upper edge of the outermost (treble) band
  const NOISE_FLOOR = 0.06; // normalized byte level treated as silence
  const LEVEL_CURVE = 0.8; // <1 lifts quiet bands
  const LEVEL_GAIN = 1.2; // pre-clamp gain so loud plumes stay bold
  // Time-domain RMS gate: keeps near-silent audio (intros, tails, noise floor)
  // from driving low-frequency FFT bytes into phantom bass plumes.
  const SILENCE_RMS = 0.004;
  const FULL_RMS = 0.03;

  const levels = [
    new Array(BAND_COUNT).fill(0),
    new Array(BAND_COUNT).fill(0),
  ];
  const targets = [
    new Array(BAND_COUNT).fill(0),
    new Array(BAND_COUNT).fill(0),
  ];
  let cells = [];
  const particles = [];
  let bandRanges = [];
  let bandRangesKey = "";

  const computeBandRanges = (sampleRate, fftSize) => {
    const binCount = Math.floor(fftSize / 2);
    const binHz = sampleRate / fftSize;
    const ratio = Math.pow(F_MAX / F_MIN, 1 / BAND_COUNT);
    const ranges = new Array(BAND_COUNT);
    for (let band = 0; band < BAND_COUNT; band++) {
      const lowHz = F_MIN * Math.pow(ratio, band);
      const highHz = F_MIN * Math.pow(ratio, band + 1);
      const start = Math.max(1, Math.min(binCount - 1, Math.floor(lowHz / binHz)));
      const end = Math.max(start + 1, Math.min(binCount, Math.ceil(highHz / binHz)));
      ranges[band] = [start, end];
    }
    return ranges;
  };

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
  const frequencyData = [null, null];
  const timeData = [null, null];
  let lastFrameTime = 0;
  let lastDrawTime = 0;
  let visualizerContext = null;
  let rafId = 0;
  let animationTime = 0;
  let baselineGradient = null;
  let baselineGradientWidth = 0;
  let baselineGradientDark = null;

  const rebuildCells = () => {
    // Even cell count keeps the lattice symmetric around the center with an
    // equal number of left/right columns. Columns are numbered outward from
    // the center so emission state survives edge cells appearing/disappearing.
    const maxCells = Math.floor((visualizerWidth - DOT_SIZE) / DOT_PITCH_X) + 1;
    const cellCount = Math.max(2, maxCells - (maxCells % 2));
    const half = cellCount / 2;
    const totalWidth = (cellCount - 1) * DOT_PITCH_X + DOT_SIZE;
    const left = (visualizerWidth - totalWidth) / 2;
    const spread = Math.max(1, half - 1);
    const previousAccum = [[], []];
    for (const cell of cells) previousAccum[cell.side][cell.column] = cell.accum;
    cells = new Array(cellCount);
    for (let i = 0; i < cellCount; i++) {
      const x = left + i * DOT_PITCH_X;
      const side = i < half ? 0 : 1;
      const column = side === 0 ? half - 1 - i : i - half;
      const distance = column / spread;
      const band = Math.max(
        0,
        Math.min(BAND_COUNT - 1, Math.round(distance * (BAND_COUNT - 1)))
      );
      cells[i] = {
        x,
        band,
        side,
        column,
        accum: previousAccum[side][column] || 0,
      };
    }
  };

  const resizeVisualizer = () => {
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width));
    const height = Math.max(1, Math.round(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (width === visualizerWidth && height === visualizerHeight && dpr === visualizerDpr) return;
    const previousWidth = visualizerWidth;
    const previousHeight = visualizerHeight;
    visualizerWidth = width;
    visualizerHeight = height;
    visualizerDpr = dpr;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    baselineGradient = null;
    rebuildCells();
    // The lattice keeps a fixed pitch and stays centered, so shifting live
    // particles by half the width delta keeps every trail on its column.
    if (previousWidth > 0 && previousHeight > 0) {
      const shiftX = (width - previousWidth) / 2;
      const shiftY = height - previousHeight;
      for (const particle of particles) {
        particle.x += shiftX;
        particle.startY += shiftY;
        particle.y += shiftY;
      }
    }
  };

  const spawnParticle = (x, energy, speed, lifetimeFrames, fadeIn) => {
    if (particles.length >= MAX_PARTICLES) return;
    const startY = visualizerHeight - DOT_SIZE - 2;
    particles.push({
      x,
      y: startY,
      startY,
      speed,
      energy,
      life: 0,
      lifetimeFrames,
      fadeIn,
      wobble: Math.random() * Math.PI * 2,
      wobbleSpeed: 0.006 + Math.random() * 0.012,
      wobbleAmp: 0.08 + Math.random() * 0.14,
      seed: Math.random() * Math.PI * 2,
    });
  };

  const emitParticle = (cell, energy) => {
    const speed = RISE_SPEED * (0.9 + Math.random() * 0.2);
    const rise = MIN_RISE + Math.pow(energy, 0.85) * (MAX_RISE - MIN_RISE);
    const lifetimeFrames = Math.min(PARTICLE_LIFETIME * 60, rise / speed);
    const fadeIn = 3 + Math.random() * 3;
    spawnParticle(cell.x, energy, speed, lifetimeFrames, fadeIn);
  };

  const drawFrame = (timestamp) => {
    if (!visualizerWidth || !visualizerHeight) return;

    const ctx = visualizerContext || (visualizerContext = canvas.getContext("2d"));
    if (!ctx) return;

    const width = visualizerWidth;
    const height = visualizerHeight;
    const dt = lastFrameTime ? Math.min(64, timestamp - lastFrameTime) : 16.67;
    lastFrameTime = timestamp;
    const dtScale = Math.max(0.35, Math.min(2.2, dt / 16.667));

    const hasAudio = Boolean(analysers[0] && analysers[1]) && state.playing;
    const gates = [0, 0];
    if (hasAudio) {
      for (let side = 0; side < 2; side++) {
        const node = analysers[side];
        if (!frequencyData[side] || frequencyData[side].length !== node.frequencyBinCount) {
          frequencyData[side] = new Uint8Array(node.frequencyBinCount);
        }
        node.getByteFrequencyData(frequencyData[side]);
      }

      const sampleRate = audioContext ? audioContext.sampleRate : 48000;
      const rangesKey = sampleRate + ":" + analysers[0].fftSize;
      if (!bandRanges.length || bandRangesKey !== rangesKey) {
        bandRanges = computeBandRanges(sampleRate, analysers[0].fftSize);
        bandRangesKey = rangesKey;
      }

      for (let side = 0; side < 2; side++) {
        const node = analysers[side];
        if (typeof node.getFloatTimeDomainData === "function") {
          if (!timeData[side] || timeData[side].length !== node.fftSize) {
            timeData[side] = new Float32Array(node.fftSize);
          }
          node.getFloatTimeDomainData(timeData[side]);
          const samples = timeData[side];
          let sumSquares = 0;
          for (let i = 0; i < samples.length; i++) sumSquares += samples[i] * samples[i];
          const rms = Math.sqrt(sumSquares / samples.length);
          gates[side] =
            rms <= SILENCE_RMS
              ? 0
              : Math.min(1, (rms - SILENCE_RMS) / (FULL_RMS - SILENCE_RMS));
        } else {
          gates[side] = 1;
        }
      }
    }

    for (let side = 0; side < 2; side++) {
      for (let band = 0; band < BAND_COUNT; band++) {
        if (hasAudio && gates[side] > 0 && frequencyData[side] && bandRanges.length) {
          const range = bandRanges[band];
          const start = range[0];
          const end = range[1];
          const data = frequencyData[side];
          let sum = 0;
          let peak = 0;
          for (let bin = start; bin < end; bin++) {
            const value = data[bin];
            sum += value;
            if (value > peak) peak = value;
          }
          const average = sum / (end - start);
          const raw = (average * 0.45 + peak * 0.55) / 255;
          const normalized = Math.max(0, (raw - NOISE_FLOOR) / (1 - NOISE_FLOOR));
          targets[side][band] = Math.min(
            1,
            Math.pow(normalized, LEVEL_CURVE) * LEVEL_GAIN * gates[side]
          );
        } else {
          targets[side][band] = 0;
        }
      }
    }

    if (!reducedMotion) animationTime += dt;

    for (let side = 0; side < 2; side++) {
      for (let band = 0; band < BAND_COUNT; band++) {
        const target = targets[side][band];
        const current = levels[side][band];
        const rate = target > current ? 0.9 : 0.24;
        levels[side][band] = current + (target - current) * Math.min(1, rate * dtScale * 1.6);
      }
    }

    const darkTheme = document.documentElement.getAttribute("data-theme") === "dark";
    const dotColor = darkTheme ? "#ff8472" : "#0b0b0c";
    const alphaScale = PARTICLE_BRIGHTNESS * (darkTheme ? 1 : 0.9);

    ctx.setTransform(visualizerDpr, 0, 0, visualizerDpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    ctx.clearRect(0, 0, width, height);
    ctx.globalCompositeOperation = darkTheme ? "lighter" : "source-over";
    ctx.fillStyle = dotColor;

    if (reducedMotion) {
      // Static histogram fallback for reduced-motion users; audio only.
      if (hasAudio) {
        for (let i = 0; i < cells.length; i++) {
          const cell = cells[i];
          const level = levels[cell.side][cell.band];
          const riseHeight = MIN_RISE + Math.pow(level, 0.85) * (MAX_RISE - MIN_RISE);
          const rows = Math.max(1, Math.floor(riseHeight / 5));
          for (let row = 0; row < rows; row++) {
            const ageFade = Math.max(0.14, 1 - row / (rows + 1));
            const alpha = ageFade * alphaScale * (0.55 + 0.45 * level);
            ctx.globalAlpha = alpha;
            const y = Math.round(height - 2 - DOT_SIZE - row * 5);
            ctx.fillRect(cell.x, y, DOT_SIZE, DOT_SIZE);
          }
        }
        ctx.globalAlpha = 1;
      }
    } else {
      if (!hasAudio) {
        for (let i = 0; i < cells.length; i++) cells[i].accum = 0;
      } else {
        const dtSec = dt / 1000;
        for (let i = 0; i < cells.length; i++) {
          const cell = cells[i];
          const level = levels[cell.side][cell.band];
          const weight = Math.pow(level, 1.35);
          const rate = BASE_EMIT + ENERGY_EMIT * weight;
          cell.accum = Math.min(cell.accum + rate * dtSec, 4);
          while (cell.accum >= 1) {
            if (particles.length >= MAX_PARTICLES) {
              cell.accum = 1;
              break;
            }
            cell.accum -= 1;
            emitParticle(cell, level);
          }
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
        const fadeIn = Math.min(1, particle.life / particle.fadeIn);
        const fadeOut = Math.min(1, (1 - progress) * 2.1);
        const shimmer = 0.86 + 0.14 * Math.sin(animationTime * 0.01 + particle.seed * 5);
        let alpha = fadeIn * fadeOut * shimmer * (0.55 + 0.45 * particle.energy);
        alpha = Math.max(0, Math.min(1, alpha * alphaScale));
        if (alpha <= 0.004) continue;
        const x = Math.round(particle.x + Math.sin(particle.wobble) * particle.wobbleAmp);
        const y = Math.round(particle.y);
        ctx.globalAlpha = alpha;
        ctx.fillRect(x, y, DOT_SIZE, DOT_SIZE);
      }
      ctx.globalAlpha = 1;
    }

    if (!baselineGradient || baselineGradientWidth !== width || baselineGradientDark !== darkTheme) {
      baselineGradient = ctx.createLinearGradient(0, 0, width, 0);
      if (darkTheme) {
        baselineGradient.addColorStop(0, "rgba(250, 104, 98, 0)");
        baselineGradient.addColorStop(0.5, "rgba(255, 158, 132, 0.28)");
        baselineGradient.addColorStop(1, "rgba(250, 104, 98, 0)");
      } else {
        baselineGradient.addColorStop(0, "rgba(11, 11, 12, 0)");
        baselineGradient.addColorStop(0.5, "rgba(11, 11, 12, 0.16)");
        baselineGradient.addColorStop(1, "rgba(11, 11, 12, 0)");
      }
      baselineGradientWidth = width;
      baselineGradientDark = darkTheme;
    }
    ctx.fillStyle = baselineGradient;
    ctx.fillRect(0, height - 2, width, 2);
  };

  // Cap rendering at ~60 fps: on 120/144 Hz displays rAF fires 2-2.4x as often,
  // which buys nothing for this visualizer and doubles the CPU cost while music
  // plays. The interval also doubles as the reduced-motion refresh.
  const MIN_FRAME_MS = 12;

  const tick = (timestamp) => {
    rafId = 0;
    if (!canvas) return;

    const keepGoing = () => state.playing || particles.length > 0;
    const interval = reducedMotion ? 350 : MIN_FRAME_MS;
    if (lastDrawTime && timestamp - lastDrawTime < interval) {
      if (keepGoing()) rafId = window.requestAnimationFrame(tick);
      return;
    }
    lastDrawTime = timestamp;
    drawFrame(timestamp);

    // Keep animating while music plays or emitted particles are still fading;
    // otherwise stop the loop so idle pages do no visualizer work at all.
    if (keepGoing()) {
      rafId = window.requestAnimationFrame(tick);
    } else {
      lastFrameTime = 0;
      lastDrawTime = 0;
    }
  };

  const scheduleTick = () => {
    if (!canvas || rafId) return;
    if (document.visibilityState === "hidden") return;
    rafId = window.requestAnimationFrame(tick);
  };

  if (canvas) {
    resizeVisualizer();
    if (typeof ResizeObserver === "function") {
      const resizeObserver = new ResizeObserver(resizeVisualizer);
      resizeObserver.observe(canvas.parentElement || canvas);
    }
    window.addEventListener("resize", resizeVisualizer, { passive: true });
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") {
        if (rafId) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
        lastFrameTime = 0;
      } else {
        scheduleTick();
      }
    });
    scheduleTick();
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
