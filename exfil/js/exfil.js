/* POCKETS // EXFIL — data exfiltration inventory roguelite.
   Ten scan checkpoints. Before each checkpoint Mr. Pockets offers a three-card
   requisition rack; the player packs files into a grid container, arranges
   around that checkpoint's scan protocol, and runs the scan. Hit the valuation
   quota from the client (MOSSAD) or burn a cover (three lives). Three identical
   files at the same level merge upward. XP expands the container. */
(function () {
  "use strict";

  const STORAGE_KEY = "redward-exfil-v1";
  const COMPLETE_KEY = "redward-exfil-complete";

  const START_COLS = 4;
  const START_ROWS = 4;
  const MAX_COLS = 6;
  const MAX_ROWS = 6;
  const MAX_LEVEL = 5;
  const START_LIVES = 3;
  const MAX_LIVES = 5;
  const START_CREDITS = 8;
  const BASE_LIFE_COST = 10;
  const LIFE_COST_STEP = 6;
  const MANUAL_COST = 4;
  const REFRESH_COST = 2;
  const EXPANSION_COST = 14;
  const SELL_RATIO = 0.35;
  const LOG_LIMIT = 80;

  const TAGS = {
    archive: { label: "ARCHIVE", short: "ARCH" },
    system: { label: "SYSTEM IMAGE", short: "SYS" },
    weights: { label: "MODEL WEIGHTS", short: "WGHT" },
    program: { label: "PROGRAM", short: "PROG" },
    identity: { label: "IDENTITY", short: "ID" },
  };

  // Files sold by Mr. Pockets. w/h are the default footprint; every file can
  // be rotated in place. levelValue = value * (2^level - 1), so a level-2
  // merge equals three level-1 copies and frees two files' worth of space.
  const CATALOG = {
    cache: {
      short: "CACHE",
      name: "SESSION CACHE",
      tag: "archive",
      w: 1,
      h: 1,
      value: 2,
      cost: 3,
    },
    log: {
      short: "LOG",
      name: "SESSION LOG",
      tag: "archive",
      w: 1,
      h: 2,
      value: 4,
      cost: 5,
    },
    vault: {
      short: "VAULT",
      name: "COLD VAULT",
      tag: "archive",
      w: 2,
      h: 2,
      value: 9,
      cost: 10,
    },
    disk: {
      short: "DISK",
      name: "DISK IMAGE",
      tag: "system",
      w: 2,
      h: 2,
      value: 9,
      cost: 10,
    },
    kernel: {
      short: "KERNEL",
      name: "KERNEL MODULE",
      tag: "system",
      w: 2,
      h: 1,
      value: 5,
      cost: 7,
      effect: { type: "link", text: "+1 value to each adjacent scored file." },
    },
    firmware: {
      short: "FIRMWARE",
      name: "FIRMWARE DUMP",
      tag: "system",
      w: 1,
      h: 3,
      value: 6,
      cost: 8,
      effect: { type: "row", text: "+1 per other scored file sharing a row." },
    },
    weights: {
      short: "WEIGHTS",
      name: "MODEL WEIGHTS",
      tag: "weights",
      w: 2,
      h: 2,
      value: 9,
      cost: 10,
    },
    finetune: {
      short: "FINETUNE",
      name: "FINETUNE",
      tag: "weights",
      w: 1,
      h: 3,
      value: 6,
      cost: 8,
      effect: { type: "link", text: "+1 value to each adjacent scored file." },
    },
    trainer: {
      short: "TRAINER",
      name: "TRAINER SCRIPT",
      tag: "program",
      w: 1,
      h: 2,
      value: 4,
      cost: 7,
      effect: { type: "tagBoost", tag: "weights", text: "Scored MODEL WEIGHTS files +1 value." },
    },
    pipeline: {
      short: "PIPELINE",
      name: "INGEST PIPELINE",
      tag: "program",
      w: 2,
      h: 1,
      value: 4,
      cost: 7,
      effect: { type: "tagBoost", tag: "archive", text: "Scored ARCHIVE files +1 value." },
    },
    rootkit: {
      short: "ROOTKIT",
      name: "ROOTKIT",
      tag: "program",
      w: 2,
      h: 2,
      value: 8,
      cost: 13,
      effect: { type: "encrypted", text: "Always scanned; ignores UNSCANNED rules." },
    },
    passport: {
      short: "PASSPORT",
      name: "PASSPORT SCANS",
      tag: "identity",
      w: 1,
      h: 2,
      value: 4,
      cost: 5,
    },
    biometric: {
      short: "BIO",
      name: "BIOMETRIC BUNDLE",
      tag: "identity",
      w: 1,
      h: 1,
      value: 3,
      cost: 4,
      effect: { type: "row", text: "+1 per other scored file sharing a row." },
    },
    implant: {
      short: "IMPLANT",
      name: "IMPLANT",
      tag: "program",
      w: 2,
      h: 3,
      value: 14,
      cost: 16,
      effect: { type: "link", text: "+1 value to each adjacent scored file." },
    },
  };

  const SKILLS = {
    indexer: {
      name: "INDEXER",
      tag: "archive",
      cost: 9,
      desc: "Scored ARCHIVE files +1 value.",
    },
    sysadmin: {
      name: "SYSADMIN",
      tag: "system",
      cost: 9,
      desc: "Scored SYSTEM IMAGE files +1 value.",
    },
    quantizer: {
      name: "QUANTIZER",
      tag: "weights",
      cost: 9,
      desc: "Scored MODEL WEIGHTS files +1 value.",
    },
    compiler: {
      name: "COMPILER",
      tag: "program",
      cost: 9,
      desc: "Scored PROGRAM files +1 value.",
    },
    forger: {
      name: "FORGER",
      tag: "identity",
      cost: 9,
      desc: "Scored IDENTITY files +1 value.",
    },
  };

  // Tuning: targets/payouts for the ten checkpoints. Rules reference row
  // numbers (1-based from the top) and column letters (A = leftmost).
  const CHECKPOINTS = [
    { title: "FULL DISCLOSURE", target: 10, payout: 6, rules: [] },
    {
      title: "ARCHIVE BLACKOUT",
      target: 13,
      payout: 6,
      rules: [{ type: "skipTag", tag: "archive" }],
    },
    {
      title: "ROW 4 REDACTED",
      target: 16,
      payout: 7,
      rules: [{ type: "skipRow", row: 4 }],
    },
    {
      title: "DUPLICATE DEDUCTION",
      target: 20,
      payout: 7,
      rules: [{ type: "duplicate" }],
    },
    {
      title: "PROGRAM SUBSIDY",
      target: 24,
      payout: 8,
      rules: [{ type: "bonusTag", tag: "program", mult: 2 }],
    },
    {
      title: "L2 QUARANTINE",
      target: 28,
      payout: 8,
      rules: [{ type: "skipLevel", level: 2 }],
    },
    {
      title: "ROW 3 REDACTED",
      target: 32,
      payout: 9,
      rules: [{ type: "skipRow", row: 3 }],
    },
    {
      title: "WEIGHTS BONUS",
      target: 36,
      payout: 9,
      rules: [{ type: "bonusTag", tag: "weights", mult: 2 }],
    },
    {
      title: "COLUMN C REDACTED",
      target: 40,
      payout: 10,
      rules: [{ type: "duplicate" }, { type: "skipColumn", column: "C" }],
    },
    {
      title: "FINAL AUDIT",
      target: 48,
      payout: 12,
      rules: [{ type: "skipTag", tag: "archive" }, { type: "duplicate" }],
    },
  ];

  const VENDOR_QUIPS = [
    "Fresh stock. Three picks. No questions, no receipts.",
    "The client pays in favors. I pay in files. Everyone wins.",
    "That archive looks pristine. Shame if a scan skipped it.",
    "Level-two files are a liability this week. Just saying.",
    "Buy a manual. Learn a thing. Grow the box. Simple.",
    "If a cover burns, it's still a write-off. Business is business.",
    "Mossad wants it yesterday. I want my commission today.",
    "No refunds, no returns, no witnesses.",
    "The rack resets after every checkpoint. You do the math.",
    "Last stop before the client starts asking questions.",
  ];

  const STARTER_ITEMS = [
    { key: "disk", level: 1, x: 0, y: 0, rot: 0 },
    { key: "log", level: 1, x: 2, y: 0, rot: 0 },
    { key: "cache", level: 1, x: 3, y: 0, rot: 0 },
  ];

  /* ---------- DOM ---------- */

  const refs = {
    hudCheckpoint: document.querySelector("[data-hud-checkpoint]"),
    hudValuation: document.querySelector("[data-hud-valuation]"),
    hudCredits: document.querySelector("[data-hud-credits]"),
    hudCreditsInline: document.querySelector("[data-hud-credits-inline]"),
    hudLives: document.querySelector("[data-hud-lives]"),
    hudLevel: document.querySelector("[data-hud-level]"),
    hudXp: document.querySelector("[data-hud-xp]"),
    grid: document.querySelector("[data-grid]"),
    gridMeta: document.querySelector("[data-grid-meta]"),
    itemHint: document.querySelector("[data-item-hint]"),
    itemButtons: document.querySelector("[data-item-buttons]"),
    rotateBtn: document.querySelector('[data-action="rotate"]'),
    sellBtn: document.querySelector('[data-action="sell"]'),
    deselectBtn: document.querySelector('[data-action="deselect"]'),
    scanTitle: document.querySelector("[data-scan-title]"),
    scanMeta: document.querySelector("[data-scan-meta]"),
    rulesEl: document.querySelector("[data-rules]"),
    scanValue: document.querySelector("[data-scan-value]"),
    scanTarget: document.querySelector("[data-scan-target]"),
    statusEl: document.querySelector("[data-status]"),
    scanBtn: document.querySelector("[data-scan]"),
    offersEl: document.querySelector("[data-offers]"),
    vendorQuip: document.querySelector("[data-vendor-quip]"),
    refreshBtn: document.querySelector('[data-service="refresh"]'),
    manualBtn: document.querySelector('[data-service="manual"]'),
    lifeBtn: document.querySelector('[data-service="life"]'),
    lifeCostEl: document.querySelector("[data-life-cost]"),
    ownedSkillsEl: document.querySelector("[data-owned-skills]"),
    logEl: document.querySelector("[data-log]"),
    winEl: document.querySelector("[data-win]"),
    winStatsEl: document.querySelector("[data-win-stats]"),
    winTitleEl: document.querySelector("[data-win-title]"),
    failEl: document.querySelector("[data-fail]"),
    failStatsEl: document.querySelector("[data-fail-stats]"),
    failTitleEl: document.querySelector("[data-fail-title]"),
    resetBtns: document.querySelectorAll("[data-reset]"),
  };

  /* ---------- State ---------- */

  let state = null;
  let selectedUid = null;
  let status = { text: "", kind: "info" };
  let outcomeReady = null;

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  const prefersReducedMotion = () =>
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const toInt = (value, fallback) => {
    const n = Number(value);
    return Number.isFinite(n) ? Math.trunc(n) : fallback;
  };

  const clampInt = (value, min, max, fallback) => {
    const n = toInt(value, fallback);
    return Math.max(min, Math.min(max, n));
  };

  const cellKey = (x, y) => `${x},${y}`;
  const getColumnLetter = (x) => String.fromCharCode(65 + x);

  /* ---------- Grid / item helpers ---------- */

  const catOf = (item) => CATALOG[item.key];

  const dimsOf = (item, rot = item.rot) => {
    const cat = catOf(item);
    return rot ? { w: cat.h, h: cat.w } : { w: cat.w, h: cat.h };
  };

  const levelValue = (item) => {
    const cat = catOf(item);
    return cat.value * (Math.pow(2, item.level) - 1);
  };

  const sellValueFor = (item) =>
    Math.max(1, Math.floor(catOf(item).cost * (Math.pow(2, item.level) - 1) * SELL_RATIO));

  const cellsOf = (x, y, w, h) => {
    const cells = [];
    for (let yy = y; yy < y + h; yy++) {
      for (let xx = x; xx < x + w; xx++) cells.push({ x: xx, y: yy });
    }
    return cells;
  };

  const itemCells = (item) => {
    const d = dimsOf(item);
    return cellsOf(item.x, item.y, d.w, d.h);
  };

  const occupancyFor = (snap, ignoreUid = null) => {
    const occupied = new Map();
    for (const item of snap.items) {
      if (item.uid === ignoreUid) continue;
      for (const cell of itemCells(item)) {
        occupied.set(cellKey(cell.x, cell.y), item.uid);
      }
    }
    return occupied;
  };

  const canPlaceFor = (snap, key, x, y, rot, ignoreUid = null) => {
    const cat = CATALOG[key];
    if (!cat) return false;
    const dims = rot ? { w: cat.h, h: cat.w } : { w: cat.w, h: cat.h };
    if (x < 0 || y < 0 || x + dims.w > snap.gridCols || y + dims.h > snap.gridRows) {
      return false;
    }
    const occupied = occupancyFor(snap, ignoreUid);
    for (const cell of cellsOf(x, y, dims.w, dims.h)) {
      if (occupied.has(cellKey(cell.x, cell.y))) return false;
    }
    return true;
  };

  const findPlacementFor = (snap, key) => {
    const cat = CATALOG[key];
    if (!cat) return null;
    const rotations = cat.w === cat.h ? [0] : [0, 1];
    for (let y = 0; y < snap.gridRows; y++) {
      for (let x = 0; x < snap.gridCols; x++) {
        for (const rot of rotations) {
          if (canPlaceFor(snap, key, x, y, rot)) return { x, y, rot };
        }
      }
    }
    return null;
  };

  const freeCellCount = (snap) => {
    let used = 0;
    for (const item of snap.items) {
      const cat = catOf(item);
      used += cat.w * cat.h;
    }
    return snap.gridCols * snap.gridRows - used;
  };

  const canExpandGridFor = (snap) => snap.gridCols < MAX_COLS || snap.gridRows < MAX_ROWS;

  const expandGridFor = (snap) => {
    if (snap.gridCols < MAX_COLS && (snap.gridCols <= snap.gridRows || snap.gridRows >= MAX_ROWS)) {
      snap.gridCols += 1;
    } else if (snap.gridRows < MAX_ROWS) {
      snap.gridRows += 1;
    } else if (snap.gridCols < MAX_COLS) {
      snap.gridCols += 1;
    } else {
      return null;
    }
    return `${snap.gridCols}×${snap.gridRows}`;
  };

  const xpNeedFor = (level) => {
    if (level >= MAX_LEVEL) return 0;
    return level <= 2 ? 2 : 3;
  };

  const extraLifeCost = () => BASE_LIFE_COST + state.extraLivesBought * LIFE_COST_STEP;

  const selectedItem = () => {
    if (!selectedUid) return null;
    return state.items.find((item) => item.uid === selectedUid) || null;
  };

  /* ---------- Logging / persistence ---------- */

  const pushLog = (target, type, text) => {
    target.log.push({ type, text });
    if (target.log.length > LOG_LIMIT) {
      target.log.splice(0, target.log.length - LOG_LIMIT);
    }
  };

  const log = (type, text) => pushLog(state, type, text);

  const setStatus = (text, kind = "") => {
    status = { text: text || "", kind: kind || "" };
  };

  const save = () => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (error) {
      /* storage unavailable: session just won't persist */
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

  /* ---------- Offers ---------- */

  const generateOffersFor = (snap) => {
    const itemPool = Object.keys(CATALOG);
    const specials = [];
    if (canExpandGridFor(snap)) {
      specials.push({ kind: "expansion", key: "expansion", price: EXPANSION_COST });
    }
    Object.keys(SKILLS).forEach((skillKey) => {
      if (!snap.skills.includes(skillKey)) {
        specials.push({ kind: "skill", key: skillKey, price: SKILLS[skillKey].cost });
      }
    });

    const offers = [];
    const usedItems = new Set();
    for (let slot = 0; slot < 3; slot++) {
      let offer = null;
      if (specials.length && Math.random() < 0.3) {
        const pick = Math.floor(Math.random() * specials.length);
        const special = specials.splice(pick, 1)[0];
        offer = { ...special, bought: false };
      } else {
        let candidates = itemPool.filter((key) => !usedItems.has(key));
        if (!candidates.length) candidates = itemPool;
        const key = candidates[Math.floor(Math.random() * candidates.length)];
        usedItems.add(key);
        offer = { kind: "item", key, price: CATALOG[key].cost, bought: false };
      }
      offers.push(offer);
    }

    // Keep the rack useful: if the player has credits to spend, make sure at
    // least one offered item is affordable (when any catalog item is).
    if (snap.credits >= 3 && !offers.some((offer) => offer.price <= snap.credits)) {
      const taken = new Set(
        offers.filter((offer) => offer.kind === "item").map((offer) => offer.key)
      );
      const affordable = itemPool.filter(
        (key) => CATALOG[key].cost <= snap.credits && !taken.has(key)
      );
      if (affordable.length) {
        const key = affordable[Math.floor(Math.random() * affordable.length)];
        let worst = 0;
        for (let i = 1; i < offers.length; i++) {
          if (offers[i].price > offers[worst].price) worst = i;
        }
        offers[worst] = { kind: "item", key, price: CATALOG[key].cost, bought: false };
      }
    }

    return offers;
  };

  /* ---------- Run state ---------- */

  const createInitialState = () => {
    const fresh = {
      gridCols: START_COLS,
      gridRows: START_ROWS,
      items: [],
      nextUid: 1,
      credits: START_CREDITS,
      lives: START_LIVES,
      extraLivesBought: 0,
      level: 1,
      xp: 0,
      checkpoint: 0,
      skills: [],
      offers: [],
      log: [],
      status: "playing",
    };
    for (const starter of STARTER_ITEMS) {
      fresh.items.push({
        uid: `i${fresh.nextUid++}`,
        key: starter.key,
        level: starter.level,
        x: starter.x,
        y: starter.y,
        rot: starter.rot,
      });
    }
    fresh.offers = generateOffersFor(fresh);
    pushLog(fresh, "info", "MR. POCKETS: starter container stocked. Three files on the house.");
    return fresh;
  };

  const loadState = () => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (!data || typeof data !== "object") return null;

      const cols = clampInt(data.gridCols, START_COLS, MAX_COLS, START_COLS);
      const rows = clampInt(data.gridRows, START_ROWS, MAX_ROWS, START_ROWS);

      const items = [];
      const occupied = new Set();
      const seenUids = new Set();
      let generated = 1;
      const nextUniqueUid = () => {
        let uid;
        do {
          uid = `l${generated++}`;
        } while (seenUids.has(uid));
        return uid;
      };

      if (Array.isArray(data.items)) {
        for (const rawItem of data.items) {
          if (!rawItem || !CATALOG[rawItem.key]) continue;
          const cat = CATALOG[rawItem.key];
          const level = clampInt(rawItem.level, 1, 8, 1);
          const rot = clampInt(rawItem.rot, 0, 1, 0);
          const x = toInt(rawItem.x, -1);
          const y = toInt(rawItem.y, -1);
          const dims = rot ? { w: cat.h, h: cat.w } : { w: cat.w, h: cat.h };
          if (x < 0 || y < 0 || x + dims.w > cols || y + dims.h > rows) continue;
          const cells = cellsOf(x, y, dims.w, dims.h);
          if (cells.some((cell) => occupied.has(cellKey(cell.x, cell.y)))) continue;
          let uid = typeof rawItem.uid === "string" && rawItem.uid ? rawItem.uid : nextUniqueUid();
          if (seenUids.has(uid)) uid = nextUniqueUid();
          seenUids.add(uid);
          for (const cell of cells) occupied.add(cellKey(cell.x, cell.y));
          items.push({ uid, key: rawItem.key, level, x, y, rot });
        }
      }

      const skills = Array.isArray(data.skills)
        ? Array.from(new Set(data.skills.filter((key) => SKILLS[key])))
        : [];

      const offers = [];
      if (Array.isArray(data.offers)) {
        for (const rawOffer of data.offers) {
          if (!rawOffer || !["item", "skill", "expansion"].includes(rawOffer.kind)) continue;
          if (rawOffer.kind === "item" && !CATALOG[rawOffer.key]) continue;
          if (rawOffer.kind === "skill" && !SKILLS[rawOffer.key]) continue;
          const defaultPrice =
            rawOffer.kind === "item"
              ? CATALOG[rawOffer.key].cost
              : rawOffer.kind === "skill"
                ? SKILLS[rawOffer.key].cost
                : EXPANSION_COST;
          offers.push({
            kind: rawOffer.kind,
            key: rawOffer.key,
            price: clampInt(rawOffer.price, 0, 999, defaultPrice),
            bought:
              Boolean(rawOffer.bought) ||
              (rawOffer.kind === "skill" && skills.includes(rawOffer.key)),
          });
        }
      }

      const logEntries = Array.isArray(data.log)
        ? data.log
            .filter((entry) => entry && typeof entry.text === "string")
            .slice(-LOG_LIMIT)
            .map((entry) => ({
              type: ["ok", "err", "warn", "info"].includes(entry.type) ? entry.type : "info",
              text: entry.text,
            }))
        : [];

      const statusValue = ["playing", "won", "failed"].includes(data.status)
        ? data.status
        : "playing";

      let maxUid = 0;
      for (const item of items) {
        const match = /^i(\d+)$/.exec(item.uid);
        if (match) maxUid = Math.max(maxUid, Number(match[1]));
      }

      const restored = {
        gridCols: cols,
        gridRows: rows,
        items,
        nextUid: Math.max(maxUid + 1, toInt(data.nextUid, maxUid + 1)),
        credits: clampInt(data.credits, 0, 9999, START_CREDITS),
        lives: clampInt(data.lives, 0, MAX_LIVES, START_LIVES),
        extraLivesBought: clampInt(data.extraLivesBought, 0, 10, 0),
        level: clampInt(data.level, 1, MAX_LEVEL, 1),
        xp: clampInt(data.xp, 0, 10, 0),
        checkpoint: clampInt(data.checkpoint, 0, CHECKPOINTS.length - 1, 0),
        skills,
        offers,
        log: logEntries.length
          ? logEntries
          : [{ type: "info", text: "SESSION RESTORED." }],
        status: statusValue,
      };
      if (restored.offers.length !== 3) {
        restored.offers = generateOffersFor(restored);
      }
      return restored;
    } catch (error) {
      return null;
    }
  };

  /* ---------- Merging ---------- */

  const resolveMerges = () => {
    let mergedAny = false;
    let guard = 0;
    while (guard++ < 12) {
      const groups = new Map();
      for (const item of state.items) {
        const key = `${item.key}:${item.level}`;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(item);
      }
      let mergedThisPass = false;
      for (const group of groups.values()) {
        if (group.length < 3) continue;
        const target = group[0];
        const removed = group.slice(1, 3);
        const removedIds = new Set(removed.map((item) => item.uid));
        state.items = state.items.filter((item) => !removedIds.has(item.uid));
        if (selectedUid && removedIds.has(selectedUid)) selectedUid = null;
        target.level += 1;
        const cat = catOf(target);
        log(
          "ok",
          `MERGE // ${cat.short} ×3 → L${target.level} (+${levelValue(target)} base value)`
        );
        mergedThisPass = true;
        mergedAny = true;
        break;
      }
      if (!mergedThisPass) break;
    }
    return mergedAny;
  };

  /* ---------- Scoring ---------- */

  const ruleMatchesCell = (rule, x, y) => {
    if (rule.type === "skipRow") return y + 1 === rule.row;
    if (rule.type === "skipColumn") return getColumnLetter(x) === rule.column;
    return false;
  };

  const describeRule = (rule) => {
    switch (rule.type) {
      case "skipTag":
        return {
          kind: "skip",
          label: `${TAGS[rule.tag].label} UNSCANNED`,
          note: "No value from this type.",
        };
      case "skipRow":
        return {
          kind: "skip",
          label: `ROW ${rule.row} UNSCANNED`,
          note: "Any file touching this row scores 0.",
        };
      case "skipColumn":
        return {
          kind: "skip",
          label: `COLUMN ${rule.column} UNSCANNED`,
          note: "Any file touching this column scores 0.",
        };
      case "skipLevel":
        return {
          kind: "skip",
          label: `LEVEL ${rule.level} UNSCANNED`,
          note: "Exact level only.",
        };
      case "duplicate":
        return {
          kind: "skip",
          label: "DUPLICATE FILES SCORE ONCE",
          note: "Only the highest-level copy of each file counts.",
        };
      case "bonusTag":
        return {
          kind: "bonus",
          label: `${TAGS[rule.tag].label} SCORE ×${rule.mult}`,
          note: "Final value multiplier.",
        };
      default:
        return { kind: "skip", label: "UNKNOWN PROTOCOL", note: "" };
    }
  };

  const evaluateScanFor = (snap) => {
    const cp = CHECKPOINTS[snap.checkpoint];
    const rules = cp.rules || [];
    const skipTags = new Set();
    const skipLevels = new Set();
    const skipRows = new Set();
    const skipCols = new Set();
    let duplicateRule = false;
    const bonusTags = new Map();

    for (const rule of rules) {
      if (rule.type === "skipTag") skipTags.add(rule.tag);
      else if (rule.type === "skipLevel") skipLevels.add(rule.level);
      else if (rule.type === "skipRow") skipRows.add(rule.row);
      else if (rule.type === "skipColumn") skipCols.add(rule.column);
      else if (rule.type === "duplicate") duplicateRule = true;
      else if (rule.type === "bonusTag") {
        bonusTags.set(rule.tag, (bonusTags.get(rule.tag) || 1) * rule.mult);
      }
    }

    const cellMap = new Map();
    const cellsByUid = new Map();
    for (const item of snap.items) {
      const cells = itemCells(item);
      cellsByUid.set(item.uid, cells);
      for (const cell of cells) cellMap.set(cellKey(cell.x, cell.y), item.uid);
    }

    const info = new Map();
    for (const item of snap.items) {
      const cat = CATALOG[item.key];
      const cells = cellsByUid.get(item.uid) || [];
      const encrypted = Boolean(cat.effect && cat.effect.type === "encrypted");
      let reason = null;
      let reasonShort = null;

      if (!encrypted) {
        if (skipTags.has(cat.tag)) {
          reason = `${TAGS[cat.tag].label} UNSCANNED`;
          reasonShort = TAGS[cat.tag].short;
        } else if (skipLevels.has(item.level)) {
          reason = `LEVEL ${item.level} UNSCANNED`;
          reasonShort = `L${item.level}`;
        } else {
          const badRow = Array.from(skipRows).find((row) =>
            cells.some((cell) => cell.y + 1 === row)
          );
          if (badRow) {
            reason = `TOUCHES ROW ${badRow} — UNSCANNED`;
            reasonShort = `R${badRow}`;
          } else {
            const badCol = Array.from(skipCols).find((col) =>
              cells.some((cell) => getColumnLetter(cell.x) === col)
            );
            if (badCol) {
              reason = `TOUCHES COLUMN ${badCol} — UNSCANNED`;
              reasonShort = `COL ${badCol}`;
            }
          }
        }
      }

      info.set(item.uid, {
        item,
        cat,
        cells,
        scored: !reason,
        reason,
        reasonShort,
        base: 0,
        flat: 0,
        skillBonus: 0,
        effectBonus: 0,
        mult: 1,
        total: 0,
      });
    }

    if (duplicateRule) {
      const byKey = new Map();
      for (const entry of info.values()) {
        if (!entry.scored) continue;
        if (!byKey.has(entry.item.key)) byKey.set(entry.item.key, []);
        byKey.get(entry.item.key).push(entry);
      }
      for (const group of byKey.values()) {
        if (group.length <= 1) continue;
        group.sort((a, b) => b.item.level - a.item.level);
        for (let i = 1; i < group.length; i++) {
          const entry = group[i];
          entry.scored = false;
          entry.reason = "DUPLICATE FILE — ONLY HIGHEST COPY SCORES";
          entry.reasonShort = "DUP";
        }
      }
    }

    for (const entry of info.values()) {
      if (!entry.scored) continue;
      entry.base = levelValue(entry.item);
      let skillBonus = 0;
      for (const skillKey of snap.skills) {
        const skill = SKILLS[skillKey];
        if (skill && skill.tag === entry.cat.tag) skillBonus += 1;
      }
      entry.skillBonus = skillBonus;
    }

    const addBonus = (targetEntry, amount) => {
      if (!targetEntry || !targetEntry.scored) return;
      targetEntry.effectBonus += amount;
    };

    for (const entry of info.values()) {
      if (!entry.scored) continue;
      const effect = entry.cat.effect;
      if (!effect) continue;

      if (effect.type === "link") {
        const neighbors = new Set();
        for (const cell of entry.cells) {
          const around = [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ];
          for (const [dx, dy] of around) {
            const otherUid = cellMap.get(cellKey(cell.x + dx, cell.y + dy));
            if (otherUid && otherUid !== entry.item.uid) neighbors.add(otherUid);
          }
        }
        for (const otherUid of neighbors) {
          const other = info.get(otherUid);
          if (other && other.scored) addBonus(other, 1);
        }
      } else if (effect.type === "row") {
        const rows = new Set(entry.cells.map((cell) => cell.y));
        for (const other of info.values()) {
          if (other.item.uid === entry.item.uid || !other.scored) continue;
          if (other.cells.some((cell) => rows.has(cell.y))) addBonus(other, 1);
        }
      } else if (effect.type === "tagBoost") {
        for (const other of info.values()) {
          if (other.scored && other.cat.tag === effect.tag) addBonus(other, 1);
        }
      }
    }

    let total = 0;
    for (const entry of info.values()) {
      if (!entry.scored) {
        entry.total = 0;
        continue;
      }
      entry.flat = entry.skillBonus + entry.effectBonus;
      entry.mult = bonusTags.get(entry.cat.tag) || 1;
      entry.total = Math.floor((entry.base + entry.flat) * entry.mult);
      total += entry.total;
    }

    return {
      cp,
      rules,
      info,
      total,
      target: cp.target,
      passed: total >= cp.target,
    };
  };

  /* ---------- Rendering ---------- */

  const initOutcomeTitles = () => {
    if (window.ParticleText && typeof window.ParticleText.initPageTitles === "function") {
      window.ParticleText.initPageTitles();
    }
  };

  const renderHud = (result) => {
    if (refs.hudCheckpoint) refs.hudCheckpoint.textContent = String(state.checkpoint + 1);
    if (refs.hudValuation) {
      refs.hudValuation.textContent = `${result.total} / ${result.target}`;
    }
    if (refs.hudCredits) refs.hudCredits.textContent = String(state.credits);
    if (refs.hudCreditsInline) refs.hudCreditsInline.textContent = String(state.credits);
    if (refs.hudLives) refs.hudLives.textContent = String(state.lives);
    if (refs.hudLevel) refs.hudLevel.textContent = String(state.level);
    if (refs.hudXp) {
      refs.hudXp.textContent =
        state.level >= MAX_LEVEL ? "MAX" : `${state.xp}/${xpNeedFor(state.level)} XP`;
    }
    if (refs.gridMeta) {
      refs.gridMeta.textContent = `${state.gridCols} × ${state.gridRows} // ${freeCellCount(state)} CELLS FREE`;
    }
  };

  const renderGrid = (result) => {
    if (!refs.grid) return;
    refs.grid.style.setProperty("--cols", String(state.gridCols));
    refs.grid.style.setProperty("--rows", String(state.gridRows));
    const selected = selectedItem();
    const rules = CHECKPOINTS[state.checkpoint].rules || [];
    const frag = document.createDocumentFragment();

    for (let y = 0; y < state.gridRows; y++) {
      for (let x = 0; x < state.gridCols; x++) {
        const cell = el("button", "exfil-cell");
        cell.type = "button";
        cell.dataset.cell = `${x},${y}`;
        cell.style.gridColumn = String(x + 1);
        cell.style.gridRow = String(y + 1);
        const redacted = rules.some((rule) => ruleMatchesCell(rule, x, y));
        if (redacted) cell.classList.add("is-redacted");
        if (selected && canPlaceFor(state, selected.key, x, y, selected.rot, selected.uid)) {
          cell.classList.add("is-valid");
        }
        cell.appendChild(el("span", "cell-coord", `${getColumnLetter(x)}${y + 1}`));
        cell.setAttribute(
          "aria-label",
          `Column ${getColumnLetter(x)}, row ${y + 1}${redacted ? ", redacted" : ""}`
        );
        frag.appendChild(cell);
      }
    }

    for (const item of state.items) {
      const cat = CATALOG[item.key];
      const dims = dimsOf(item);
      const entry = result.info.get(item.uid);
      const scored = Boolean(entry && entry.scored);
      const button = el("button", `exfil-item tag-${cat.tag}`);
      button.type = "button";
      button.dataset.itemUid = item.uid;
      button.style.gridColumn = `${item.x + 1} / span ${dims.w}`;
      button.style.gridRow = `${item.y + 1} / span ${dims.h}`;
      if (dims.w * dims.h >= 4) button.classList.add("is-large");
      if (selected && selected.uid === item.uid) button.classList.add("is-selected");
      if (!scored) button.classList.add("is-unscored");

      const effectText = cat.effect ? ` // ${cat.effect.text}` : "";
      const statusText = scored
        ? `scores ${entry.total}`
        : `unscored: ${entry ? entry.reason : "unknown"}`;
      button.title = `${cat.name} // ${TAGS[cat.tag].label} // L${item.level} // base ${levelValue(item)}${effectText} // ${statusText}`;
      button.setAttribute(
        "aria-label",
        `${cat.name}, level ${item.level}, ${TAGS[cat.tag].label}, ${statusText}`
      );

      const top = el("span", "item-top");
      top.appendChild(el("span", "item-level", `L${item.level}`));
      top.appendChild(el("span", "item-score", scored ? `+${entry.total}` : "0"));

      const flag = el("span", "item-flag");
      if (!scored) {
        flag.textContent = entry && entry.reasonShort ? entry.reasonShort : "SKIP";
        flag.classList.add("item-flag--skip");
      } else if (entry.mult > 1) {
        flag.textContent = `×${entry.mult}`;
        flag.classList.add("item-flag--mult");
      } else if (cat.effect) {
        flag.textContent = "✦";
        flag.classList.add("item-flag--effect");
      }

      button.append(top, el("span", "item-name", cat.short), flag);
      frag.appendChild(button);
    }

    refs.grid.replaceChildren(frag);
  };

  const renderItemActions = () => {
    if (!refs.itemHint || !refs.itemButtons) return;
    const selected = selectedItem();
    refs.itemButtons.hidden = !selected;
    if (!selected) {
      refs.itemHint.textContent =
        "Click a file to select it, then click a highlighted cell to move it. Press R to rotate.";
      return;
    }
    const cat = CATALOG[selected.key];
    const dims = dimsOf(selected);
    const rotatedRot = selected.rot ? 0 : 1;
    const canRotate = canPlaceFor(state, selected.key, selected.x, selected.y, rotatedRot, selected.uid);
    if (refs.rotateBtn) {
      refs.rotateBtn.disabled = !canRotate;
      refs.rotateBtn.title = canRotate
        ? "Rotate the selected file."
        : "Move the file to open space before rotating.";
    }
    if (refs.sellBtn) {
      refs.sellBtn.textContent = `SELL +${sellValueFor(selected)} CR`;
    }
    refs.itemHint.textContent = `SELECTED: ${cat.name} // ${TAGS[cat.tag].label} // L${selected.level} // ${dims.w}×${dims.h}${cat.effect ? ` // ${cat.effect.text}` : ""}`;
  };

  const renderScan = (result) => {
    const cp = CHECKPOINTS[state.checkpoint];
    if (refs.scanTitle) {
      refs.scanTitle.textContent = `CHECKPOINT ${String(state.checkpoint + 1).padStart(2, "0")} // ${cp.title}`;
    }
    if (refs.scanMeta) {
      refs.scanMeta.textContent = `QUOTA ${cp.target} // PAYOUT ${cp.payout} CR`;
    }
    if (refs.rulesEl) {
      const rules = cp.rules && cp.rules.length ? cp.rules.map(describeRule) : [
        { kind: "base", label: "FULL SCAN", note: "All placed files are scored." },
      ];
      const frag = document.createDocumentFragment();
      for (const rule of rules) {
        const li = el("li", `rule rule--${rule.kind}`);
        li.appendChild(el("span", "rule-label", rule.label));
        if (rule.note) li.appendChild(el("span", "rule-note", rule.note));
        frag.appendChild(li);
      }
      refs.rulesEl.replaceChildren(frag);
    }
    if (refs.scanValue) refs.scanValue.textContent = String(result.total);
    if (refs.scanTarget) refs.scanTarget.textContent = String(cp.target);
    const estimate = refs.scanValue ? refs.scanValue.closest(".scan-estimate") : null;
    if (estimate) {
      estimate.classList.toggle("is-cleared", result.total >= cp.target);
      estimate.classList.toggle("is-short", result.total < cp.target);
    }
    if (refs.statusEl) {
      refs.statusEl.textContent = status.text;
      refs.statusEl.className = `scan-status${status.kind ? ` is-${status.kind}` : ""}`;
    }
    if (refs.scanBtn) refs.scanBtn.disabled = state.status !== "playing";
  };

  const renderOffers = () => {
    if (!refs.offersEl) return;
    const frag = document.createDocumentFragment();
    state.offers.forEach((offer, index) => {
      const card = el("article", "offer");
      let tagLabel = "";
      let title = "";
      let meta = [];
      let effectText = "";
      let disabled = false;
      let buttonText = "BUY";

      if (offer.kind === "item") {
        const cat = CATALOG[offer.key];
        if (!cat) return;
        card.classList.add(`tag-${cat.tag}`);
        tagLabel = TAGS[cat.tag].label;
        title = cat.name;
        meta = ["L1", `${cat.w}×${cat.h}`, `VALUE ${cat.value}`];
        if (cat.effect) effectText = cat.effect.text;
        if (!offer.bought && !findPlacementFor(state, offer.key)) {
          disabled = true;
          buttonText = "NO ROOM";
        }
      } else if (offer.kind === "skill") {
        const skill = SKILLS[offer.key];
        if (!skill) return;
        card.classList.add("offer--skill");
        tagLabel = `SKILL // ${TAGS[skill.tag].label}`;
        title = skill.name;
        effectText = skill.desc;
      } else {
        card.classList.add("offer--expansion");
        tagLabel = "CONTAINER";
        title = "EXPANSION PERMIT";
        meta = [`CURRENT: ${state.gridCols}×${state.gridRows}`];
        effectText = "Adds one row or column to the container (next expansion in sequence).";
        if (!offer.bought && !canExpandGridFor(state)) disabled = true;
      }

      if (!offer.bought && state.credits < offer.price) disabled = true;
      if (offer.bought) {
        card.classList.add("is-bought");
        buttonText = "SOLD";
      } else if (disabled && buttonText === "BUY") {
        buttonText = "BUY";
      }

      const head = el("header", "offer-head");
      head.appendChild(el("span", "offer-tag", tagLabel));
      head.appendChild(
        el("span", "", offer.bought ? "SOLD" : `OFFER ${String(index + 1).padStart(2, "0")}`)
      );
      card.appendChild(head);
      card.appendChild(el("h3", "offer-name", title));
      if (meta.length) card.appendChild(el("p", "offer-meta", meta.join(" // ")));
      if (effectText) card.appendChild(el("p", "offer-effect", effectText));

      const foot = el("footer", "offer-foot");
      foot.appendChild(el("span", "offer-price", `${offer.price} CR`));
      const button = el("button", "offer-buy", buttonText);
      button.type = "button";
      button.dataset.offerIndex = String(index);
      button.disabled = Boolean(offer.bought || disabled || state.status !== "playing");
      if (button.disabled && !offer.bought) {
        button.title =
          offer.kind === "item" && !findPlacementFor(state, offer.key)
            ? "No placement available in the container."
            : "Not enough credits.";
      }
      foot.appendChild(button);
      card.appendChild(foot);
      frag.appendChild(card);
    });
    refs.offersEl.replaceChildren(frag);
  };

  const renderServices = () => {
    const lifeCost = extraLifeCost();
    if (refs.lifeCostEl) refs.lifeCostEl.textContent = `${lifeCost} CR`;
    if (refs.refreshBtn) {
      refs.refreshBtn.disabled = state.status !== "playing" || state.credits < REFRESH_COST;
    }
    if (refs.manualBtn) {
      refs.manualBtn.disabled =
        state.status !== "playing" || state.credits < MANUAL_COST || state.level >= MAX_LEVEL;
    }
    if (refs.lifeBtn) {
      refs.lifeBtn.disabled =
        state.status !== "playing" || state.credits < lifeCost || state.lives >= MAX_LIVES;
    }
    if (refs.vendorQuip) {
      refs.vendorQuip.textContent = VENDOR_QUIPS[state.checkpoint % VENDOR_QUIPS.length];
    }
    if (refs.ownedSkillsEl) {
      const owned = state.skills
        .map((key) => (SKILLS[key] ? SKILLS[key].name : null))
        .filter(Boolean);
      refs.ownedSkillsEl.textContent = owned.length ? owned.join(" // ") : "NONE";
    }
  };

  const renderLog = () => {
    if (!refs.logEl) return;
    const frag = document.createDocumentFragment();
    for (const entry of state.log) {
      const li = el("li", `log-line log-line--${entry.type || "info"}`);
      li.textContent = entry.text;
      frag.appendChild(li);
    }
    refs.logEl.replaceChildren(frag);
    refs.logEl.scrollTop = refs.logEl.scrollHeight;
  };

  const renderOutcome = () => {
    if (!state || !refs.winEl || !refs.failEl) return;
    const won = state.status === "won";
    const failed = state.status === "failed";
    refs.winEl.hidden = !won;
    refs.failEl.hidden = !failed;

    if (won) {
      const result = evaluateScanFor(state);
      if (refs.winStatsEl) {
        refs.winStatsEl.textContent = `CHECKPOINTS 10 / 10 // COVERS ${state.lives} // LEVEL ${state.level} // CREDITS ${state.credits}`;
      }
    } else if (failed) {
      const cp = CHECKPOINTS[state.checkpoint];
      const total = evaluateScanFor(state).total;
      if (refs.failStatsEl) {
        refs.failStatsEl.textContent = `CHECKPOINT ${state.checkpoint + 1} / 10 // VALUATION ${total} / ${cp.target} // LEVEL ${state.level}`;
      }
    }

    const active = won ? "won" : failed ? "failed" : null;
    if (active && outcomeReady !== active) {
      outcomeReady = active;
      initOutcomeTitles();
      const panel = won ? refs.winEl : refs.failEl;
      const title = won ? refs.winTitleEl : refs.failTitleEl;
      if (panel) {
        panel.scrollIntoView({
          behavior: prefersReducedMotion() ? "auto" : "smooth",
          block: "center",
        });
      }
      if (title) title.focus({ preventScroll: true });
      if (won && window.InjectFx && typeof window.InjectFx.celebrate === "function") {
        window.InjectFx.celebrate();
      }
    } else if (!active) {
      outcomeReady = null;
    }
  };

  const render = () => {
    if (!state) return;
    const result = evaluateScanFor(state);
    renderHud(result);
    renderGrid(result);
    renderItemActions();
    renderScan(result);
    renderOffers();
    renderServices();
    renderLog();
    renderOutcome();
  };

  /* ---------- Actions ---------- */

  const handleItemClick = (uid) => {
    if (state.status !== "playing") return;
    if (selectedUid === uid) {
      selectedUid = null;
    } else {
      selectedUid = uid;
      setStatus("", "");
    }
    render();
  };

  const handleCellClick = (cellData) => {
    if (state.status !== "playing" || !selectedUid) return;
    const parts = String(cellData || "").split(",");
    const x = Number(parts[0]);
    const y = Number(parts[1]);
    if (!Number.isInteger(x) || !Number.isInteger(y)) return;
    const item = selectedItem();
    if (!item) {
      selectedUid = null;
      render();
      return;
    }
    if (!canPlaceFor(state, item.key, x, y, item.rot, item.uid)) {
      setStatus("DOESN'T FIT AT THAT ANCHOR.", "warn");
      render();
      return;
    }
    item.x = x;
    item.y = y;
    selectedUid = null;
    const cat = CATALOG[item.key];
    setStatus(`MOVED ${cat.short} TO ${getColumnLetter(x)}${y + 1}.`, "ok");
    save();
    render();
  };

  const handleRotate = () => {
    if (state.status !== "playing") return;
    const item = selectedItem();
    if (!item) return;
    const nextRot = item.rot ? 0 : 1;
    if (!canPlaceFor(state, item.key, item.x, item.y, nextRot, item.uid)) {
      setStatus("ROTATION BLOCKED — MOVE IT TO OPEN SPACE FIRST.", "warn");
      render();
      return;
    }
    item.rot = nextRot;
    setStatus(`ROTATED ${CATALOG[item.key].short}.`, "info");
    save();
    render();
  };

  const handleSell = () => {
    if (state.status !== "playing") return;
    const item = selectedItem();
    if (!item) return;
    const cat = CATALOG[item.key];
    const value = sellValueFor(item);
    state.items = state.items.filter((entry) => entry.uid !== item.uid);
    state.credits += value;
    selectedUid = null;
    log("info", `SOLD ${cat.short} L${item.level} → +${value} CR`);
    setStatus(`SOLD ${cat.short} FOR ${value} CR.`, "ok");
    save();
    render();
  };

  const buyOffer = (index) => {
    if (state.status !== "playing") return;
    const offer = state.offers[index];
    if (!offer || offer.bought) return;
    if (state.credits < offer.price) {
      setStatus("NOT ENOUGH CREDITS.", "warn");
      render();
      return;
    }

    if (offer.kind === "item") {
      const cat = CATALOG[offer.key];
      const placement = findPlacementFor(state, offer.key);
      if (!placement) {
        setStatus(`NO ROOM FOR ${cat.name} — REPACK OR SELL A FILE.`, "warn");
        render();
        return;
      }
      state.credits -= offer.price;
      offer.bought = true;
      const item = {
        uid: `i${state.nextUid++}`,
        key: offer.key,
        level: 1,
        x: placement.x,
        y: placement.y,
        rot: placement.rot,
      };
      state.items.push(item);
      log(
        "info",
        `MR. POCKETS: ${cat.short} L1 placed at ${getColumnLetter(placement.x)}${placement.y + 1} (−${offer.price} CR)`
      );
      selectedUid = null;
      const merged = resolveMerges();
      setStatus(`${cat.name} placed${merged ? " // MERGE EXECUTED" : ""}.`, "ok");
      save();
      render();
      return;
    }

    if (offer.kind === "skill") {
      const skill = SKILLS[offer.key];
      if (!skill) return;
      if (state.skills.includes(offer.key)) {
        offer.bought = true;
        render();
        return;
      }
      state.credits -= offer.price;
      offer.bought = true;
      state.skills.push(offer.key);
      log("ok", `SKILL ACQUIRED // ${skill.name} — ${skill.desc}`);
      setStatus(`${skill.name} ACQUIRED.`, "ok");
      save();
      render();
      return;
    }

    if (offer.kind === "expansion") {
      const size = expandGridFor(state);
      if (!size) {
        setStatus("CONTAINER ALREADY AT MAX SIZE.", "warn");
        render();
        return;
      }
      state.credits -= offer.price;
      offer.bought = true;
      log("ok", `CONTAINER EXPANDED TO ${size} (−${offer.price} CR)`);
      setStatus(`CONTAINER EXPANDED TO ${size}.`, "ok");
      save();
      render();
    }
  };

  const refreshRack = () => {
    if (state.status !== "playing") return;
    if (state.credits < REFRESH_COST) {
      setStatus("NOT ENOUGH CREDITS TO REFRESH.", "warn");
      render();
      return;
    }
    state.credits -= REFRESH_COST;
    state.offers = generateOffersFor(state);
    selectedUid = null;
    log("info", `MR. POCKETS: rack rotated (−${REFRESH_COST} CR)`);
    setStatus("RACK ROTATED. THREE NEW OFFERS.", "info");
    save();
    render();
  };

  const buyManual = () => {
    if (state.status !== "playing" || state.level >= MAX_LEVEL) return;
    if (state.credits < MANUAL_COST) {
      setStatus("NOT ENOUGH CREDITS.", "warn");
      render();
      return;
    }
    state.credits -= MANUAL_COST;
    log("info", `MR. POCKETS: field manual (+1 XP, −${MANUAL_COST} CR)`);
    const beforeLevel = state.level;
    addXp(1);
    if (state.level > beforeLevel) {
      setStatus(`LEVEL UP — CONTAINER NOW ${state.gridCols}×${state.gridRows}.`, "ok");
    } else {
      setStatus(
        `FIELD MANUAL READ — ${state.xp}/${xpNeedFor(state.level)} XP.`,
        "ok"
      );
    }
    save();
    render();
  };

  const addXp = (amount) => {
    let gained = 0;
    while (state.level < MAX_LEVEL && amount > 0) {
      const need = xpNeedFor(state.level) - state.xp;
      if (amount < need) {
        state.xp += amount;
        amount = 0;
        break;
      }
      amount -= need;
      state.level += 1;
      state.xp = 0;
      gained += 1;
      const size = expandGridFor(state);
      log(
        "ok",
        `LEVEL UP // LEVEL ${state.level}${size ? ` // CONTAINER EXPANDED TO ${size}` : " // CONTAINER AT MAX"}`
      );
    }
    if (state.level >= MAX_LEVEL) state.xp = 0;
    return gained;
  };

  const buyLife = () => {
    if (state.status !== "playing" || state.lives >= MAX_LIVES) return;
    const cost = extraLifeCost();
    if (state.credits < cost) {
      setStatus("NOT ENOUGH CREDITS.", "warn");
      render();
      return;
    }
    state.credits -= cost;
    state.lives += 1;
    state.extraLivesBought += 1;
    log("ok", `MR. POCKETS: extra cover acquired (+1 LIFE, −${cost} CR)`);
    setStatus(`EXTRA COVER ADDED — ${state.lives} LIVES.`, "ok");
    save();
    render();
  };

  const runScan = () => {
    if (state.status !== "playing") return;
    const result = evaluateScanFor(state);
    const cp = result.cp;
    const checkpointNumber = state.checkpoint + 1;
    selectedUid = null;

    if (result.passed) {
      state.credits += cp.payout;
      log(
        "ok",
        `CHECKPOINT ${String(checkpointNumber).padStart(2, "0")} CLEARED // VALUATION ${result.total} / ${cp.target} // PAYOUT +${cp.payout} CR`
      );
      addXp(1);

      if (state.checkpoint >= CHECKPOINTS.length - 1) {
        state.status = "won";
        log("ok", "EXFIL COMPLETE // CLIENT: MOSSAD // RECEIPT: PAID IN FULL");
        markComplete();
        save();
        render();
        return;
      }

      state.checkpoint += 1;
      state.offers = generateOffersFor(state);
      setStatus(
        `CHECKPOINT ${String(checkpointNumber).padStart(2, "0")} CLEARED — ${result.total} / ${cp.target}. PAYOUT +${cp.payout} CR. NEXT RACK LOADED.`,
        "ok"
      );
      save();
      render();
      return;
    }

    state.lives = Math.max(0, state.lives - 1);
    log(
      "err",
      `CHECKPOINT ${String(checkpointNumber).padStart(2, "0")} SHORTFALL // VALUATION ${result.total} / ${cp.target} // COVER BURNED`
    );
    if (state.lives <= 0) {
      state.status = "failed";
      log("err", "EXFIL ABORTED // NO COVERS REMAINING // CONTAINER SEIZED");
      save();
      render();
      return;
    }
    setStatus(
      `VALUATION SHORT — ${result.total} / ${cp.target}. COVER LOST. ${state.lives} REMAINING. REPACK AND SCAN AGAIN.`,
      "err"
    );
    save();
    render();
  };

  const resetRun = () => {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (error) {
      /* ignore */
    }
    state = createInitialState();
    selectedUid = null;
    status = { text: "", kind: "info" };
    outcomeReady = null;
    save();
    render();
  };

  /* ---------- Events ---------- */

  if (refs.grid) {
    refs.grid.addEventListener("click", (event) => {
      const target = event.target;
      if (!target || typeof target.closest !== "function") return;
      const itemBtn = target.closest("[data-item-uid]");
      if (itemBtn) {
        handleItemClick(itemBtn.dataset.itemUid);
        return;
      }
      const cellBtn = target.closest("[data-cell]");
      if (cellBtn) handleCellClick(cellBtn.dataset.cell);
    });
  }

  if (refs.rotateBtn) refs.rotateBtn.addEventListener("click", handleRotate);
  if (refs.sellBtn) refs.sellBtn.addEventListener("click", handleSell);
  if (refs.deselectBtn) {
    refs.deselectBtn.addEventListener("click", () => {
      selectedUid = null;
      setStatus("", "");
      render();
    });
  }
  if (refs.scanBtn) refs.scanBtn.addEventListener("click", runScan);

  if (refs.offersEl) {
    refs.offersEl.addEventListener("click", (event) => {
      const target = event.target;
      if (!target || typeof target.closest !== "function") return;
      const btn = target.closest("[data-offer-index]");
      if (!btn || btn.disabled) return;
      buyOffer(Number(btn.dataset.offerIndex));
    });
  }

  if (refs.refreshBtn) refs.refreshBtn.addEventListener("click", refreshRack);
  if (refs.manualBtn) refs.manualBtn.addEventListener("click", buyManual);
  if (refs.lifeBtn) refs.lifeBtn.addEventListener("click", buyLife);

  refs.resetBtns.forEach((btn) => btn.addEventListener("click", resetRun));

  document.addEventListener("keydown", (event) => {
    const tagName = event.target && event.target.tagName ? event.target.tagName : "";
    if (tagName === "INPUT" || tagName === "TEXTAREA" || tagName === "SELECT") return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === "r" || event.key === "R") {
      if (selectedUid) {
        event.preventDefault();
        handleRotate();
      }
    } else if (event.key === "Escape" && selectedUid) {
      selectedUid = null;
      setStatus("", "");
      render();
    }
  });

  /* ---------- Init ---------- */

  state = loadState();
  if (!state) {
    state = createInitialState();
    save();
  }
  render();
})();
