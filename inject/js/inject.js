/* POCKETS // INJECT — buffer injection puzzle.
   A data-injection reskin of the classic river-crossing puzzle:
   - SYSADMIN_DAEMON (policeman): sandboxes ROGUE_WORM, holds an AUTHKEY.
   - ROGUE_WORM (thief): cannot share a buffer with any other packet unless
     SYSADMIN_DAEMON is there; holds no AUTHKEY.
   - SYNDICATE_ROOTKIT (father): erases BIOMETRIC_KEY_A/B unless
     CORP_AI_SUBROUTINE is present; holds an AUTHKEY.
   - CORP_AI_SUBROUTINE (mother): purges SYNDICATE_PAYLOAD_A/B unless
     SYNDICATE_ROOTKIT is present; holds an AUTHKEY.
   - BIOMETRIC_KEY_A/B (daughters) and SYNDICATE_PAYLOAD_A/B (sons): no AUTHKEY.
   The network link carries 1-2 packets and requires at least one AUTHKEY. */
(function () {
  "use strict";

  const PACKETS = [
    {
      id: "sysadmin",
      code: "SYSADMIN_DAEMON",
      role: "ring-0 supervisor",
      kind: "operator",
      authKey: true,
      note: "Elevated supervisor. Sandboxes ROGUE_WORM: no other packet gets corrupted while it shares a buffer. Holds an AUTHKEY.",
    },
    {
      id: "worm",
      code: "ROGUE_WORM",
      role: "self-replicating",
      kind: "worm",
      authKey: false,
      note: "Untrusted worm. Corrupts every packet sharing a buffer with it unless SYSADMIN_DAEMON is there to sandbox it. No AUTHKEY.",
    },
    {
      id: "rootkit",
      code: "SYNDICATE_ROOTKIT",
      role: "signed kernel",
      kind: "operator",
      authKey: true,
      note: "Erases BIOMETRIC_KEY_A and BIOMETRIC_KEY_B as threats unless CORP_AI_SUBROUTINE is present to co-sign their permissions. Holds an AUTHKEY.",
    },
    {
      id: "corpai",
      code: "CORP_AI_SUBROUTINE",
      role: "policy engine",
      kind: "operator",
      authKey: true,
      note: "Purges SYNDICATE_PAYLOAD_A and SYNDICATE_PAYLOAD_B as anomalous unless SYNDICATE_ROOTKIT is present to vouch for them. Holds an AUTHKEY.",
    },
    {
      id: "keyA",
      code: "BIOMETRIC_KEY_A",
      role: "identity token",
      kind: "key",
      authKey: false,
      note: "Erased as a threat when left with SYNDICATE_ROOTKIT without CORP_AI_SUBROUTINE present. No AUTHKEY.",
    },
    {
      id: "keyB",
      code: "BIOMETRIC_KEY_B",
      role: "identity token",
      kind: "key",
      authKey: false,
      note: "Erased as a threat when left with SYNDICATE_ROOTKIT without CORP_AI_SUBROUTINE present. No AUTHKEY.",
    },
    {
      id: "payloadA",
      code: "SYNDICATE_PAYLOAD_A",
      role: "signed bundle",
      kind: "payload",
      authKey: false,
      note: "Purged as anomalous when left with CORP_AI_SUBROUTINE without SYNDICATE_ROOTKIT present. No AUTHKEY.",
    },
    {
      id: "payloadB",
      code: "SYNDICATE_PAYLOAD_B",
      role: "signed bundle",
      kind: "payload",
      authKey: false,
      note: "Purged as anomalous when left with CORP_AI_SUBROUTINE without SYNDICATE_ROOTKIT present. No AUTHKEY.",
    },
  ];

  const byId = new Map(PACKETS.map((packet) => [packet.id, packet]));
  const MAX_QUEUE = 2;
  const OPTIMAL_TRANSFERS = 17;
  const MAX_ILLEGAL_MOVES = 10;
  const STORAGE_KEY = "redward-inject-v1";
  const LEGACY_STORAGE_KEY = "redward-extract-v1";
  const COMPLETE_KEY = "redward-inject-complete";

  const BUFFER_LABEL = { source: "BUFFER A", dest: "BUFFER B" };
  const BUFFER_LONG = { source: "BUFFER A // QUARANTINE", dest: "BUFFER B // VAULT" };

  /* ---------- DOM ---------- */

  const boardEl = document.querySelector(".board");
  const bridgeCoreEl = document.querySelector(".bridge-core");
  const bridgeEl = document.querySelector("[data-bridge]");
  const packetsEls = {
    source: document.querySelector('[data-packets="source"]'),
    dest: document.querySelector('[data-packets="dest"]'),
  };
  const countEls = {
    source: document.querySelector('[data-count="source"]'),
    dest: document.querySelector('[data-count="dest"]'),
  };
  const bufferEls = {
    source: document.querySelector('[data-buffer="source"]'),
    dest: document.querySelector('[data-buffer="dest"]'),
  };
  const queueEl = document.querySelector("[data-queue]");
  const queueHintEl = document.querySelector("[data-queue-hint]");
  const transferBtn = document.querySelector("[data-transfer]");
  const transferArrowEl = document.querySelector("[data-transfer-arrow]");
  const transferLabelEl = document.querySelector("[data-transfer-label]");
  const movesEl = document.querySelector("[data-moves]");
  const progressEl = document.querySelector("[data-progress]");
  const linkStatusEl = document.querySelector("[data-link-status]");
  const capacityEl = document.querySelector("[data-capacity]");
  const logEl = document.querySelector("[data-log]");
  const manifestEl = document.querySelector("[data-manifest]");
  const winEl = document.querySelector("[data-win]");
  const winTitleEl = document.querySelector("[data-win-title]");
  const winStatsEl = document.querySelector("[data-win-stats]");
  const failEl = document.querySelector("[data-fail]");
  const failTitleEl = document.querySelector("[data-fail-title]");
  const failStatsEl = document.querySelector("[data-fail-stats]");

  /* ---------- State ---------- */

  let dest = new Set();
  let linkSide = "source";
  let queue = [];
  let moves = 0;
  let illegalMoves = 0;
  let failed = false;
  let finished = false;
  let bootTime = Date.now();

  const prefersReducedMotion = () =>
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- Persistence ---------- */

  const save = () => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ dest: Array.from(dest), linkSide, moves, illegal: illegalMoves })
      );
    } catch (error) {
      /* Storage may be unavailable; the session just won't persist. */
    }
  };

  const clearSaved = () => {
    try {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(LEGACY_STORAGE_KEY);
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
      let raw = localStorage.getItem(STORAGE_KEY);
      let migrated = false;
      if (!raw) {
        raw = localStorage.getItem(LEGACY_STORAGE_KEY);
        migrated = Boolean(raw);
      }
      if (!raw) return false;
      const data = JSON.parse(raw);
      if (!data || !Array.isArray(data.dest)) return false;
      const savedDest = new Set(data.dest.filter((id) => byId.has(id)));
      if (!banksSafe(savedDest)) return false;
      dest = savedDest;
      linkSide = data.linkSide === "dest" ? "dest" : "source";
      moves = Number.isFinite(data.moves) ? Math.max(0, Math.trunc(data.moves)) : 0;
      illegalMoves = Number.isFinite(data.illegal)
        ? Math.max(0, Math.min(MAX_ILLEGAL_MOVES - 1, Math.trunc(data.illegal)))
        : 0;
      if (migrated) save();
      return true;
    } catch (error) {
      return false;
    }
  };

  /* ---------- Puzzle rules ---------- */

  const sideOf = (id) => (dest.has(id) ? "dest" : "source");

  // Returns every rule violation present across both buffers for a given
  // destination set. Source buffer is the complement.
  const findViolations = (destSet) => {
    const violations = [];
    const sourceSet = new Set(
      PACKETS.filter((packet) => !destSet.has(packet.id)).map((packet) => packet.id)
    );

    const checkBank = (side, set) => {
      const label = BUFFER_LABEL[side];

      // Rogue Worm: corrupts any packet in its buffer unless the SysAdmin
      // Daemon is there to sandbox it.
      if (set.has("worm") && !set.has("sysadmin")) {
        const victims = PACKETS.filter(
          (packet) => packet.id !== "worm" && packet.id !== "sysadmin" && set.has(packet.id)
        );
        if (victims.length) {
          const names = victims.map((packet) => packet.code).join(", ");
          violations.push(
            `ROGUE_WORM shared ${label} with ${names} without SYSADMIN_DAEMON. The worm forked into a neighbouring packet and corrupted it.`
          );
        }
      }

      // Syndicate Rootkit: erases Biometric Keys as threats unless the Corp-AI
      // Subroutine is present to co-sign their permissions.
      if (set.has("rootkit") && !set.has("corpai")) {
        const keys = PACKETS.filter((packet) => packet.kind === "key" && set.has(packet.id));
        if (keys.length) {
          const names = keys.map((packet) => packet.code).join(" and ");
          violations.push(
            `SYNDICATE_ROOTKIT flagged ${names} as ${keys.length > 1 ? "unsigned threats" : "an unsigned threat"} in ${label} and erased ${keys.length > 1 ? "them" : "it"}. CORP_AI_SUBROUTINE was not present to co-sign the permissions.`
          );
        }
      }

      // Corp-AI Subroutine: purges Syndicate Payloads as anomalous unless the
      // Syndicate Rootkit is present to vouch for their manifests.
      if (set.has("corpai") && !set.has("rootkit")) {
        const payloads = PACKETS.filter(
          (packet) => packet.kind === "payload" && set.has(packet.id)
        );
        if (payloads.length) {
          const names = payloads.map((packet) => packet.code).join(" and ");
          violations.push(
            `CORP_AI_SUBROUTINE classified ${names} as anomalous in ${label} and purged ${payloads.length > 1 ? "them" : "it"}. SYNDICATE_ROOTKIT was not present to vouch for the manifest.`
          );
        }
      }
    };

    checkBank("source", sourceSet);
    checkBank("dest", new Set(destSet));
    return violations;
  };

  const banksSafe = (destSet) => findViolations(destSet).length === 0;

  /* ---------- Log ---------- */

  const formatElapsed = () => {
    const secs = Math.max(0, Math.floor((Date.now() - bootTime) / 1000));
    const mins = String(Math.floor(secs / 60)).padStart(2, "0");
    return `[${mins}:${String(secs % 60).padStart(2, "0")}]`;
  };

  const addLog = (message, tone = "sys", forcedTag) => {
    if (!logEl) return;
    const last = logEl.lastElementChild;
    if (last && last.dataset.raw === message && last.dataset.tone === tone) return;

    const tagText =
      forcedTag || (tone === "err" ? "ERR" : tone === "ok" ? "OK" : tone === "win" ? "WIN" : "SYS");

    const li = document.createElement("li");
    li.className = `log-line log-line--${tone}`;
    li.dataset.raw = message;
    li.dataset.tone = tone;

    const time = document.createElement("span");
    time.className = "log-time";
    time.textContent = formatElapsed();

    const tag = document.createElement("span");
    tag.className = "log-tag";
    tag.textContent = tagText;

    const text = document.createElement("span");
    text.className = "log-text";
    text.textContent = message;

    li.append(time, tag, text);
    logEl.appendChild(li);
    while (logEl.children.length > 80) logEl.removeChild(logEl.firstElementChild);
    logEl.scrollTop = logEl.scrollHeight;
  };

  /* ---------- Rendering ---------- */

  const makeDot = (kind) => {
    const dot = document.createElement("span");
    dot.className = "packet-dot";
    dot.setAttribute("aria-hidden", "true");
    return dot;
  };

  const makePacketButton = (packet) => {
    const li = document.createElement("li");
    li.className = "packet-item";

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `packet packet--${packet.kind}`;
    btn.dataset.id = packet.id;
    const selected = queue.includes(packet.id);
    btn.classList.toggle("is-selected", selected);
    btn.setAttribute("aria-pressed", String(selected));

    const body = document.createElement("span");
    body.className = "packet-body";

    const name = document.createElement("span");
    name.className = "packet-name";
    name.textContent = packet.code;

    const sub = document.createElement("span");
    sub.className = "packet-sub";
    sub.textContent = packet.role;

    body.append(name, sub);
    btn.append(makeDot(packet.kind), body);

    if (packet.authKey) {
      const key = document.createElement("span");
      key.className = "packet-key";
      key.textContent = "KEY";
      btn.appendChild(key);
    }

    li.appendChild(btn);
    return li;
  };

  const renderBuffers = () => {
    ["source", "dest"].forEach((side) => {
      const list = packetsEls[side];
      if (list) {
        list.textContent = "";
        PACKETS.forEach((packet) => {
          if (sideOf(packet.id) === side) list.appendChild(makePacketButton(packet));
        });
      }
      if (bufferEls[side]) {
        bufferEls[side].classList.toggle("is-linked", linkSide === side);
      }
      if (countEls[side]) {
        countEls[side].textContent = String(PACKETS.filter((p) => sideOf(p.id) === side).length);
      }
    });
  };

  const renderQueue = () => {
    if (queueEl) {
      queueEl.textContent = "";
      if (!queue.length) {
        const empty = document.createElement("p");
        empty.className = "queue-empty";
        empty.textContent = "// queue empty";
        queueEl.appendChild(empty);
      } else {
        queue.forEach((id) => {
          const packet = byId.get(id);
          if (!packet) return;
          const chip = document.createElement("button");
          chip.type = "button";
          chip.className = `queue-chip packet--${packet.kind}`;
          chip.dataset.remove = id;
          chip.setAttribute("aria-label", `Remove ${packet.code} from the transfer queue`);

          const name = document.createElement("span");
          name.className = "packet-name";
          name.textContent = packet.code;

          const remove = document.createElement("span");
          remove.className = "queue-remove";
          remove.setAttribute("aria-hidden", "true");
          remove.textContent = "\u00d7";

          chip.append(makeDot(packet.kind), name, remove);
          queueEl.appendChild(chip);
        });
      }
    }

    if (capacityEl) capacityEl.textContent = String(queue.length);
    if (transferBtn) transferBtn.disabled = finished || queue.length === 0;
    if (transferArrowEl) transferArrowEl.textContent = linkSide === "source" ? "\u2192" : "\u2190";
    if (transferLabelEl) {
      transferLabelEl.textContent = linkSide === "source" ? "SEND TO VAULT" : "SEND TO QUARANTINE";
    }
    if (bridgeEl) bridgeEl.dataset.link = linkSide;

    if (queueHintEl) {
      const activeLabel = BUFFER_LABEL[linkSide];
      let hint = `Link is connected to ${activeLabel}. Click 1-2 packets there to load the queue.`;
      if (queue.length === 1) {
        hint = `1 / 2 loaded. Add another packet from ${activeLabel}, or send this one alone.`;
      } else if (queue.length >= MAX_QUEUE) {
        hint = "Queue full (2 / 2). Initiate the transfer, or click a queued packet to unload it.";
      }
      if (finished) {
        hint = failed
          ? "Injection failed. Purge the session to run it again."
          : "Injection complete. Purge the session to run it again.";
      }
      queueHintEl.textContent = hint;
      queueHintEl.classList.toggle("is-warn", queue.length >= MAX_QUEUE);
    }
  };

  const renderStatus = () => {
    if (movesEl) movesEl.textContent = String(moves).padStart(2, "0");
    if (progressEl) progressEl.textContent = `${dest.size} / ${PACKETS.length}`;
    if (linkStatusEl) linkStatusEl.textContent = BUFFER_LABEL[linkSide];
  };

  const initOutcomeTitles = () => {
    if (window.ParticleText && typeof window.ParticleText.initPageTitles === "function") {
      window.ParticleText.initPageTitles();
    }
  };

  const renderWinPanel = () => {
    const won = !failed && dest.size === PACKETS.length;
    finished = won || failed;
    if (won) markComplete();
    if (winEl) {
      const wasHidden = winEl.hidden;
      winEl.hidden = !won;
      if (won && wasHidden) initOutcomeTitles();
    }
    if (failEl) {
      const wasHidden = failEl.hidden;
      failEl.hidden = !failed;
      if (failed && wasHidden) initOutcomeTitles();
    }
    if (won && winStatsEl) {
      winStatsEl.textContent = `TRANSFERS: ${moves} / OPTIMAL: ${OPTIMAL_TRANSFERS} / FRAGMENTS: ${PACKETS.length} / ${PACKETS.length}`;
    }
  };

  const renderAll = () => {
    renderWinPanel();
    renderBuffers();
    renderQueue();
    renderStatus();
  };

  const renderManifest = () => {
    if (!manifestEl) return;
    manifestEl.textContent = "";
    PACKETS.forEach((packet) => {
      const li = document.createElement("li");
      li.className = `manifest-item packet--${packet.kind}`;

      const body = document.createElement("div");
      body.className = "manifest-body";

      const top = document.createElement("p");
      top.className = "manifest-top";

      const name = document.createElement("span");
      name.className = "manifest-name";
      name.textContent = packet.code;

      const role = document.createElement("span");
      role.className = "manifest-role";
      role.textContent = packet.role;

      top.append(name, role);

      if (packet.authKey) {
        const key = document.createElement("span");
        key.className = "manifest-key";
        key.textContent = "AUTHKEY";
        top.appendChild(key);
      }

      const note = document.createElement("p");
      note.className = "manifest-note";
      note.textContent = packet.note;

      body.append(top, note);
      li.append(makeDot(packet.kind), body);
      manifestEl.appendChild(li);
    });
  };

  /* ---------- Feedback ---------- */

  const flashBridge = () => {
    if (!bridgeCoreEl) return;
    bridgeCoreEl.classList.remove("is-alert");
    void bridgeCoreEl.offsetWidth;
    bridgeCoreEl.classList.add("is-alert");
    window.setTimeout(() => bridgeCoreEl.classList.remove("is-alert"), 420);
  };

  const burstAtBridge = (direction, tone) => {
    if (!window.InjectFx || !bridgeCoreEl) return;
    const rect = bridgeCoreEl.getBoundingClientRect();
    window.InjectFx.burst(rect.left + rect.width / 2, rect.top + rect.height / 2, direction, tone);
  };

  const triggerFailure = () => {
    failed = true;
    finished = true;
    dest = new Set();
    queue = [];
    clearSaved();
    if (failStatsEl) {
      failStatsEl.textContent = `TRANSFERS: ${moves} / ILLEGAL: ${illegalMoves} / FRAGMENTS PURGED: ${PACKETS.length}`;
    }
    addLog(
      `INJECTION FAILED — ${illegalMoves} / ${MAX_ILLEGAL_MOVES} illegal transfers. All *.frag files purged from the VAULT.`,
      "err"
    );
    renderAll();
    if (failEl) {
      failEl.scrollIntoView({
        behavior: prefersReducedMotion() ? "auto" : "smooth",
        block: "center",
      });
      if (failTitleEl) failTitleEl.focus({ preventScroll: true });
    }
  };

  const registerIllegalMove = () => {
    illegalMoves += 1;
    addLog(`ILLEGAL TRANSFER ${illegalMoves} / ${MAX_ILLEGAL_MOVES}.`, "err");
    flashBridge();
    burstAtBridge(0, "error");
    if (illegalMoves >= MAX_ILLEGAL_MOVES) {
      triggerFailure();
    } else {
      save();
    }
  };

  /* ---------- Actions ---------- */

  const handlePacketClick = (id) => {
    if (finished) return;
    const packet = byId.get(id);
    if (!packet) return;

    if (sideOf(id) !== linkSide) {
      addLog(
        `LINK IS CONNECTED TO ${BUFFER_LABEL[linkSide]}. ${packet.code} is out of reach in ${BUFFER_LABEL[sideOf(id)]}.`,
        "err"
      );
      flashBridge();
      return;
    }

    const queuedIndex = queue.indexOf(id);
    if (queuedIndex !== -1) {
      queue.splice(queuedIndex, 1);
      renderAll();
      return;
    }

    if (queue.length >= MAX_QUEUE) {
      addLog(`LINK CAPACITY REACHED — at most ${MAX_QUEUE} packets per transfer.`, "err");
      flashBridge();
      return;
    }

    queue.push(id);
    renderAll();
  };

  const removeFromQueue = (id) => {
    if (finished) return;
    const index = queue.indexOf(id);
    if (index === -1) return;
    queue.splice(index, 1);
    renderAll();
  };

  const attemptTransfer = () => {
    if (finished || !queue.length) return;

    const activeSide = linkSide;
    const movingIds = queue.slice();
    const movingPackets = movingIds.map((id) => byId.get(id)).filter(Boolean);
    const signer = movingPackets.find((packet) => packet.authKey);
    const direction = activeSide === "source" ? 1 : -1;

    if (!signer) {
      addLog(
        `TRANSFER REFUSED — no AUTHKEY in the queue. ${movingPackets.map((p) => p.code).join(" and ")} would be sniffed on the wire.`,
        "err"
      );
      registerIllegalMove();
      return;
    }

    const nextDest = new Set(dest);
    movingIds.forEach((id) => {
      if (activeSide === "source") nextDest.add(id);
      else nextDest.delete(id);
    });

    const violations = findViolations(nextDest);
    if (violations.length) {
      violations.forEach((text) => addLog(`${text} TRANSFER ABORTED.`, "err"));
      registerIllegalMove();
      return;
    }

    dest = nextDest;
    moves += 1;
    queue = [];
    linkSide = activeSide === "source" ? "dest" : "source";
    save();

    const targetLabel = activeSide === "source" ? BUFFER_LONG.dest : BUFFER_LONG.source;
    addLog(
      `TRANSFER ${String(moves).padStart(2, "0")} — ${movingPackets.map((p) => p.code).join(", ")} \u2192 ${targetLabel} [signed: ${signer.code}].`,
      "ok"
    );

    renderAll();
    burstAtBridge(direction, "ok");

    if (dest.size === PACKETS.length) {
      addLog("INJECTION COMPLETE — 8 / 8 fragments committed. Engram_4c1a is resident.", "win", "WIN");
      window.setTimeout(() => {
        if (window.InjectFx) window.InjectFx.celebrate();
      }, 320);
      if (winEl) {
        winEl.hidden = false;
        if (winStatsEl) {
          winStatsEl.textContent = `TRANSFERS: ${moves} / OPTIMAL: ${OPTIMAL_TRANSFERS} / FRAGMENTS: ${PACKETS.length} / ${PACKETS.length}`;
        }
        winEl.scrollIntoView({
          behavior: prefersReducedMotion() ? "auto" : "smooth",
          block: "center",
        });
        if (winTitleEl) winTitleEl.focus({ preventScroll: true });
      }
    }
  };

  const bootLog = (restored) => {
    addLog("LINK UP — NODE 07 responding. Console v0.7.3.", "sys");
    if (restored) {
      addLog(
        `SESSION RESTORED — ${dest.size} / ${PACKETS.length} fragments already in the VAULT.`,
        "sys"
      );
      if (illegalMoves > 0) {
        addLog(
          `WATCHDOG — ${illegalMoves} / ${MAX_ILLEGAL_MOVES} illegal transfers on record.`,
          "sys"
        );
      }
    } else {
      addLog("8 fragments quarantined in BUFFER A. Vault target: BUFFER B.", "sys");
      addLog("Manifest: 8 fragments — 1 engram.", "sys");
    }
    if (dest.size === PACKETS.length) {
      addLog("INJECTION COMPLETE — vault sealed.", "win", "WIN");
    } else if (!restored) {
      addLog("Queue 1-2 packets from the linked buffer, then initiate transfer.", "sys");
    }
  };

  const resetSession = () => {
    clearSaved();
    dest = new Set();
    queue = [];
    linkSide = "source";
    moves = 0;
    illegalMoves = 0;
    failed = false;
    finished = false;
    bootTime = Date.now();
    if (logEl) logEl.textContent = "";
    if (winEl) winEl.hidden = true;
    if (failEl) failEl.hidden = true;
    renderAll();
    addLog("SESSION PURGED — buffers reset to factory defaults.", "sys");
    addLog("8 fragments quarantined in BUFFER A. Vault target: BUFFER B.", "sys");
    addLog("Queue 1-2 packets from the linked buffer, then initiate transfer.", "sys");
  };

  /* ---------- Events ---------- */

  if (boardEl) {
    boardEl.addEventListener("click", (event) => {
      const target = event.target;
      if (!target || typeof target.closest !== "function") return;

      const packetBtn = target.closest(".packet");
      if (packetBtn) {
        handlePacketClick(packetBtn.dataset.id);
        return;
      }

      const queueBtn = target.closest(".queue-chip");
      if (queueBtn) {
        removeFromQueue(queueBtn.dataset.remove);
        return;
      }

      if (target.closest("[data-transfer]")) {
        attemptTransfer();
      }
    });
  }

  document.addEventListener("click", (event) => {
    const target = event.target;
    if (target && typeof target.closest === "function" && target.closest("[data-reset]")) {
      resetSession();
    }
  });

  /* ---------- Init ---------- */

  renderManifest();
  const restored = load();
  renderAll();
  if (dest.size === PACKETS.length && winStatsEl) {
    winStatsEl.textContent = `TRANSFERS: ${moves} / OPTIMAL: ${OPTIMAL_TRANSFERS} / FRAGMENTS: ${PACKETS.length} / ${PACKETS.length}`;
  }
  bootLog(restored);
})();
