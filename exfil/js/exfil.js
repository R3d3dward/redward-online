/* POCKETS // EXFIL — data exfiltration inventory roguelite.
   Ten scan checkpoints. Before each checkpoint Mr. Pockets offers a five-card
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
  const OFFER_COUNT = 5;
  const SELL_RATIO = 0.35;
  const LOG_LIMIT = 80;

  const TAGS = {
    archive: { label: "ARCHIVE", short: "ARCH" },
    container: { label: "CONTAINER", short: "CONT" },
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
    catalog: {
      short: "CATALOG",
      name: "CARD CATALOG",
      tag: "archive",
      w: 2,
      h: 1,
      value: 3,
      cost: 6,
      effect: { type: "tagBoost", tag: "archive", text: "Scored ARCHIVE files +1 value." },
    },
    crate: {
      short: "CRATE",
      name: "PACKING CRATE",
      tag: "container",
      w: 1,
      h: 1,
      value: 2,
      cost: 5,
    },
    pallet: {
      short: "PALLET",
      name: "PALLET STACK",
      tag: "container",
      w: 2,
      h: 1,
      value: 4,
      cost: 9,
      effect: { type: "tagBoost", tag: "container", text: "Scored CONTAINER files +1 value." },
    },
    kali: {
      short: "KALI",
      name: "KALI LINUX",
      tag: "system",
      w: 2,
      h: 3,
      value: 12,
      cost: 15,
      effect: { type: "sizeSelf", text: "Gains +1 value per occupied cell." },
    },
    abbottabad: {
      short: "MIRROR",
      name: "MIRROR: ABBOTTABAD HDD",
      tag: "system",
      w: 3,
      h: 2,
      value: 12,
      cost: 16,
      effect: {
        type: "sizeTag",
        tag: "system",
        per: 2,
        text: "Scored SYSTEM IMAGE files +1 value per 2 occupied cells.",
      },
    },
    ensemble: {
      short: "ENSEMBLE",
      name: "MODEL ENSEMBLE",
      tag: "weights",
      w: 2,
      h: 2,
      value: 6,
      cost: 9,
      effect: { type: "kin", text: "Gains +1 value for each other scored file sharing its type." },
    },
    quantized: {
      short: "QUANTIZED",
      name: "QUANTIZED WEIGHTS",
      tag: "weights",
      w: 1,
      h: 2,
      value: 3,
      cost: 6,
      effect: { type: "tagBoost", tag: "weights", text: "Scored MODEL WEIGHTS files +1 value." },
    },
    worm: {
      short: "WORM",
      name: "ROGUE WORM",
      tag: "program",
      shape: [[0, 0], [1, 0], [1, 1]],
      value: 4,
      cost: 9,
      effect: { type: "double", text: "Scores twice." },
    },
    backdoor: {
      short: "BACKDOOR",
      name: "BACKDOOR",
      tag: "program",
      shape: [[0, 0], [1, 0], [2, 0], [1, 1]],
      value: 6,
      cost: 10,
      effect: { type: "tagBoost", tag: "program", text: "Scored PROGRAM files +1 value." },
    },
    sleeper: {
      short: "SLEEPER",
      name: "SLEEPER AGENT",
      tag: "identity",
      w: 2,
      h: 2,
      value: 12,
      cost: 8,
      effect: {
        type: "dormant",
        turns: 2,
        text: "Dormant: scores 0 until 2 cleared checkpoints pass with it in the container, then scores full value.",
      },
    },
    handler: {
      short: "HANDLER",
      name: "HANDLER DOSSIER",
      tag: "identity",
      w: 1,
      h: 2,
      value: 3,
      cost: 6,
      effect: { type: "tagBoost", tag: "identity", text: "Scored IDENTITY files +1 value." },
    },
    ledger: {
      short: "LEDGER",
      name: "BANK LEDGER",
      tag: "archive",
      w: 1,
      h: 2,
      value: 2,
      cost: 4,
      effect: {
        type: "credit",
        amount: 2,
        text: "Low valuation. Adds +2 CR when scored in a cleared checkpoint.",
      },
    },
    bearer: {
      short: "BEARER",
      name: "BEARER BONDS",
      tag: "archive",
      w: 2,
      h: 2,
      value: 5,
      cost: 9,
      effect: {
        type: "credit",
        amount: 4,
        text: "Low valuation. Adds +4 CR when scored in a cleared checkpoint.",
      },
    },
    adapter: {
      short: "ADAPTER",
      name: "PROTOCOL ADAPTER",
      tag: "program",
      w: 1,
      h: 1,
      value: 2,
      cost: 7,
      effect: {
        type: "adjTypes",
        amount: 2,
        text: "Gains +2 value for each unique file type orthogonally adjacent to it.",
      },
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
    packer: {
      name: "PACKER",
      tag: "container",
      cost: 9,
      desc: "Scored CONTAINER files +1 value.",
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
    "Fresh stock. Five picks. No questions, no receipts.",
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
    gridShell: document.querySelector(".grid-shell"),
    containerPanel: document.querySelector(".container-panel"),
    stageTrack: document.querySelector("[data-stage-track]"),
    synergyEl: document.querySelector("[data-synergy]"),
    valuationMeter: document.querySelector("[data-valuation-meter]"),
    valuationFill: document.querySelector("[data-valuation-fill]"),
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
  let scanning = false;
  let scanFrame = 0;
  let scanTimer = 0;
  let verdictTimer = 0;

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

  const shapeCache = new Map();

  const baseCellsFor = (cat) => {
    if (Array.isArray(cat.shape)) return cat.shape.map(([x, y]) => [x, y]);
    const cells = [];
    for (let y = 0; y < cat.h; y++) {
      for (let x = 0; x < cat.w; x++) cells.push([x, y]);
    }
    return cells;
  };

  const shapeFor = (key, rot) => {
    const cat = CATALOG[key];
    if (!cat) return { cells: [], w: 0, h: 0 };
    const normalizedRot = ((toInt(rot, 0) % 4) + 4) % 4;
    const cacheKey = `${key}:${normalizedRot}`;
    const cached = shapeCache.get(cacheKey);
    if (cached) return cached;
    let cells = baseCellsFor(cat);
    let w = 0;
    let h = 0;
    for (const [cx, cy] of cells) {
      w = Math.max(w, cx + 1);
      h = Math.max(h, cy + 1);
    }
    for (let r = 0; r < normalizedRot; r++) {
      const nextW = h;
      cells = cells.map(([cx, cy]) => [h - 1 - cy, cx]);
      h = w;
      w = nextW;
    }
    cells.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
    const shape = { cells, w, h };
    shapeCache.set(cacheKey, shape);
    return shape;
  };

  const dimsOf = (item, rot = item.rot) => {
    const shape = shapeFor(item.key, rot);
    return { w: shape.w, h: shape.h };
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
    const shape = shapeFor(item.key, item.rot);
    return shape.cells.map(([dx, dy]) => ({ x: item.x + dx, y: item.y + dy }));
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
    const shape = shapeFor(key, rot);
    if (!shape.cells.length) return false;
    if (x < 0 || y < 0 || x + shape.w > snap.gridCols || y + shape.h > snap.gridRows) {
      return false;
    }
    const occupied = occupancyFor(snap, ignoreUid);
    for (const [dx, dy] of shape.cells) {
      if (occupied.has(cellKey(x + dx, y + dy))) return false;
    }
    return true;
  };

  const findPlacementFor = (snap, key) => {
    if (!CATALOG[key]) return null;
    for (let y = 0; y < snap.gridRows; y++) {
      for (let x = 0; x < snap.gridCols; x++) {
        for (let rot = 0; rot < 4; rot++) {
          if (canPlaceFor(snap, key, x, y, rot)) return { x, y, rot };
        }
      }
    }
    return null;
  };

  const freeCellCount = (snap) => {
    let used = 0;
    for (const item of snap.items) {
      used += shapeFor(item.key, item.rot).cells.length;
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
    for (let slot = 0; slot < OFFER_COUNT; slot++) {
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
        turns: 0,
        expanded: false,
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
          const level = clampInt(rawItem.level, 1, 8, 1);
          const rot = clampInt(rawItem.rot, 0, 3, 0);
          const x = toInt(rawItem.x, -1);
          const y = toInt(rawItem.y, -1);
          const shape = shapeFor(rawItem.key, rot);
          if (x < 0 || y < 0 || x + shape.w > cols || y + shape.h > rows) continue;
          const cells = shape.cells.map(([dx, dy]) => ({ x: x + dx, y: y + dy }));
          if (cells.some((cell) => occupied.has(cellKey(cell.x, cell.y)))) continue;
          let uid = typeof rawItem.uid === "string" && rawItem.uid ? rawItem.uid : nextUniqueUid();
          if (seenUids.has(uid)) uid = nextUniqueUid();
          seenUids.add(uid);
          for (const cell of cells) occupied.add(cellKey(cell.x, cell.y));
          items.push({
            uid,
            key: rawItem.key,
            level,
            x,
            y,
            rot,
            turns: clampInt(rawItem.turns, 0, 99, 0),
            expanded: Boolean(rawItem.expanded),
          });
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
      if (restored.offers.length !== OFFER_COUNT) {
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
        target.turns = Math.max(
          toInt(target.turns, 0),
          ...removed.map((item) => toInt(item.turns, 0))
        );
        target.expanded = Boolean(target.expanded || removed.some((item) => item.expanded));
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

      if (!reason) {
        const effect = cat.effect;
        if (effect && effect.type === "dormant") {
          const turns = toInt(item.turns, 0);
          const need = effect.turns || 2;
          if (turns < need) {
            reason = `DORMANT ${turns}/${need} — NOT SCORING YET`;
            reasonShort = "IDLE";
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
        double: Boolean(cat.effect && cat.effect.type === "double"),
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

    const links = [];
    const seenLinks = new Set();
    const addLink = (fromUid, toUid, kind) => {
      if (!fromUid || !toUid || fromUid === toUid) return;
      // Line geometry is symmetric; collapse A->B and B->A duplicates.
      const pair = fromUid < toUid ? `${fromUid}:${toUid}` : `${toUid}:${fromUid}`;
      const key = `${kind}:${pair}`;
      if (seenLinks.has(key)) return;
      seenLinks.add(key);
      links.push({ fromUid, toUid, kind });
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
          if (other && other.scored) {
            addBonus(other, 1);
            addLink(entry.item.uid, otherUid, "link");
          }
        }
      } else if (effect.type === "row") {
        const rows = new Set(entry.cells.map((cell) => cell.y));
        for (const other of info.values()) {
          if (other.item.uid === entry.item.uid || !other.scored) continue;
          if (other.cells.some((cell) => rows.has(cell.y))) {
            addBonus(other, 1);
            addLink(entry.item.uid, other.item.uid, "row");
          }
        }
      } else if (effect.type === "tagBoost") {
        for (const other of info.values()) {
          if (other.scored && other.cat.tag === effect.tag) {
            addBonus(other, 1);
            addLink(entry.item.uid, other.item.uid, "tag");
          }
        }
      } else if (effect.type === "kin") {
        for (const other of info.values()) {
          if (other.item.uid === entry.item.uid || !other.scored) continue;
          if (other.cat.tag === entry.cat.tag) {
            addBonus(entry, 1);
            addLink(entry.item.uid, other.item.uid, "kin");
          }
        }
      } else if (effect.type === "sizeSelf") {
        addBonus(entry, entry.cells.length);
      } else if (effect.type === "sizeTag") {
        const per = effect.per || 1;
        for (const other of info.values()) {
          if (!other.scored || other.cat.tag !== effect.tag) continue;
          const amount = Math.floor(other.cells.length / per);
          if (amount > 0) {
            addBonus(other, amount);
            addLink(entry.item.uid, other.item.uid, "size");
          }
        }
      } else if (effect.type === "adjTypes") {
        const adjacentTypes = new Map();
        for (const cell of entry.cells) {
          const around = [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ];
          for (const [dx, dy] of around) {
            const otherUid = cellMap.get(cellKey(cell.x + dx, cell.y + dy));
            if (!otherUid || otherUid === entry.item.uid) continue;
            const other = info.get(otherUid);
            if (!other || !other.scored) continue;
            if (!adjacentTypes.has(other.cat.tag)) {
              adjacentTypes.set(other.cat.tag, other.item.uid);
            }
          }
        }
        const bonus = (effect.amount || 1) * adjacentTypes.size;
        if (bonus > 0) addBonus(entry, bonus);
        for (const otherUid of adjacentTypes.values()) {
          addLink(entry.item.uid, otherUid, "adj");
        }
      }
    }

    let total = 0;
    let creditBonus = 0;
    for (const entry of info.values()) {
      if (!entry.scored) {
        entry.total = 0;
        continue;
      }
      entry.flat = entry.skillBonus + entry.effectBonus;
      entry.mult = bonusTags.get(entry.cat.tag) || 1;
      let value = Math.floor((entry.base + entry.flat) * entry.mult);
      if (entry.double) value *= 2;
      entry.total = value;
      total += value;
      const effect = entry.cat.effect;
      if (effect && effect.type === "credit") {
        creditBonus += effect.amount || 0;
      }
    }

    return {
      cp,
      rules,
      info,
      links,
      total,
      creditBonus,
      target: cp.target,
      passed: total >= cp.target,
    };
  };

  const advanceItemTurns = () => {
    for (const item of state.items) {
      const cat = CATALOG[item.key];
      const effect = cat && cat.effect;
      if (!effect || effect.type !== "dormant") continue;
      const need = effect.turns || 2;
      const before = toInt(item.turns, 0);
      if (before >= need) continue;
      item.turns = before + 1;
      if (item.turns >= need) {
        log("ok", `AWAKENED // ${cat.short} L${item.level} is now active`);
      }
    }
  };

  const expandFromContainers = (result) => {
    for (const item of state.items) {
      const cat = CATALOG[item.key];
      if (!cat || cat.tag !== "container" || item.expanded) continue;
      const entry = result.info.get(item.uid);
      if (!entry || !entry.scored) continue;
      item.expanded = true;
      const size = expandGridFor(state);
      if (!size) continue;
      log("ok", `CONTAINER // ${cat.short} L${item.level} expanded the container to ${size}`);
    }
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

  const renderStageRail = () => {
    if (!refs.stageTrack) return;
    const frag = document.createDocumentFragment();
    CHECKPOINTS.forEach((cp, index) => {
      const node = el("span", "stage-node");
      if (state.status === "won" || index < state.checkpoint) node.classList.add("is-done");
      else if (index === state.checkpoint) node.classList.add("is-current");
      else node.classList.add("is-upcoming");
      node.title = `Checkpoint ${index + 1}: ${cp.title}`;
      frag.appendChild(node);
    });
    refs.stageTrack.replaceChildren(frag);
    refs.stageTrack.setAttribute(
      "aria-label",
      `Checkpoint ${state.checkpoint + 1} of ${CHECKPOINTS.length}`
    );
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
      const shape = shapeFor(item.key, item.rot);
      const entry = result.info.get(item.uid);
      const scored = Boolean(entry && entry.scored);
      const wrapper = el("div", `exfil-item tag-${cat.tag}`);
      wrapper.dataset.uid = item.uid;
      wrapper.style.gridColumn = `${item.x + 1} / span ${shape.w}`;
      wrapper.style.gridRow = `${item.y + 1} / span ${shape.h}`;
      wrapper.style.setProperty("--item-w", String(shape.w));
      wrapper.style.setProperty("--item-h", String(shape.h));
      if (shape.cells.length >= 4) wrapper.classList.add("is-large");
      if (selected && selected.uid === item.uid) wrapper.classList.add("is-selected");
      if (!scored) wrapper.classList.add("is-unscored");

      const effectText = cat.effect ? ` // ${cat.effect.text}` : "";
      const statusText = scored
        ? `scores ${entry.total}`
        : `unscored: ${entry ? entry.reason : "unknown"}`;
      const title = `${cat.name} // ${TAGS[cat.tag].label} // L${item.level} // base ${levelValue(item)}${effectText} // ${statusText}`;

      shape.cells.forEach(([lx, ly], index) => {
        const part = el("button", "item-part");
        part.type = "button";
        part.dataset.itemUid = item.uid;
        part.style.gridColumn = String(lx + 1);
        part.style.gridRow = String(ly + 1);
        part.style.setProperty(
          "--scan-delay",
          `${((item.y + ly) * 0.055).toFixed(2)}s`
        );
        part.title = title;
        part.setAttribute(
          "aria-label",
          index === 0
            ? `${cat.name}, level ${item.level}, ${TAGS[cat.tag].label}, ${statusText}`
            : `${cat.name} cell`
        );

        if (index === 0) {
          part.classList.add("is-primary");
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
          } else if (cat.effect && cat.effect.type === "credit") {
            flag.textContent = `+${cat.effect.amount || 0} CR`;
            flag.classList.add("item-flag--credit");
          } else if (cat.effect) {
            flag.textContent = "✦";
            flag.classList.add("item-flag--effect");
          }
          part.append(top, el("span", "item-name", cat.short), flag);
        }

        wrapper.appendChild(part);
      });
      frag.appendChild(wrapper);
    }

    refs.grid.replaceChildren(frag);
  };

  const renderSynergy = (result) => {
    if (!refs.synergyEl) return;
    const svgNS = "http://www.w3.org/2000/svg";
    refs.synergyEl.setAttribute("viewBox", `0 0 ${state.gridCols} ${state.gridRows}`);
    const frag = document.createDocumentFragment();
    const centroidFor = (entry) => {
      let sx = 0;
      let sy = 0;
      for (const cell of entry.cells) {
        sx += cell.x + 0.5;
        sy += cell.y + 0.5;
      }
      const count = Math.max(1, entry.cells.length);
      return { x: sx / count, y: sy / count };
    };

    for (const link of result.links || []) {
      const from = result.info.get(link.fromUid);
      const to = result.info.get(link.toUid);
      if (!from || !to || !from.scored || !to.scored) continue;
      const a = centroidFor(from);
      const b = centroidFor(to);
      const line = document.createElementNS(svgNS, "line");
      line.setAttribute("x1", a.x.toFixed(2));
      line.setAttribute("y1", a.y.toFixed(2));
      line.setAttribute("x2", b.x.toFixed(2));
      line.setAttribute("y2", b.y.toFixed(2));
      line.setAttribute("class", `synergy-line synergy-line--${link.kind}`);
      line.setAttribute("vector-effect", "non-scaling-stroke");
      frag.appendChild(line);
    }
    refs.synergyEl.replaceChildren(frag);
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
    const rotatedRot = (toInt(selected.rot, 0) + 1) % 4;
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

  const renderStatus = () => {
    if (!refs.statusEl) return;
    refs.statusEl.textContent = status.text;
    refs.statusEl.className = `scan-status${status.kind ? ` is-${status.kind}` : ""}`;
  };

  const renderSelection = () => {
    const selected = selectedItem();
    if (refs.grid) {
      const wrappers = refs.grid.querySelectorAll(".exfil-item");
      for (let i = 0; i < wrappers.length; i++) {
        wrappers[i].classList.toggle(
          "is-selected",
          Boolean(selected && wrappers[i].dataset.uid === selected.uid)
        );
      }
    }
    renderItemActions();
    renderStatus();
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
    if (refs.valuationFill) {
      const ratio = cp.target > 0 ? Math.min(100, (result.total / cp.target) * 100) : 100;
      refs.valuationFill.style.width = `${ratio}%`;
    }
    if (refs.valuationMeter) {
      refs.valuationMeter.classList.toggle("is-cleared", result.total >= cp.target);
      refs.valuationMeter.classList.toggle("is-short", result.total < cp.target);
    }
    renderStatus();
    if (refs.scanBtn) {
      refs.scanBtn.disabled = state.status !== "playing" || scanning;
      refs.scanBtn.textContent = scanning ? "SCANNING..." : "RUN EXFIL SCAN";
    }
  };

  const makeShapePreview = (key) => {
    const shape = shapeFor(key, 0);
    const wrap = el("div", "offer-shape");
    wrap.style.gridTemplateColumns = `repeat(${shape.w}, 9px)`;
    wrap.style.gridTemplateRows = `repeat(${shape.h}, 9px)`;
    const occupied = new Set(shape.cells.map(([x, y]) => `${x},${y}`));
    for (let y = 0; y < shape.h; y++) {
      for (let x = 0; x < shape.w; x++) {
        wrap.appendChild(el("span", occupied.has(`${x},${y}`) ? "is-filled" : ""));
      }
    }
    return wrap;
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
        const shape = shapeFor(offer.key, 0);
        meta = ["L1", `${shape.w}×${shape.h}`, `VALUE ${cat.value}`];
        if (cat.tag === "container") meta.push("+1 CAPACITY ON CLEAR");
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
      const main = el("div", "offer-main");
      if (offer.kind === "item") main.appendChild(makeShapePreview(offer.key));
      const copy = el("div", "offer-copy");
      copy.appendChild(el("h3", "offer-name", title));
      if (meta.length) copy.appendChild(el("p", "offer-meta", meta.join(" // ")));
      if (effectText) copy.appendChild(el("p", "offer-effect", effectText));
      main.appendChild(copy);
      card.appendChild(main);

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

  let renderedLogRef = null;
  let renderedLogLength = 0;
  let renderedLogTail = null;

  const renderLog = () => {
    if (!refs.logEl) return;
    const entries = state.log;
    const tail = entries.length ? entries[entries.length - 1] : null;
    if (
      entries === renderedLogRef &&
      entries.length === renderedLogLength &&
      tail === renderedLogTail
    ) {
      return;
    }
    renderedLogRef = entries;
    renderedLogLength = entries.length;
    renderedLogTail = tail;
    const frag = document.createDocumentFragment();
    for (const entry of entries) {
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
    renderStageRail();
    renderGrid(result);
    renderSynergy(result);
    renderItemActions();
    renderScan(result);
    renderOffers();
    renderServices();
    renderLog();
    renderOutcome();
  };

  /* ---------- Actions ---------- */

  const handleItemClick = (uid) => {
    if (state.status !== "playing" || scanning) return;
    if (selectedUid === uid) {
      selectedUid = null;
    } else {
      selectedUid = uid;
      setStatus("", "");
    }
    renderSelection();
  };

  const handleCellClick = (cellData) => {
    if (state.status !== "playing" || scanning || !selectedUid) return;
    const parts = String(cellData || "").split(",");
    const x = Number(parts[0]);
    const y = Number(parts[1]);
    if (!Number.isInteger(x) || !Number.isInteger(y)) return;
    const item = selectedItem();
    if (!item) {
      selectedUid = null;
      renderSelection();
      return;
    }
    if (!canPlaceFor(state, item.key, x, y, item.rot, item.uid)) {
      setStatus("DOESN'T FIT AT THAT ANCHOR.", "warn");
      renderSelection();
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
    if (state.status !== "playing" || scanning) return;
    const item = selectedItem();
    if (!item) return;
    const nextRot = (toInt(item.rot, 0) + 1) % 4;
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
    if (state.status !== "playing" || scanning) return;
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
    if (state.status !== "playing" || scanning) return;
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
        turns: 0,
        expanded: false,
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
    if (state.status !== "playing" || scanning) return;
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
    if (state.status !== "playing" || scanning || state.level >= MAX_LEVEL) return;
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
    if (state.status !== "playing" || scanning || state.lives >= MAX_LIVES) return;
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

  const applyScanResult = (result) => {
    const cp = result.cp;
    const checkpointNumber = state.checkpoint + 1;

    if (result.passed) {
      const interest = Math.floor(state.credits / 10);
      const creditBonus = result.creditBonus || 0;
      const extras = [];
      if (creditBonus > 0) extras.push(`CREDIT FILES +${creditBonus} CR`);
      if (interest > 0) extras.push(`INTEREST +${interest} CR`);
      state.credits += cp.payout + creditBonus + interest;
      log(
        "ok",
        `CHECKPOINT ${String(checkpointNumber).padStart(2, "0")} CLEARED // VALUATION ${result.total} / ${cp.target} // PAYOUT +${cp.payout} CR${
          extras.length ? ` // ${extras.join(" // ")}` : ""
        }`
      );
      if (creditBonus > 0) {
        log("ok", `CREDIT FILES // +${creditBonus} CR recovered from scored files`);
      }
      if (interest > 0) {
        log("ok", `INTEREST // +${interest} CR on unspent balance`);
      }
      addXp(1);
      advanceItemTurns();
      expandFromContainers(result);

      if (state.checkpoint >= CHECKPOINTS.length - 1) {
        state.status = "won";
        log("ok", "EXFIL COMPLETE // CLIENT: MOSSAD // RECEIPT: PAID IN FULL");
        setStatus("EXFIL COMPLETE — CLIENT: MOSSAD. RECEIPT PAID IN FULL.", "ok");
        markComplete();
        save();
        render();
        return;
      }

      state.checkpoint += 1;
      state.offers = generateOffersFor(state);
      const bonusLine = [
        creditBonus > 0 ? `CREDIT FILES +${creditBonus} CR` : "",
        interest > 0 ? `INTEREST +${interest} CR` : "",
      ]
        .filter(Boolean)
        .join(", ");
      setStatus(
        `CHECKPOINT ${String(checkpointNumber).padStart(2, "0")} CLEARED — ${result.total} / ${cp.target}. PAYOUT +${cp.payout} CR${
          bonusLine ? `. ${bonusLine}` : ""
        }. NEXT RACK LOADED.`,
        "ok"
      );
      save();
      render();
      return;
    }

    const salvage = Math.max(1, Math.floor(cp.payout / 2));
    state.credits += salvage;
    state.lives = Math.max(0, state.lives - 1);
    log(
      "err",
      `CHECKPOINT ${String(checkpointNumber).padStart(2, "0")} SHORTFALL // VALUATION ${result.total} / ${cp.target} // COVER BURNED // SALVAGE +${salvage} CR`
    );
    log("info", `SALVAGE // +${salvage} CR graded from partial valuation`);
    if (state.lives <= 0) {
      state.status = "failed";
      log("err", "EXFIL ABORTED // NO COVERS REMAINING // CONTAINER SEIZED");
      setStatus("EXFIL ABORTED — NO COVERS REMAINING. CONTAINER SEIZED.", "err");
      save();
      render();
      return;
    }
    setStatus(
      `VALUATION SHORT — ${result.total} / ${cp.target}. COVER LOST. SALVAGE +${salvage} CR. ${state.lives} REMAINING. REPACK AND SCAN AGAIN.`,
      "err"
    );
    save();
    render();
  };

  const runScan = () => {
    if (state.status !== "playing" || scanning) return;
    const result = evaluateScanFor(state);
    selectedUid = null;

    if (prefersReducedMotion()) {
      applyScanResult(result);
      return;
    }

    scanning = true;
    setStatus("SCANNING CONTAINER — VALUATION CHECK IN PROGRESS...", "info");
    render();
    if (refs.gridShell) refs.gridShell.classList.add("is-scanning");
    if (refs.containerPanel) {
      refs.containerPanel.classList.remove("is-verdict-clear", "is-verdict-short");
    }
    if (refs.scanBtn) {
      refs.scanBtn.disabled = true;
      refs.scanBtn.textContent = "SCANNING...";
    }

    const duration = 850;
    const start = performance.now();
    const tickScan = (now) => {
      const t = Math.min(1, (now - start) / duration);
      const shown = Math.round(result.total * t);
      if (refs.scanValue) refs.scanValue.textContent = String(shown);
      if (refs.hudValuation) refs.hudValuation.textContent = `${shown} / ${result.target}`;
      if (refs.valuationFill) {
        refs.valuationFill.style.width = `${Math.min(100, (shown / Math.max(1, result.target)) * 100)}%`;
      }
      if (t < 1) scanFrame = requestAnimationFrame(tickScan);
    };
    scanFrame = requestAnimationFrame(tickScan);

    const finish = () => {
      if (!scanning) return;
      scanning = false;
      scanTimer = 0;
      if (scanFrame) {
        cancelAnimationFrame(scanFrame);
        scanFrame = 0;
      }
      if (refs.gridShell) refs.gridShell.classList.remove("is-scanning");
      if (refs.containerPanel) {
        refs.containerPanel.classList.remove("is-verdict-clear", "is-verdict-short");
        refs.containerPanel.classList.add(
          result.passed ? "is-verdict-clear" : "is-verdict-short"
        );
      }
      if (verdictTimer) clearTimeout(verdictTimer);
      verdictTimer = setTimeout(() => {
        if (refs.containerPanel) {
          refs.containerPanel.classList.remove("is-verdict-clear", "is-verdict-short");
        }
        verdictTimer = 0;
      }, 950);
      applyScanResult(result);
    };
    scanTimer = setTimeout(finish, duration + 120);
  };

  const resetRun = () => {
    scanning = false;
    if (scanFrame) {
      cancelAnimationFrame(scanFrame);
      scanFrame = 0;
    }
    if (scanTimer) {
      clearTimeout(scanTimer);
      scanTimer = 0;
    }
    if (verdictTimer) {
      clearTimeout(verdictTimer);
      verdictTimer = 0;
    }
    if (refs.gridShell) refs.gridShell.classList.remove("is-scanning");
    if (refs.containerPanel) {
      refs.containerPanel.classList.remove("is-verdict-clear", "is-verdict-short");
    }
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
      renderSelection();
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
      renderSelection();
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
