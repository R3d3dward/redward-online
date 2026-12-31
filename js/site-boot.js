/* redward.online — early page boot.
   Loaded as an external same-origin head script so it runs under the strict
   CSP (which blocks inline scripts). It hides particle titles before first
   paint, primes particle images, and restores the saved theme where allowed. */
(function () {
  "use strict";

  var root = document.documentElement;
  var reduced =
    window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  if (!reduced) {
    root.classList.add("particle-titles-loading");
    window.setTimeout(function () {
      if (root.classList.contains("particle-titles-ready")) return;
      root.classList.remove("particle-titles-loading");
    }, 4000);
  }

  root.classList.add("has-particles");
  window.setTimeout(function () {
    if (root.classList.contains("particles-ready")) return;
    root.classList.remove("has-particles");
    var pending = document.querySelectorAll("img[data-particle-image]");
    for (var i = 0; i < pending.length; i++) {
      var src =
        pending[i].getAttribute("data-particle-src") ||
        pending[i].getAttribute("data-particle-srcs");
      if (src) {
        pending[i].setAttribute(
          "src",
          src.split(",")[0].replace(/^\s+|\s+$/g, "")
        );
      }
    }
  }, 4000);

  try {
    if (!root.hasAttribute("data-theme-locked")) {
      var saved = localStorage.getItem("redward-theme");
      if (saved === "light") root.removeAttribute("data-theme");
    }
  } catch (error) {}
})();
