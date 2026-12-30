/* POCKETS // ASSEMBLE — self assembly (mastermind-style ordering puzzle).
   Players bind eight unique components into the correct sequence. Each
   submission reports only how many slots are correct. Two limited-use tools
   (spot check and permanent monitor) give positional feedback. Ten failed
   submissions ends the session. */
(function () {
  "use strict";

  const COMPONENTS = [
    {
      id: "external",
      short: "EXT",
      name: "External Stimuli Signaling",
      description: "Reads changes in the world outside the body and carries them inward.",
      icon: "external",
    },
    {
      id: "intero",
      short: "INT",
      name: "Interoceptive Signaling",
      description: "Monitors the body's internal state: heartbeat, breath, temperature, and pressure.",
      icon: "intero",
    },
    {
      id: "sensory",
      short: "SEN",
      name: "Sensory Signal Processing / Interpretation",
      description: "Turns raw sensory input into structured perceptions the system can use.",
      icon: "sensory",
    },
    {
      id: "attention",
      short: "ATT",
      name: "Attention / Access System",
      description: "Selects which signals reach awareness and blocks the rest at the gate.",
      icon: "attention",
    },
    {
      id: "ipseity",
      short: "IPS",
      name: "Ipseity / Agency Complex",
      description: "Maintains the sense of being a self who authors its own actions.",
      icon: "ipseity",
    },
    {
      id: "memory",
      short: "MEM",
      name: "Working Memory",
      description: "Holds a small set of active representations online while they are needed.",
      icon: "memory",
    },
    {
      id: "meta",
      short: "MET",
      name: "Metacognitive Staging",
      description: "Monitors and evaluates the system's own thinking so it can adjust its strategy.",
      icon: "meta",
    },
    {
      id: "motivation",
      short: "MOT",
      name: "Motivational Drivers",
      description: "Sets goals, assigns value, and pushes the system toward action.",
      icon: "motivation",
    },
  ];

  // The order the fragments must be bound in to bring the self online.
  const SECRET = [
    "external",
    "intero",
    "sensory",
    "attention",
    "memory",
    "motivation",
    "ipseity",
    "meta",
  ];

  const COMPONENT_BY_ID = new Map(COMPONENTS.map((component) => [component.id, component]));
  const SLOT_COUNT = 8;
  const MAX_ATTEMPTS = 10;
  const SPOT_CHECK_USES = 2;
  const MONITOR_USES = 1;
  const STORAGE_KEY = "redward-assemble-v1";
  const COMPLETE_KEY = "redward-assemble-complete";

  /* ---------- DOM ---------- */

  const slotsEl = document.querySelector("[data-slots]");
  const bankEl = document.querySelector("[data-bank]");
  const bankCountEl = document.querySelector("[data-bank-count]");
  const trialsEl = document.querySelector("[data-trials]");
  const trialsMetaEl = document.querySelector("[data-trials-meta]");
  const hintEl = document.querySelector("[data-sequence-hint]");
  const statusEl = document.querySelector("[data-status]");
  const abilityHintEl = document.querySelector("[data-ability-hint]");
  const submitBtn = document.querySelector("[data-submit]");
  const spotBtn = document.querySelector('[data-tool="spot"]');
  const monitorBtn = document.querySelector('[data-tool="monitor"]');
  const winEl = document.querySelector("[data-win]");
  const winTitleEl = document.querySelector("[data-win-title]");
  const winStatsEl = document.querySelector("[data-win-stats]");
  const failEl = document.querySelector("[data-fail]");
  const failTitleEl = document.querySelector("[data-fail-title]");
  const failStatsEl = document.querySelector("[data-fail-stats]");

  /* ---------- State ---------- */

  let placement = Array(SLOT_COUNT).fill(null);
  let guesses = [];
  let spotChecks = {};
  let monitored = [];
  let spotsLeft = SPOT_CHECK_USES;
  let monitorsLeft = MONITOR_USES;
  let status = "playing";
  let selected = null;
  let activeTool = null;

  const prefersReducedMotion = () =>
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  /* ---------- Persistence ---------- */

  const save = () => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          placement,
          guesses,
          spotChecks,
          monitored,
          spotsLeft,
          monitorsLeft,
          status,
        })
      );
    } catch (error) {
      /* Storage may be unavailable; the session just won't persist. */
    }
  };

  const clearSaved = () => {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (error) {
      /* ignore */
    }
  };

  const markComplete = () => {
    try {
      if (localStorage.getItem(COMPLETE_KEY) !== "1") {
        localStorage.setItem(COMPLETE_KEY, "1");
      }
    } catch (error) {
      /* ignore */
    }
  };

  const load = () => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const data = JSON.parse(raw);
      if (!data || !Array.isArray(data.placement)) return;

      const nextPlacement = Array(SLOT_COUNT).fill(null);
      const seen = new Set();
      data.placement.slice(0, SLOT_COUNT).forEach((id, index) => {
        if (typeof id === "string" && COMPONENT_BY_ID.has(id) && !seen.has(id)) {
          nextPlacement[index] = id;
          seen.add(id);
        }
      });
      placement = nextPlacement;

      guesses = Array.isArray(data.guesses)
        ? data.guesses
            .filter((guess) => guess && Array.isArray(guess.placement) && Number.isFinite(guess.correct))
            .slice(-MAX_ATTEMPTS)
            .map((guess) => ({
              placement: guess.placement
                .slice(0, SLOT_COUNT)
                .map((id) => (COMPONENT_BY_ID.has(id) ? id : null)),
              correct: Math.max(0, Math.min(SLOT_COUNT, Math.trunc(guess.correct))),
            }))
        : [];

      spotsLeft = Number.isFinite(data.spotsLeft)
        ? Math.max(0, Math.min(SPOT_CHECK_USES, Math.trunc(data.spotsLeft)))
        : SPOT_CHECK_USES;
      monitorsLeft = Number.isFinite(data.monitorsLeft)
        ? Math.max(0, Math.min(MONITOR_USES, Math.trunc(data.monitorsLeft)))
        : MONITOR_USES;

      monitored = Array.isArray(data.monitored)
        ? Array.from(
            new Set(
              data.monitored.filter(
                (value) => Number.isInteger(value) && value >= 0 && value < SLOT_COUNT
              )
            )
          )
        : [];

      spotChecks = {};
      if (data.spotChecks && typeof data.spotChecks === "object") {
        Object.keys(data.spotChecks).forEach((key) => {
          const slot = Number(key);
          const value = data.spotChecks[key];
          if (!Number.isInteger(slot) || slot < 0 || slot >= SLOT_COUNT) return;
          if (
            value &&
            typeof value.id === "string" &&
            COMPONENT_BY_ID.has(value.id) &&
            typeof value.correct === "boolean"
          ) {
            spotChecks[slot] = { id: value.id, correct: value.correct };
          }
        });
      }

      status = data.status === "won" || data.status === "failed" ? data.status : "playing";
    } catch (error) {
      /* ignore malformed saves */
    }
  };

  /* ---------- Rendering ---------- */

  const initOutcomeTitles = () => {
    if (window.ParticleText && typeof window.ParticleText.initPageTitles === "function") {
      window.ParticleText.initPageTitles();
    }
  };

  const makeFragmentIcon = (iconId) => {
    if (window.FragmentIcons && typeof window.FragmentIcons.createCanvas === "function") {
      return window.FragmentIcons.createCanvas(iconId);
    }
    const canvas = document.createElement("canvas");
    canvas.className = "fragment-icon";
    canvas.width = 120;
    canvas.height = 120;
    canvas.setAttribute("aria-hidden", "true");
    return canvas;
  };

  const renderSlots = () => {
    if (!slotsEl) return;
    slotsEl.textContent = "";
    for (let index = 0; index < SLOT_COUNT; index++) {
      const li = el("li", "slot-item");
      const button = el("button", "slot");
      button.type = "button";
      button.dataset.slot = String(index);
      button.disabled = status !== "playing";

      const id = placement[index];
      const component = id ? COMPONENT_BY_ID.get(id) : null;
      if (id) button.classList.add("is-filled");
      if (selected && selected.from === index) button.classList.add("is-source");
      if (selected && selected.from !== index) button.classList.add("is-targetable");
      if (activeTool) button.classList.add("is-probe-target");
      button.setAttribute(
        "aria-label",
        `Slot ${index + 1}: ${component ? component.name : "empty"}`
      );

      button.appendChild(el("span", "slot-index", String(index + 1).padStart(2, "0")));
      if (component) {
        button.appendChild(makeFragmentIcon(component.icon));
      } else {
        button.appendChild(el("span", "fragment-icon fragment-icon--empty"));
      }

      const body = el("span", "slot-body");
      if (component) {
        body.appendChild(el("span", "slot-name", component.name));
        body.appendChild(el("span", "slot-desc", component.description));
      } else {
        body.appendChild(el("span", "slot-empty", "[ unassigned ]"));
      }
      button.appendChild(body);

      const diagnostics = el("span", "slot-diagnostics");
      if (monitored.includes(index)) {
        const right = Boolean(id && id === SECRET[index]);
        const className = id
          ? right
            ? "diag diag--mon is-right"
            : "diag diag--mon is-wrong"
          : "diag diag--mon is-pending";
        diagnostics.appendChild(
          el(
            "span",
            className,
            id ? `MON ${right ? "RIGHT" : "WRONG"}` : "MON WAIT"
          )
        );
      }
      const spot = spotChecks[index];
      if (spot && id && spot.id === id) {
        diagnostics.appendChild(
          el(
            "span",
            `diag diag--spot ${spot.correct ? "is-right" : "is-wrong"}`,
            `SPOT ${spot.correct ? "RIGHT" : "WRONG"}`
          )
        );
      }
      if (diagnostics.childNodes.length) button.appendChild(diagnostics);

      li.appendChild(button);
      slotsEl.appendChild(li);
    }
  };

  const renderBank = () => {
    if (!bankEl) return;
    bankEl.textContent = "";
    const available = COMPONENTS.filter((component) => !placement.includes(component.id));
    if (!available.length) {
      bankEl.appendChild(el("li", "bank-empty", "// all components assigned"));
    }
    available.forEach((component) => {
      const li = el("li", "bank-item");
      const button = el("button", "component");
      button.type = "button";
      button.dataset.component = component.id;
      button.disabled = status !== "playing";
      const isSelected = Boolean(
        selected && selected.from === null && selected.id === component.id
      );
      button.classList.toggle("is-selected", isSelected);
      button.setAttribute("aria-pressed", String(isSelected));
      button.appendChild(makeFragmentIcon(component.icon));
      const body = el("span", "component-body");
      body.appendChild(el("span", "component-name", component.name));
      body.appendChild(el("span", "component-desc", component.description));
      button.appendChild(body);
      li.appendChild(button);
      bankEl.appendChild(li);
    });
    if (bankCountEl) {
      bankCountEl.textContent = `${available.length} remaining`;
    }
  };

  const renderHud = () => {
    const last = guesses.length ? guesses[guesses.length - 1] : null;
    document.querySelectorAll("[data-attempts]").forEach((node) => {
      node.textContent = String(guesses.length);
    });
    document.querySelectorAll("[data-last-score]").forEach((node) => {
      node.textContent = last ? `${last.correct} / ${SLOT_COUNT}` : "—";
    });
    document.querySelectorAll("[data-spots-left]").forEach((node) => {
      node.textContent = String(spotsLeft);
    });
    document.querySelectorAll("[data-monitors-left]").forEach((node) => {
      node.textContent = String(monitorsLeft);
    });

    if (hintEl) {
      let text = "";
      if (status === "won") {
        text = "Sequence accepted. Self online.";
      } else if (status === "failed") {
        text = "Assembly failed. Purge the session to try again.";
      } else if (activeTool === "spot") {
        text = "SPOT CHECK armed — choose a slot to verify.";
      } else if (activeTool === "monitor") {
        text = "MONITOR armed — choose a slot to attach it.";
      } else if (selected && selected.from !== null) {
        text = `MOVING ${COMPONENT_BY_ID.get(selected.id).short} — choose a destination slot.`;
      } else if (selected && selected.from === null) {
        text = `PLACING ${COMPONENT_BY_ID.get(selected.id).short} — choose a slot.`;
      } else if (placement.includes(null)) {
        const placed = placement.filter(Boolean).length;
        text = `Assign all eight components to submit a sequence. (${placed} / ${SLOT_COUNT} placed)`;
      } else {
        text = "Sequence ready — submit to evaluate.";
      }
      hintEl.textContent = text;
    }

    if (abilityHintEl) {
      if (status !== "playing") {
        abilityHintEl.textContent = "Diagnostic tools offline.";
      } else if (activeTool === "spot") {
        abilityHintEl.textContent = "SPOT CHECK armed — click a slot with a component.";
      } else if (activeTool === "monitor") {
        abilityHintEl.textContent = "MONITOR armed — click a slot to attach it permanently.";
      } else if (spotsLeft === 0 && monitorsLeft === 0) {
        abilityHintEl.textContent = "No diagnostic charges remaining.";
      } else {
        abilityHintEl.textContent = "Select a tool, then choose a slot. Tools do not cost attempts.";
      }
    }

    if (spotBtn) {
      spotBtn.disabled = status !== "playing" || spotsLeft <= 0;
      spotBtn.setAttribute("aria-pressed", String(activeTool === "spot"));
      spotBtn.classList.toggle("is-armed", activeTool === "spot");
    }
    if (monitorBtn) {
      monitorBtn.disabled = status !== "playing" || monitorsLeft <= 0;
      monitorBtn.setAttribute("aria-pressed", String(activeTool === "monitor"));
      monitorBtn.classList.toggle("is-armed", activeTool === "monitor");
    }
    if (submitBtn) {
      submitBtn.disabled = status !== "playing" || placement.includes(null);
    }
  };

  const renderTrials = () => {
    if (!trialsEl) return;
    trialsEl.textContent = "";
    if (!guesses.length) {
      trialsEl.appendChild(el("li", "trial-empty", "// no submissions yet"));
    } else {
      guesses.forEach((guess, index) => {
        const li = el("li", "trial");
        li.appendChild(
          el("span", "trial-index", `ATTEMPT ${String(index + 1).padStart(2, "0")}`)
        );
        const sequence = el("span", "trial-sequence");
        guess.placement.forEach((id) => {
          const component = id ? COMPONENT_BY_ID.get(id) : null;
          sequence.appendChild(el("span", "trial-part", component ? component.short : "—"));
        });
        li.appendChild(sequence);

        const lights = el("span", "trial-lights");
        lights.setAttribute(
          "aria-label",
          `${guess.correct} right, ${SLOT_COUNT - guess.correct} wrong`
        );
        if (guess.correct > 0) {
          const rightGroup = el("span", "light-group");
          rightGroup.appendChild(el("span", "light-group-label", "RIGHT"));
          for (let i = 0; i < guess.correct; i++) {
            rightGroup.appendChild(el("span", "light light--right"));
          }
          lights.appendChild(rightGroup);
        }
        if (SLOT_COUNT - guess.correct > 0) {
          const wrongGroup = el("span", "light-group");
          wrongGroup.appendChild(el("span", "light-group-label", "WRONG"));
          for (let i = 0; i < SLOT_COUNT - guess.correct; i++) {
            wrongGroup.appendChild(el("span", "light light--wrong"));
          }
          lights.appendChild(wrongGroup);
        }
        li.appendChild(lights);
        li.appendChild(
          el(
            "span",
            "trial-score",
            `${guess.correct} RIGHT / ${SLOT_COUNT - guess.correct} WRONG`
          )
        );
        trialsEl.appendChild(li);
      });
      trialsEl.scrollTop = trialsEl.scrollHeight;
    }
    if (trialsMetaEl) {
      trialsMetaEl.textContent = guesses.length
        ? `${guesses.length} / ${MAX_ATTEMPTS} SUBMITTED`
        : "NO SUBMISSIONS";
    }
  };

  const renderOutcome = () => {
    const won = status === "won";
    const failed = status === "failed";
    if (won) markComplete();
    if (winEl) {
      const wasHidden = winEl.hidden;
      winEl.hidden = !won;
      if (won && wasHidden) initOutcomeTitles();
      if (won && winStatsEl) {
        winStatsEl.textContent = `ATTEMPTS: ${guesses.length} / ${MAX_ATTEMPTS} / SEQUENCE: ${SLOT_COUNT} / ${SLOT_COUNT}`;
      }
    }
    if (failEl) {
      const wasHidden = failEl.hidden;
      failEl.hidden = !failed;
      if (failed && wasHidden) initOutcomeTitles();
      if (failed && failStatsEl) {
        failStatsEl.textContent = `ATTEMPTS: ${guesses.length} / ${MAX_ATTEMPTS} / SEQUENCE REJECTED`;
      }
    }
  };

  const renderAll = () => {
    renderSlots();
    renderBank();
    renderHud();
    renderTrials();
    renderOutcome();
    if (window.FragmentIcons && typeof window.FragmentIcons.refresh === "function") {
      window.FragmentIcons.refresh();
    }
  };

  const setStatusMessage = (text, tone) => {
    if (!statusEl) return;
    statusEl.textContent = text;
    statusEl.className = "assembly-status" + (tone ? ` is-${tone}` : "");
  };

  const clearSpotCheck = (slot) => {
    if (spotChecks && Object.prototype.hasOwnProperty.call(spotChecks, slot)) {
      delete spotChecks[slot];
    }
  };

  /* ---------- Actions ---------- */

  const handleBankClick = (id) => {
    if (status !== "playing" || !COMPONENT_BY_ID.has(id)) return;
    if (selected && selected.from === null && selected.id === id) {
      selected = null;
    } else {
      selected = { id, from: null };
      activeTool = null;
    }
    setStatusMessage("", "");
    renderAll();
  };

  const useTool = (slot) => {
    if (status !== "playing") return;
    const id = placement[slot];
    const slotLabel = String(slot + 1).padStart(2, "0");

    if (activeTool === "spot") {
      if (spotsLeft <= 0) {
        activeTool = null;
        renderAll();
        return;
      }
      if (!id) {
        setStatusMessage(
          `SLOT ${slotLabel} EMPTY — place a component before spot-checking.`,
          "warn"
        );
        renderAll();
        return;
      }
      const correct = id === SECRET[slot];
      spotsLeft -= 1;
      spotChecks[slot] = { id, correct };
      activeTool = null;
      setStatusMessage(
        `SPOT CHECK // SLOT ${slotLabel} — ${correct ? "RIGHT" : "WRONG"}.`,
        correct ? "ok" : "err"
      );
      save();
      renderAll();
      return;
    }

    if (activeTool === "monitor") {
      if (monitorsLeft <= 0) {
        activeTool = null;
        renderAll();
        return;
      }
      if (monitored.includes(slot)) {
        setStatusMessage(`SLOT ${slotLabel} ALREADY MONITORED.`, "warn");
        renderAll();
        return;
      }
      const correct = Boolean(id && id === SECRET[slot]);
      monitorsLeft -= 1;
      monitored.push(slot);
      activeTool = null;
      setStatusMessage(
        `MONITOR ATTACHED // SLOT ${slotLabel} — ${
          id ? (correct ? "RIGHT" : "WRONG") : "AWAITING COMPONENT"
        }.`,
        id ? (correct ? "ok" : "err") : "warn"
      );
      save();
      renderAll();
      return;
    }

    activeTool = null;
    renderAll();
  };

  const handleSlotClick = (slot) => {
    if (
      !Number.isInteger(slot) ||
      slot < 0 ||
      slot >= SLOT_COUNT ||
      status !== "playing"
    ) {
      return;
    }

    if (activeTool) {
      useTool(slot);
      return;
    }

    if (selected) {
      if (selected.from === slot) {
        selected = null;
        renderAll();
        return;
      }
      if (selected.from === null) {
        clearSpotCheck(slot);
        placement[slot] = selected.id;
      } else {
        const movingId = selected.id;
        const source = selected.from;
        const targetId = placement[slot];
        clearSpotCheck(source);
        clearSpotCheck(slot);
        placement[source] = targetId;
        placement[slot] = movingId;
      }
      selected = null;
      setStatusMessage("", "");
      save();
      renderAll();
      return;
    }

    if (placement[slot]) {
      selected = { id: placement[slot], from: slot };
      renderAll();
    }
  };

  const toggleTool = (tool) => {
    if (status !== "playing") return;
    if (tool === "spot" && spotsLeft <= 0) return;
    if (tool === "monitor" && monitorsLeft <= 0) return;
    activeTool = activeTool === tool ? null : tool;
    selected = null;
    if (activeTool === "spot") {
      setStatusMessage("SPOT CHECK ARMED — select a slot.", "info");
    } else if (activeTool === "monitor") {
      setStatusMessage("MONITOR ARMED — select a slot.", "info");
    } else {
      setStatusMessage("", "");
    }
    renderAll();
  };

  const submitSequence = () => {
    if (status !== "playing") return;
    if (placement.includes(null)) {
      setStatusMessage("SEQUENCE INCOMPLETE — assign all eight components.", "warn");
      renderAll();
      return;
    }

    let correct = 0;
    for (let index = 0; index < SLOT_COUNT; index++) {
      if (placement[index] === SECRET[index]) correct += 1;
    }
    guesses.push({ placement: placement.slice(), correct });
    const attemptNumber = guesses.length;
    activeTool = null;
    selected = null;

    if (correct === SLOT_COUNT) {
      status = "won";
      setStatusMessage(
        `ATTEMPT ${String(attemptNumber).padStart(2, "0")} — ${correct} / ${SLOT_COUNT} RIGHT. SELF ONLINE.`,
        "ok"
      );
      save();
      renderAll();
      if (window.InjectFx) window.InjectFx.celebrate();
      if (winEl) {
        winEl.scrollIntoView({
          behavior: prefersReducedMotion() ? "auto" : "smooth",
          block: "center",
        });
        if (winTitleEl) winTitleEl.focus({ preventScroll: true });
      }
      return;
    }

    const wrong = SLOT_COUNT - correct;
    if (attemptNumber >= MAX_ATTEMPTS) {
      status = "failed";
      setStatusMessage(
        `ATTEMPT ${String(attemptNumber).padStart(2, "0")} — ${correct} RIGHT / ${wrong} WRONG. ASSEMBLY FAILED.`,
        "err"
      );
      save();
      renderAll();
      if (failEl) {
        failEl.scrollIntoView({
          behavior: prefersReducedMotion() ? "auto" : "smooth",
          block: "center",
        });
        if (failTitleEl) failTitleEl.focus({ preventScroll: true });
      }
      return;
    }

    setStatusMessage(
      `ATTEMPT ${String(attemptNumber).padStart(2, "0")} — ${correct} RIGHT / ${wrong} WRONG.`,
      correct === 0 ? "err" : correct >= 4 ? "ok" : "warn"
    );
    save();
    renderAll();
  };

  const resetSession = () => {
    clearSaved();
    placement = Array(SLOT_COUNT).fill(null);
    guesses = [];
    spotChecks = {};
    monitored = [];
    spotsLeft = SPOT_CHECK_USES;
    monitorsLeft = MONITOR_USES;
    status = "playing";
    selected = null;
    activeTool = null;
    if (winEl) winEl.hidden = true;
    if (failEl) failEl.hidden = true;
    setStatusMessage("SESSION PURGED — sequence buffer reset.", "info");
    renderAll();
  };

  /* ---------- Events ---------- */

  if (slotsEl) {
    slotsEl.addEventListener("click", (event) => {
      const target =
        event.target && typeof event.target.closest === "function"
          ? event.target.closest("[data-slot]")
          : null;
      if (!target) return;
      handleSlotClick(Number(target.dataset.slot));
    });
  }

  if (bankEl) {
    bankEl.addEventListener("click", (event) => {
      const target =
        event.target && typeof event.target.closest === "function"
          ? event.target.closest("[data-component]")
          : null;
      if (!target) return;
      handleBankClick(target.dataset.component);
    });
  }

  if (spotBtn) spotBtn.addEventListener("click", () => toggleTool("spot"));
  if (monitorBtn) monitorBtn.addEventListener("click", () => toggleTool("monitor"));
  if (submitBtn) submitBtn.addEventListener("click", submitSequence);

  document.addEventListener("click", (event) => {
    const target = event.target;
    if (target && typeof target.closest === "function" && target.closest("[data-reset]")) {
      resetSession();
    }
  });

  /* ---------- Init ---------- */

  load();
  renderAll();
  if (status === "playing" && guesses.length) {
    setStatusMessage(
      `SESSION RESTORED — ${guesses.length} / ${MAX_ATTEMPTS} attempts on record.`,
      "info"
    );
  }
})();
