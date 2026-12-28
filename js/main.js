/* redward.online — small progressive enhancements, no dependencies. */

document.addEventListener("DOMContentLoaded", () => {
  /* Works filter */
  const filterButtons = Array.from(document.querySelectorAll(".filter-btn"));
  const workItems = Array.from(document.querySelectorAll(".work-item"));
  const worksGrid = document.querySelector(".works-grid");
  const musicSection = document.querySelector(".music-section");
  const emptyNotice = document.querySelector(".works-empty");

  if (filterButtons.length && workItems.length) {
    const applyFilter = (filter) => {
      let visibleCount = 0;

      workItems.forEach((item) => {
        const matches = filter === "all" || item.dataset.category === filter;
        item.hidden = !matches;
        if (matches) visibleCount += 1;
      });

      if (worksGrid) worksGrid.hidden = filter === "music";
      if (musicSection) musicSection.hidden = !(filter === "all" || filter === "music");

      filterButtons.forEach((button) => {
        const isActive = button.dataset.filter === filter;
        button.classList.toggle("is-active", isActive);
        button.setAttribute("aria-pressed", String(isActive));
      });

      if (emptyNotice) emptyNotice.hidden = visibleCount > 0 || filter === "music";
    };

    filterButtons.forEach((button) => {
      button.addEventListener("click", () => applyFilter(button.dataset.filter || "all"));
    });

    applyFilter("all");
  }

  /* Prevent multiple audio tracks playing at once */
  const audioPlayers = Array.from(document.querySelectorAll("audio"));

  audioPlayers.forEach((player) => {
    player.addEventListener("play", () => {
      audioPlayers.forEach((other) => {
        if (other !== player && !other.paused) other.pause();
      });
    });
  });

  /* Click-to-play YouTube cards (anchors still open YouTube without JS) */
  document.querySelectorAll("a.work-card--video").forEach((link) => {
    link.addEventListener("click", (event) => {
      const videoId = link.dataset.videoId;
      if (!videoId || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

      event.preventDefault();

      const card = document.createElement("article");
      card.className = "work-card work-card--video";

      const media = document.createElement("div");
      media.className = "work-media work-media--video";

      const iframe = document.createElement("iframe");
      iframe.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?autoplay=1&rel=0`;
      iframe.title = link.dataset.videoTitle || "YouTube video";
      iframe.loading = "lazy";
      iframe.allow =
        "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share";
      iframe.allowFullscreen = true;
      iframe.referrerPolicy = "strict-origin-when-cross-origin";

      media.appendChild(iframe);
      card.appendChild(media);

      const body = link.querySelector(".work-body");
      if (body) card.appendChild(body.cloneNode(true));

      link.replaceWith(card);
    });
  });

  /* Lightweight image lightbox using <dialog> (anchors still work without JS) */
  const lightbox = document.querySelector("#lightbox");

  if (lightbox && typeof lightbox.showModal === "function") {
    const lightboxImage = lightbox.querySelector("img");
    const lightboxCaption = lightbox.querySelector("figcaption");
    const closeButton = lightbox.querySelector(".lightbox-close");

    const closeLightbox = () => {
      if (lightbox.open) lightbox.close();
    };

    document.querySelectorAll("a[data-lightbox]").forEach((trigger) => {
      trigger.addEventListener("click", (event) => {
        const fullImage = trigger.getAttribute("href");
        const innerImage = trigger.querySelector("img");

        if (!fullImage) return;
        event.preventDefault();

        lightboxImage.src = fullImage;
        lightboxImage.alt = (innerImage && innerImage.alt) || "";
        lightboxCaption.textContent = trigger.dataset.caption || lightboxImage.alt || "";
        lightbox.showModal();
      });
    });

    if (closeButton) closeButton.addEventListener("click", closeLightbox);

    lightbox.addEventListener("click", (event) => {
      if (event.target === lightbox) closeLightbox();
    });
  }
});
