(function () {
  "use strict";

  const library = window.MUSIC_LIBRARY;
  const tabs = document.querySelector("#album-tabs");
  const albumTitle = document.querySelector("#album-title");
  const albumMeta = document.querySelector("#album-meta");
  const trackList = document.querySelector("#track-list");
  const playAlbumBtn = document.querySelector("#play-album");
  const musicCount = document.querySelector("#music-count");
  const audio = document.querySelector("#audio");
  const playerBar = document.querySelector("#player-bar");
  const playerTrack = document.querySelector("#player-track");
  const playerAlbum = document.querySelector("#player-album");
  const playToggle = document.querySelector("#play-toggle");
  const prevBtn = document.querySelector("#prev-track");
  const nextBtn = document.querySelector("#next-track");
  const seekBar = document.querySelector("#seek-bar");
  const currentTimeEl = document.querySelector("#current-time");
  const durationEl = document.querySelector("#duration");

  if (!library || !tabs || !trackList || !audio || !playerBar) return;

  const albums = library.albums;
  const state = {
    browsingAlbum: 0,
    currentAlbum: 0,
    currentTrack: 0,
    hasSelection: true,
    playing: false,
  };

  if (musicCount) {
    const trackCount = albums.reduce((total, album) => total + album.tracks.length, 0);
    musicCount.textContent = `${albums.length} releases · ${trackCount} tracks`;
  }

  const formatTime = (seconds) => {
    if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${String(secs).padStart(2, "0")}`;
  };

  const getAlbum = (index) => albums[index] || albums[0];

  const renderTabs = () => {
    tabs.textContent = "";
    albums.forEach((album, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "album-tab" + (index === state.browsingAlbum ? " is-active" : "");
      button.textContent = album.title;
      button.setAttribute("aria-pressed", String(index === state.browsingAlbum));
      button.addEventListener("click", () => selectAlbum(index));
      tabs.appendChild(button);
    });
  };

  const updateActiveRows = () => {
    trackList.querySelectorAll(".track-btn").forEach((button) => {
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
    const album = getAlbum(state.browsingAlbum);
    albumTitle.textContent = album.title;
    albumMeta.textContent = `${album.tracks.length} tracks · ${library.artist}`;
    trackList.textContent = "";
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
      trackList.appendChild(item);
    });
    updateActiveRows();
  };

  const selectAlbum = (index) => {
    state.browsingAlbum = index;
    renderTabs();
    renderTracks();
  };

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

  if (playToggle) playToggle.addEventListener("click", togglePlay);
  if (prevBtn) prevBtn.addEventListener("click", () => stepTrack(-1, state.playing));
  if (nextBtn) nextBtn.addEventListener("click", () => stepTrack(1, state.playing));
  if (playAlbumBtn) {
    playAlbumBtn.addEventListener("click", () => loadTrack(state.browsingAlbum, 0, true));
  }
  if (seekBar) {
    seekBar.addEventListener("input", () => {
      if (!Number.isFinite(audio.duration) || audio.duration <= 0) return;
      audio.currentTime = (Number(seekBar.value) / 1000) * audio.duration;
      currentTimeEl.textContent = formatTime(audio.currentTime);
    });
  }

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

  // Init: show the first album and cue its first track without fetching audio.
  renderTabs();
  renderTracks();
  loadTrack(0, 0, false);
  state.playing = false;
  syncPlayButton();
  updateActiveRows();
  playerBar.hidden = false;
  document.body.classList.add("has-player");
})();
