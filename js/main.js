/* redward.online — page enhancements, testimonial carousel, and PJAX navigation. */

(function () {
  "use strict";

  const initSkillsSort = () => {
    const skillsList = document.querySelector(".skills");
    const sortButtons = Array.from(document.querySelectorAll("[data-skill-sort]"));
    if (!skillsList || !sortButtons.length) return;

    const rows = Array.from(skillsList.querySelectorAll(".skill"));
    if (!rows.length) return;

    const initialOrder = new Map(rows.map((row, index) => [row, index]));
    const labels = {
      name: "Sort skills by name",
      level: "Sort skills by proficiency",
    };

    const skillName = (row) => {
      const el = row.querySelector(".skill-head span");
      return el ? el.textContent.trim() : "";
    };

    const skillLevel = (row) => {
      const el = row.querySelector(".skill-value");
      const value = el ? parseFloat(el.textContent) : 0;
      return Number.isFinite(value) ? value : 0;
    };

    let activeKey = null;
    let direction = "asc";

    const compare = (a, b, key) => {
      let result;
      if (key === "name") {
        result = skillName(a).localeCompare(skillName(b), undefined, {
          sensitivity: "base",
          numeric: true,
        });
      } else {
        result = skillLevel(a) - skillLevel(b);
        if (result === 0) {
          result = skillName(a).localeCompare(skillName(b), undefined, {
            sensitivity: "base",
            numeric: true,
          });
        }
      }
      if (direction === "desc") result = -result;
      if (result === 0) {
        result = (initialOrder.get(a) || 0) - (initialOrder.get(b) || 0);
      }
      return result;
    };

    const applySort = (key, nextDirection) => {
      activeKey = key;
      direction = nextDirection;
      const sorted = rows.slice().sort((a, b) => compare(a, b, key));
      sorted.forEach((row) => skillsList.appendChild(row));

      sortButtons.forEach((button) => {
        const isActive = button.dataset.skillSort === key;
        button.classList.toggle("is-active", isActive);
        button.setAttribute("aria-pressed", String(isActive));
        if (isActive) {
          button.dataset.dir = direction;
          const label =
            labels[key] + (direction === "asc" ? ", ascending" : ", descending");
          button.setAttribute("aria-label", label);
          button.title = label;
        } else {
          delete button.dataset.dir;
          const label = labels[key] || "Sort skills";
          button.setAttribute("aria-label", label);
          button.title = label;
        }
      });
    };

    sortButtons.forEach((button) => {
      button.addEventListener("click", () => {
        const key = button.dataset.skillSort;
        if (key !== "name" && key !== "level") return;
        let nextDirection;
        if (activeKey === key) {
          nextDirection = direction === "asc" ? "desc" : "asc";
        } else {
          nextDirection = key === "level" ? "desc" : "asc";
        }
        applySort(key, nextDirection);
      });
    });
  };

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

      if (worksGrid) {
        worksGrid.hidden = filter === "music";
        worksGrid.dataset.filter = filter;
      }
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
    const prevButton = lightbox.querySelector("[data-lightbox-prev]");
    const nextButton = lightbox.querySelector("[data-lightbox-next]");
    const triggers = Array.from(document.querySelectorAll("a[data-lightbox]"));
    let currentIndex = -1;

    const closeLightbox = () => {
      if (lightbox.open) lightbox.close();
    };

    const updateNav = () => {
      if (prevButton) prevButton.disabled = currentIndex <= 0;
      if (nextButton) nextButton.disabled = currentIndex >= triggers.length - 1;
    };

    const showImage = (index) => {
      const trigger = triggers[index];
      if (!trigger) return;
      const fullImage = trigger.getAttribute("href");
      const innerImage = trigger.querySelector("img");
      if (!fullImage) return;

      currentIndex = index;
      lightboxImage.src = fullImage;
      lightboxImage.alt = (innerImage && innerImage.alt) || "";
      lightboxCaption.textContent = trigger.dataset.caption || lightboxImage.alt || "";
      updateNav();
      if (!lightbox.open) lightbox.showModal();
    };

    const stepImage = (delta) => {
      if (currentIndex < 0) return;
      const next = currentIndex + delta;
      if (next < 0 || next >= triggers.length) return;
      showImage(next);
    };

    triggers.forEach((trigger, index) => {
      trigger.addEventListener("click", (event) => {
        const fullImage = trigger.getAttribute("href");
        if (!fullImage) return;
        event.preventDefault();
        showImage(index);
      });
    });

    if (closeButton) closeButton.addEventListener("click", closeLightbox);
    if (prevButton) prevButton.addEventListener("click", () => stepImage(-1));
    if (nextButton) nextButton.addEventListener("click", () => stepImage(1));

    lightbox.addEventListener("keydown", (event) => {
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        stepImage(-1);
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        stepImage(1);
      }
    });

    lightbox.addEventListener("click", (event) => {
      if (event.target === lightbox) closeLightbox();
    });
  };

  const initTestimonialCarousel = () => {
    const carousel = document.querySelector("[data-carousel]");
    if (!carousel) return;

    const viewport = carousel.querySelector(".testimonial-viewport");
    const track = carousel.querySelector(".testimonial-track");
    const slides = Array.from(carousel.querySelectorAll(".testimonial-slide"));
    const prevBtn = carousel.querySelector("[data-carousel-prev]");
    const nextBtn = carousel.querySelector("[data-carousel-next]");
    const countEl = carousel.querySelector("[data-carousel-count]");
    const status = carousel.querySelector("[data-carousel-status]");

    if (!viewport || !track || !slides.length) return;

    let index = 0;
    let dragStartX = null;
    let dragDelta = 0;
    let isDragging = false;

    const clamp = (value) => Math.max(0, Math.min(slides.length - 1, value));

    const setTransform = (offset = 0) => {
      track.style.transform = `translate3d(calc(${index * -100}% + ${offset}px), 0, 0)`;
    };

    const update = () => {
      setTransform(0);
      slides.forEach((slide, slideIndex) => {
        const active = slideIndex === index;
        slide.classList.toggle("is-active", active);
        slide.setAttribute("aria-hidden", String(!active));
        if ("inert" in slide) slide.inert = !active;
      });
      if (prevBtn) prevBtn.disabled = index === 0;
      if (nextBtn) nextBtn.disabled = index === slides.length - 1;
      if (countEl) {
        countEl.textContent = `${String(index + 1).padStart(2, "0")} / ${String(slides.length).padStart(2, "0")}`;
      }
      if (status) {
        const name = slides[index].querySelector("h2");
        status.textContent = `Testimonial ${index + 1} of ${slides.length}${
          name ? `: ${name.textContent}` : ""
        }`;
      }
    };

    const goTo = (target) => {
      index = clamp(target);
      update();
    };

    if (prevBtn) prevBtn.addEventListener("click", () => goTo(index - 1));
    if (nextBtn) nextBtn.addEventListener("click", () => goTo(index + 1));

    viewport.addEventListener("pointerdown", (event) => {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      dragStartX = event.clientX;
      dragDelta = 0;
      isDragging = true;
      viewport.classList.add("is-dragging");
      track.classList.add("is-dragging");
      if (viewport.setPointerCapture) {
        try {
          viewport.setPointerCapture(event.pointerId);
        } catch (error) {
          /* Pointer capture is optional. */
        }
      }
    });

    viewport.addEventListener("pointermove", (event) => {
      if (!isDragging || dragStartX === null) return;
      dragDelta = event.clientX - dragStartX;
      const atStart = index === 0 && dragDelta > 0;
      const atEnd = index === slides.length - 1 && dragDelta < 0;
      const offset = atStart || atEnd ? dragDelta * 0.35 : dragDelta;
      setTransform(offset);
    });

    const endDrag = () => {
      if (!isDragging) return;
      isDragging = false;
      dragStartX = null;
      viewport.classList.remove("is-dragging");
      track.classList.remove("is-dragging");
      const threshold = Math.max(40, Math.min(90, (viewport.clientWidth || 600) * 0.16));
      if (dragDelta < -threshold) index = clamp(index + 1);
      else if (dragDelta > threshold) index = clamp(index - 1);
      dragDelta = 0;
      update();
    };

    viewport.addEventListener("pointerup", endDrag);
    viewport.addEventListener("pointercancel", endDrag);
    viewport.addEventListener("lostpointercapture", endDrag);

    carousel.addEventListener("keydown", (event) => {
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        goTo(index - 1);
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        goTo(index + 1);
      } else if (event.key === "Home") {
        event.preventDefault();
        goTo(0);
      } else if (event.key === "End") {
        event.preventDefault();
        goTo(slides.length - 1);
      }
    });

    update();
  };

  const ensureThemeToggle = () => {
    const headerToggle = document.querySelector(".site-header [data-theme-toggle]");
    const floating = document.querySelector(".theme-toggle--floating");
    if (headerToggle) {
      if (floating) floating.remove();
      return;
    }
    if (floating) return;
    const button = document.createElement("button");
    button.className = "theme-toggle theme-toggle--floating";
    button.type = "button";
    button.setAttribute("data-theme-toggle", "");
    button.innerHTML =
      '<svg class="icon-moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/></svg>' +
      '<svg class="icon-sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
    document.body.appendChild(button);
  };

  const initTheme = () => {
    ensureThemeToggle();
    const isDark = document.documentElement.getAttribute("data-theme") === "dark";
    const label = isDark ? "Switch to light mode" : "Switch to dark mode";
    document.querySelectorAll("[data-theme-toggle]").forEach((button) => {
      button.setAttribute("aria-pressed", String(isDark));
      button.setAttribute("aria-label", label);
      button.title = label;
    });
  };

  const INJECT_STORAGE_KEYS = ["redward-inject-v1", "redward-extract-v1"];
  const INJECT_COMPLETE_KEYS = ["redward-inject-complete", "redward-extract-complete"];
  const INJECT_PACKET_IDS = [
    "sysadmin",
    "worm",
    "rootkit",
    "corpai",
    "keyA",
    "keyB",
    "payloadA",
    "payloadB",
  ];

  const isInjectionComplete = () => {
    try {
      if (INJECT_COMPLETE_KEYS.some((key) => localStorage.getItem(key) === "1")) {
        return true;
      }
      return INJECT_STORAGE_KEYS.some((key) => {
        const raw = localStorage.getItem(key);
        if (!raw) return false;
        const data = JSON.parse(raw);
        if (!data || !Array.isArray(data.dest)) return false;
        const dest = new Set(data.dest);
        return INJECT_PACKET_IDS.every((id) => dest.has(id));
      });
    } catch (error) {
      return false;
    }
  };

  const ASSEMBLE_STORAGE_KEY = "redward-assemble-v1";
  const ASSEMBLE_COMPLETE_KEY = "redward-assemble-complete";

  const isAssemblyComplete = () => {
    try {
      if (localStorage.getItem(ASSEMBLE_COMPLETE_KEY) === "1") return true;
      const raw = localStorage.getItem(ASSEMBLE_STORAGE_KEY);
      if (!raw) return false;
      const data = JSON.parse(raw);
      return Boolean(data && data.status === "won");
    } catch (error) {
      return false;
    }
  };

  const EXFIL_STORAGE_KEY = "redward-exfil-v1";
  const EXFIL_COMPLETE_KEY = "redward-exfil-complete";

  const isExfilComplete = () => {
    try {
      if (localStorage.getItem(EXFIL_COMPLETE_KEY) === "1") return true;
      const raw = localStorage.getItem(EXFIL_STORAGE_KEY);
      if (!raw) return false;
      const data = JSON.parse(raw);
      return Boolean(data && data.status === "won");
    } catch (error) {
      return false;
    }
  };

  const PROTEIN_STORAGE_KEY = "redward-protein-v1";
  const PROTEIN_COMPLETE_KEY = "redward-protein-complete";

  const isProteinComplete = () => {
    try {
      if (localStorage.getItem(PROTEIN_COMPLETE_KEY) === "1") return true;
      const raw = localStorage.getItem(PROTEIN_STORAGE_KEY);
      if (!raw) return false;
      const data = JSON.parse(raw);
      return Boolean(data && data.status === "won");
    } catch (error) {
      return false;
    }
  };

  const INTAKE_STORAGE_KEY = "redward-intake-v1";
  const INTAKE_COMPLETE_KEY = "redward-intake-complete";

  const isIntakeComplete = () => {
    try {
      if (localStorage.getItem(INTAKE_COMPLETE_KEY) === "1") return true;
      const raw = localStorage.getItem(INTAKE_STORAGE_KEY);
      if (!raw) return false;
      const data = JSON.parse(raw);
      return Boolean(data && data.status === "cleared");
    } catch (error) {
      return false;
    }
  };

  const initSecretIcon = () => {
    const injectionComplete = isInjectionComplete();
    document.querySelectorAll("[data-secret-icon]").forEach((icon) => {
      icon.classList.toggle("is-complete", injectionComplete);
    });
    const assemblyComplete = isAssemblyComplete();
    document.querySelectorAll("[data-assemble-icon]").forEach((icon) => {
      icon.classList.toggle("is-complete", assemblyComplete);
    });
    const exfilComplete = isExfilComplete();
    document.querySelectorAll("[data-exfil-icon]").forEach((icon) => {
      icon.classList.toggle("is-complete", exfilComplete);
    });
    const proteinComplete = isProteinComplete();
    document.querySelectorAll("[data-protein-icon]").forEach((icon) => {
      icon.classList.toggle("is-complete", proteinComplete);
    });
    const intakeComplete = isIntakeComplete();
    document.querySelectorAll("[data-intake-icon]").forEach((icon) => {
      icon.classList.toggle("is-complete", intakeComplete);
    });
  };

  const initPage = () => {
    initSkillsSort();
    initWorksFilter();
    initVideoCards();
    initLightbox();
    initTestimonialCarousel();
    initTheme();
    initSecretIcon();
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
      const toggle = event.target && event.target.closest ? event.target.closest("[data-theme-toggle]") : null;
      if (!toggle) return;
      const isDark = document.documentElement.getAttribute("data-theme") === "dark";
      const nextTheme = isDark ? "light" : "dark";
      if (nextTheme === "dark") document.documentElement.setAttribute("data-theme", "dark");
      else document.documentElement.removeAttribute("data-theme");
      try {
        localStorage.setItem("redward-theme", nextTheme);
      } catch (error) {
        /* Storage can be unavailable in private modes. */
      }
      initTheme();
    });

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
      if (link.hasAttribute("data-no-pjax")) return;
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

  window.addEventListener("pageshow", () => {
    initSecretIcon();
  });

  window.addEventListener("storage", (event) => {
    if (
      event.key === null ||
      INJECT_COMPLETE_KEYS.includes(event.key) ||
      INJECT_STORAGE_KEYS.includes(event.key) ||
      event.key === ASSEMBLE_COMPLETE_KEY ||
      event.key === ASSEMBLE_STORAGE_KEY ||
      event.key === EXFIL_COMPLETE_KEY ||
      event.key === EXFIL_STORAGE_KEY ||
      event.key === PROTEIN_COMPLETE_KEY ||
      event.key === PROTEIN_STORAGE_KEY ||
      event.key === INTAKE_COMPLETE_KEY ||
      event.key === INTAKE_STORAGE_KEY
    ) {
      initSecretIcon();
    }
  });
})();
