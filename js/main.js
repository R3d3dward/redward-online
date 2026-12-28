/* redward.online — page enhancements, testimonial carousel, and PJAX navigation. */

(function () {
  "use strict";

  const initWorksFilter = () => {
    const filterButtons = Array.from(document.querySelectorAll(".filter-btn"));
    const workItems = Array.from(document.querySelectorAll(".work-item"));
    const worksGrid = document.querySelector(".works-grid");
    const musicSection = document.querySelector(".music-section");
    const emptyNotice = document.querySelector(".works-empty");

    if (!filterButtons.length || !workItems.length) return;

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
  };

  const initVideoCards = () => {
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
  };

  const initLightbox = () => {
    const lightbox = document.querySelector("#lightbox");
    if (!lightbox || typeof lightbox.showModal !== "function") return;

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
  };

  const initPage = () => {
    initWorksFilter();
    initVideoCards();
    initLightbox();
  };

  const META_SELECTORS = [
    'meta[name="description"]',
    'link[rel="canonical"]',
    'meta[property="og:title"]',
    'meta[property="og:description"]',
    'meta[property="og:url"]',
  ];

  const syncMeta = (doc) => {
    document.title = doc.title;
    META_SELECTORS.forEach((selector) => {
      const source = doc.querySelector(selector);
      if (!source) return;
      const existing = document.head.querySelector(selector);
      const node = document.importNode(source, true);
      if (existing) existing.replaceWith(node);
      else document.head.appendChild(node);
    });
  };

  let navigating = false;

  const navigate = async (url, pushHistory) => {
    if (navigating) return;
    navigating = true;

    try {
      const response = await fetch(url, { headers: { "X-PJAX": "true" } });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const html = await response.text();
      const doc = new DOMParser().parseFromString(html, "text/html");
      const newMain = doc.querySelector("#main");
      if (!newMain) throw new Error("Missing main content");

      const currentMain = document.querySelector("#main");
      const currentHeader = document.querySelector(".site-header");
      const newHeader = doc.querySelector(".site-header");

      if (newHeader) {
        const headerNode = document.importNode(newHeader, true);
        if (currentHeader) currentHeader.replaceWith(headerNode);
        else document.body.insertBefore(headerNode, currentMain);
      } else if (currentHeader) {
        currentHeader.remove();
      }

      const mainNode = document.importNode(newMain, true);
      currentMain.replaceWith(mainNode);

      const currentFooter = document.querySelector(".site-footer");
      const newFooter = doc.querySelector(".site-footer");
      if (newFooter) {
        const footerNode = document.importNode(newFooter, true);
        if (currentFooter) currentFooter.replaceWith(footerNode);
        else document.body.insertBefore(footerNode, document.querySelector("#player-bar") || null);
      } else if (currentFooter) {
        currentFooter.remove();
      }

      const hadPlayer = document.body.classList.contains("has-player");
      document.body.className = doc.body.className;
      if (hadPlayer) document.body.classList.add("has-player");

      syncMeta(doc);

      if (pushHistory) history.pushState({}, "", url);
      window.scrollTo({ top: 0, left: 0, behavior: "auto" });
      initPage();
      document.dispatchEvent(new CustomEvent("redward:pagechange"));

      const heading = document.querySelector("#main h1");
      if (heading) {
        heading.setAttribute("tabindex", "-1");
        heading.focus({ preventScroll: true });
      }
    } catch (error) {
      window.location.href = url;
    } finally {
      navigating = false;
    }
  };

  const initPjax = () => {
    history.replaceState({}, "", window.location.href);

    document.addEventListener("click", (event) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }

      const link = event.target.closest("a[href]");
      if (!link) return;

      const target = link.getAttribute("target");
      if (target && target !== "_self") return;
      if (link.hasAttribute("download")) return;
      if (link.dataset.lightbox !== undefined) return;
      if (link.classList.contains("work-card--video")) return;

      const href = link.getAttribute("href");
      if (!href || href.startsWith("#") || href.startsWith("mailto:") || href.startsWith("tel:")) {
        return;
      }

      const url = new URL(link.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      if (!url.pathname.endsWith(".html") && !url.pathname.endsWith("/")) return;

      if (url.pathname === window.location.pathname && url.search === window.location.search) {
        event.preventDefault();
        window.scrollTo({ top: 0, behavior: "auto" });
        return;
      }

      event.preventDefault();
      navigate(url.href, true);
    });

    window.addEventListener("popstate", () => {
      navigate(window.location.href, false);
    });
  };

  document.addEventListener("DOMContentLoaded", () => {
    initPage();
    initPjax();
  });
})();
