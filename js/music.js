(function () {
  "use strict";

  const library = window.MUSIC_LIBRARY;
  if (!library || !library.albums || !library.albums.length) return;

  const albums = library.albums;

  function createPlayerBar() {
    const bar = document.createElement("div");
    bar.className = "player-bar";
    bar.id = "player-bar";
    bar.setAttribute("aria-label", "Music player");
    bar.innerHTML = `
      <div class="container player-inner">
        <div class="player-now">
          <span class="player-hex" aria-hidden="true">
            <svg viewBox="0 0 24 24"><path d="M9 18V5l10-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="16" cy="16" r="3"/></svg>
          </span>
          <div class="player-text">
            <p class="player-track" id="player-track"></p>
            <p class="player-album" id="player-album"></p>
          </div>
        </div>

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

  let playerBar = document.getElementById("player-bar");
  if (!playerBar) playerBar = createPlayerBar();

  const audio = playerBar.querySelector("#audio");
  const playerTrack = playerBar.querySelector("#player-track");
  const playerAlbum = playerBar.querySelector("#player-album");
  const playToggle = playerBar.querySelector("#play-toggle");
  const prevBtn = playerBar.querySelector("#prev-track");
  const nextBtn = playerBar.querySelector("#next-track");
  const seekBar = playerBar.querySelector("#seek-bar");
  const currentTimeEl = playerBar.querySelector("#current-time");
  const durationEl = playerBar.querySelector("#duration");

  const state = {
    browsingAlbum: 0,
    currentAlbum: 0,
    currentTrack: 0,
    hasSelection: true,
    playing: false,
  };

  let section = null;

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
    if (!playToggle) return;
    playToggle.classList.toggle("is-playing", state.playing);
    playToggle.setAttribute("aria-label", state.playing ? "Pause" : "Play");
    playToggle.setAttribute("title", state.playing ? "Pause" : "Play");
  };

  const renderTabs = () => {
    if (!section || !section.tabs) return;
    section.tabs.textContent = "";
    albums.forEach((album, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "album-tab" + (index === state.browsingAlbum ? " is-active" : "");
      button.textContent = album.title;
      button.setAttribute("aria-pressed", String(index === state.browsingAlbum));
      button.addEventListener("click", () => selectAlbum(index));
      section.tabs.appendChild(button);
    });
  };

  const updateActiveRows = () => {
    if (!section || !section.trackList || !section.trackList.isConnected) return;
    section.trackList.querySelectorAll(".track-btn").forEach((button) => {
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
  };

  const renderTracks = () => {
    if (!section || !section.trackList) return;
    const album = getAlbum(state.browsingAlbum);
    if (section.albumTitle) section.albumTitle.textContent = album.title;
    if (section.albumMeta) {
      section.albumMeta.textContent = `${album.tracks.length} tracks · ${library.artist}`;
    }
    section.trackList.textContent = "";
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
      section.trackList.appendChild(item);
    });
    updateActiveRows();
  };

  const selectAlbum = (index) => {
    state.browsingAlbum = index;
    renderTabs();
    renderTracks();
  };

  const bindSection = () => {
    const tabs = document.querySelector("#album-tabs");
    const trackList = document.querySelector("#track-list");
    if (!tabs || !trackList) {
      section = null;
      return;
    }

    section = {
      tabs,
      trackList,
      albumTitle: document.querySelector("#album-title"),
      albumMeta: document.querySelector("#album-meta"),
      playAlbumBtn: document.querySelector("#play-album"),
      musicCount: document.querySelector("#music-count"),
    };

    if (section.musicCount) {
      const trackCount = albums.reduce((total, album) => total + album.tracks.length, 0);
      section.musicCount.textContent = `${albums.length} releases · ${trackCount} tracks`;
    }

    if (section.playAlbumBtn) {
      section.playAlbumBtn.addEventListener("click", () => {
        loadTrack(state.browsingAlbum, 0, true);
      });
    }

    if (state.browsingAlbum >= albums.length) state.browsingAlbum = 0;
    renderTabs();
    renderTracks();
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
    updatePlayerMeta();
    updateActiveRows();
    if (shouldPlay) {
      audio.play().catch(() => {
        state.playing = false;
        syncPlayButton();
        updateActiveRows();
      });
    }
  };

  const getCurrentAlbum = () => getAlbum(state.currentAlbum);

  const stepTrack = (direction, shouldPlay) => {
    if (!state.hasSelection) {
      loadTrack(state.browsingAlbum, 0, true);
      return;
    }
    const album = getCurrentAlbum();
    const nextIndex = (state.currentTrack + direction + album.tracks.length) % album.tracks.length;
    loadTrack(state.currentAlbum, nextIndex, shouldPlay);
  };

  const playCurrentOrFirst = () => {
    if (!state.hasSelection) {
      loadTrack(state.browsingAlbum, 0, true);
      return;
    }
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

  audio.addEventListener("play", () => {
    state.playing = true;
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
      seekBar.value = String(Math.round((audio.currentTime / audio.duration) * 1000));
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

  // Init the persistent bar and cue the first track without fetching audio.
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
