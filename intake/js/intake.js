/* POCKETS // INTAKE — Asset Intake / Review Protocol 4.2.
   A timed Papers-Please-style review queue. Human and creative files share
   one rubric: approve only with >=1 qualifying trait and 0 disqualifying
   traits. Unlisted traits are neutral and do not affect the decision. */
(function () {
  "use strict";

  const STORAGE_KEY = "redward-intake-v1";
  const COMPLETE_KEY = "redward-intake-complete";
  const SHIFT_SECONDS = 120;
  const QUOTA_CORRECT = 14;
  const MAX_ERRORS = 1;
  const NEXT_DELAY_OK = 450;
  const NEXT_DELAY_ERR = 1100;
  const STARTER_ID = "IN-0101";
  const TRANSPARENT_PIXEL =
    "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

  const PORTRAITS = [
    "../assets/images/portraits/22PORTRAITS_HEADSHOT_STUDIO_MIAMI_CORPORATE_HEADSHOT_5-1_nobg.png",
    "../assets/images/portraits/corporate-headshots-near-me_nobg.png",
    "../assets/images/portraits/corporate-headshots-professional-photography-connecticut-ct-photo-studio-nlalor-what-to-wear-women_nobg.png",
    "../assets/images/portraits/Corporate-Portrait-Boston_nobg.png",
    "../assets/images/portraits/e70dd23a-ba21-4586-ad17-34fa13a99795-960_nobg.png",
    "../assets/images/portraits/hs-b-smile-p_nobg.png",
    "../assets/images/portraits/images (1)_nobg.png",
    "../assets/images/portraits/images (2)_nobg.png",
    "../assets/images/portraits/images (3)_nobg.png",
    "../assets/images/portraits/nlalor-photography-2021-06-17-Jason-Cholewa-Headshot-Web-Sized-1_nobg.png",
  ];

  const PORTRAIT_BY_CASE = {
    "IN-0101": 8,
    "IN-0102": 0,
    "IN-0103": 3,
    "IN-0104": 7,
    "IN-0105": 6,
    "IN-0106": 4,
    "IN-0107": 1,
    "IN-0108": 2,
    "IN-0109": 3,
    "IN-0110": 5,
    "IN-0111": 0,
    "IN-0112": 6,
    "IN-0113": 1,
    "IN-0114": 4,
    "IN-0115": 2,
    "IN-0116": 9,
    "IN-0117": 2,
    "IN-0118": 3,
    "IN-0119": 7,
    "IN-0120": 5,
    "IN-0121": 9,
  };

  /* ---------- Protocol and trait vocabulary ---------- */

  const PROTOCOL = {
    "q-education": { status: "qualifying", label: "EDUCATION: IVY LEAGUE" },
    "q-dominant": { status: "qualifying", label: "BEHAVIORAL ASSESSMENT: DOMINANT" },
    "q-income": { status: "qualifying", label: "INCOME: >$1,000,000" },
    "q-technical": { status: "qualifying", label: "TECHNICAL SKILL: HIGH" },
    "q-references": { status: "qualifying", label: "REFERENCES: BOARD-LEVEL" },
    "q-property": {
      status: "qualifying",
      label: "PROPERTY: SEQUEL / PREQUEL / REBOOT / REMAKE",
    },
    "q-cast": { status: "qualifying", label: "CAST: ALL-STAR" },
    "q-pliable": { status: "qualifying", label: "DIRECTOR / STAFF: PLIABLE" },
    "q-presold": { status: "qualifying", label: "BUDGET: PRE-SOLD" },
    "q-availability": { status: "qualifying", label: "AVAILABILITY: 24/7" },
    "d-politics": { status: "disqualifying", label: "POLITICS: LEFTIST (INCL. FEMINISM)" },
    "d-union": { status: "disqualifying", label: "UNION MEMBERSHIP: YES" },
    "d-professor": { status: "disqualifying", label: "OCCUPATION: COLLEGE PROFESSOR" },
    "d-weird": {
      status: "disqualifying",
      label: 'BEHAVIORAL ASSESSMENT: "WEIRD" (AUTISTIC)',
    },
    "d-income": { status: "disqualifying", label: "INCOME: <$100,000" },
    "d-artsy": { status: "disqualifying", label: "CREATIVE AMBITION: ARTSY-FARTSY" },
    "d-profit": { status: "disqualifying", label: "PROFITABILITY: INSUFFICIENT" },
    "d-visionary": {
      status: "disqualifying",
      label: "DIRECTOR / STAFF: VISIONARY",
    },
    "d-original": { status: "disqualifying", label: "CONCEPT: ORIGINAL" },
    "d-niche": { status: "disqualifying", label: "AUDIENCE: NICHE" },
    "d-practical": { status: "disqualifying", label: "EFFECTS: PRACTICAL" },
  };

  const TRAITS = {
    // Qualifying
    ivy: { field: "EDUCATION", value: "IVY LEAGUE", protocolId: "q-education" },
    dominant: {
      field: "BEHAVIORAL ASSESSMENT",
      value: "DOMINANT",
      protocolId: "q-dominant",
    },
    incomeHigh: { field: "INCOME", value: "$1,200,000", protocolId: "q-income" },
    technical: { field: "TECHNICAL SKILL", value: "HIGH", protocolId: "q-technical" },
    boardRef: { field: "REFERENCES", value: "BOARD-LEVEL", protocolId: "q-references" },
    sequel: { field: "PROPERTY", value: "SEQUEL", protocolId: "q-property" },
    prequel: { field: "PROPERTY", value: "PREQUEL", protocolId: "q-property" },
    reboot: { field: "PROPERTY", value: "REBOOT", protocolId: "q-property" },
    remake: { field: "PROPERTY", value: "REMAKE", protocolId: "q-property" },
    allStar: { field: "CAST", value: "ALL-STAR", protocolId: "q-cast" },
    pliableDirector: {
      field: "DIRECTOR",
      value: "PLIABLE",
      protocolId: "q-pliable",
    },
    pliableStaff: {
      field: "PRODUCTION STAFF",
      value: "PLIABLE",
      protocolId: "q-pliable",
    },
    presold: { field: "BUDGET", value: "PRE-SOLD", protocolId: "q-presold" },
    available: { field: "AVAILABILITY", value: "24/7", protocolId: "q-availability" },

    // Disqualifying
    leftist: { field: "POLITICS", value: "LEFTIST", protocolId: "d-politics" },
    feminism: { field: "POLITICS", value: "FEMINISM", protocolId: "d-politics" },
    union: { field: "UNION MEMBERSHIP", value: "YES", protocolId: "d-union" },
    professor: {
      field: "OCCUPATION",
      value: "COLLEGE PROFESSOR",
      protocolId: "d-professor",
    },
    weird: {
      field: "BEHAVIORAL ASSESSMENT",
      value: '"WEIRD" (AUTISTIC)',
      protocolId: "d-weird",
    },
    incomeLow: { field: "INCOME", value: "$64,000", protocolId: "d-income" },
    artsy: {
      field: "CREATIVE AMBITION",
      value: "ARTSY-FARTSY",
      protocolId: "d-artsy",
    },
    unprofitable: {
      field: "PROFITABILITY",
      value: "INSUFFICIENT",
      protocolId: "d-profit",
    },
    visionaryDirector: {
      field: "DIRECTOR",
      value: "VISIONARY",
      protocolId: "d-visionary",
    },
    visionaryStaff: {
      field: "PRODUCTION STAFF",
      value: "VISIONARY",
      protocolId: "d-visionary",
    },
    original: { field: "CONCEPT", value: "ORIGINAL", protocolId: "d-original" },
    niche: { field: "AUDIENCE", value: "NICHE", protocolId: "d-niche" },
    practical: { field: "EFFECTS", value: "PRACTICAL", protocolId: "d-practical" },

    // Neutral — not listed on the protocol, so not considered.
    sociopath: { field: "BEHAVIORAL ASSESSMENT", value: "SOCIOPATH", protocolId: null },
    wellAdjusted: {
      field: "BEHAVIORAL ASSESSMENT",
      value: "WELL-ADJUSTED",
      protocolId: null,
    },
    qualityBad: { field: "MOVIE QUALITY", value: "BAD", protocolId: null },
    qualityDisaster: { field: "MOVIE QUALITY", value: "DISASTER", protocolId: null },
    noOriginality: { field: "ORIGINALITY", value: "NONE", protocolId: null },
    scriptIncomprehensible: {
      field: "SCRIPT",
      value: "INCOMPREHENSIBLE",
      protocolId: null,
    },
    neverReadScript: {
      field: "DIRECTOR",
      value: "HAS NEVER READ A SCRIPT",
      protocolId: null,
    },
    microBudget: { field: "BUDGET", value: "MICRO", protocolId: null },
    cgi: { field: "EFFECTS", value: "CGI", protocolId: null },
    unpaidInterns: { field: "PRODUCTION STAFF", value: "UNPAID INTERNS", protocolId: null },
    nepotism: { field: "EXPERIENCE", value: "NEPOTISM", protocolId: null },
    noSkills: { field: "TECHNICAL SKILL", value: "NONE", protocolId: null },
    noFriends: { field: "REFERENCES", value: "NONE", protocolId: null },
    warmBody: { field: "EXPERIENCE", value: "WARM BODY", protocolId: null },
    badTaste: { field: "AESTHETIC", value: "BAD TASTE", protocolId: null },
    lawsuits: { field: "LEGAL", value: "PENDING LAWSUITS", protocolId: null },
    hostile: { field: "MANAGEMENT STYLE", value: "HOSTILE", protocolId: null },
    yesMan: { field: "MANAGEMENT STYLE", value: "YES-MAN", protocolId: null },
    overworked: { field: "WORKLOAD", value: "UNSUSTAINABLE", protocolId: null },
    compliance: { field: "COMPLIANCE", value: "WILL SIGN ANYTHING", protocolId: null },
  };

  const CASES = [
    /* ---------- Human assets ---------- */
    {
      id: "IN-0101",
      kind: "human",
      name: "Bartholomew Vane",
      role: "VP of Synergy",
      traits: ["sociopath", "ivy", { id: "incomeHigh", value: "$1,420,000" }, "technical"],
    },
    {
      id: "IN-0102",
      kind: "human",
      name: "Mona Reyes",
      role: "Community Outreach Coordinator",
      traits: ["wellAdjusted", "feminism", "technical", { id: "incomeLow", value: "$58,000" }],
    },
    {
      id: "IN-0103",
      kind: "human",
      name: "Dennis Park",
      role: "Junior Archivist",
      traits: ["wellAdjusted", "nepotism", "warmBody", "badTaste"],
    },
    {
      id: "IN-0104",
      kind: "human",
      name: "Priscilla Sterling",
      role: "Chief Compliance Officer",
      traits: ["dominant", "boardRef", "lawsuits", "hostile"],
    },
    {
      id: "IN-0105",
      kind: "human",
      name: "Ira Bloom",
      role: "Lecturer, Comparative Literature",
      traits: ["professor", "technical", "wellAdjusted", "union"],
    },
    {
      id: "IN-0106",
      kind: "human",
      name: 'Chadwick "Chad" Mercer',
      role: "Account Executive",
      traits: ["ivy", "available", "sociopath", "yesMan"],
    },
    {
      id: "IN-0107",
      kind: "human",
      name: "Sasha Okafor",
      role: "Data Analyst",
      traits: ["weird", "technical", "wellAdjusted"],
    },
    {
      id: "IN-0108",
      kind: "human",
      name: "Victoria Ashby",
      role: "VP, Human Resources",
      traits: [{ id: "incomeHigh", value: "$1,650,000" }, "dominant", "sociopath", "overworked"],
    },
    {
      id: "IN-0109",
      kind: "human",
      name: "Kevin Lo",
      role: "Warehouse Associate",
      traits: ["wellAdjusted", "union", "warmBody", "noSkills"],
    },
    {
      id: "IN-0110",
      kind: "human",
      name: "Dr. Marcus Thorne",
      role: "Head of R&D",
      traits: ["technical", "ivy", "dominant", "badTaste", "overworked"],
    },
    {
      id: "IN-0111",
      kind: "human",
      name: "Eleanor Fitzgerald",
      role: "Policy Researcher",
      traits: ["feminism", "leftist", "ivy", "wellAdjusted"],
    },
    {
      id: "IN-0112",
      kind: "human",
      name: "Trevor Nakamura",
      role: "Chief of Staff",
      traits: ["boardRef", "available", "compliance", "hostile", "nepotism"],
    },
    {
      id: "IN-0113",
      kind: "human",
      name: "Priya Desai",
      role: "Customer Support Lead",
      traits: ["wellAdjusted", "warmBody", "noFriends", "badTaste"],
    },
    {
      id: "IN-0114",
      kind: "human",
      name: "Rex Calloway",
      role: "Director of Operations",
      traits: [{ id: "incomeHigh", value: "$3,200,000" }, "dominant", "sociopath", "lawsuits"],
    },
    {
      id: "IN-0115",
      kind: "human",
      name: "Dr. Helen Brooks",
      role: "Visiting Professor of Ethics",
      traits: ["professor", "leftist", "technical", "wellAdjusted", { id: "incomeLow", value: "$72,000" }],
    },
    {
      id: "IN-0116",
      kind: "human",
      name: 'Mitchell "Mitch" Dolan',
      role: "Senior Sales Associate",
      traits: ["ivy", "available", "technical", "yesMan", "noFriends"],
    },
    {
      id: "IN-0117",
      kind: "human",
      name: "Denise Carter",
      role: "Office Manager",
      traits: ["wellAdjusted", "warmBody", "compliance", "badTaste"],
    },
    {
      id: "IN-0118",
      kind: "human",
      name: "Owen Park",
      role: "Software Engineer",
      traits: ["technical", "weird", "wellAdjusted"],
    },
    {
      id: "IN-0119",
      kind: "human",
      name: "Lorraine Voss",
      role: "Director of Legal Affairs",
      traits: ["boardRef", "dominant", "lawsuits", "sociopath", "compliance"],
    },
    {
      id: "IN-0120",
      kind: "human",
      name: "Dr. Elias Finch",
      role: "Tenured Professor of Economics",
      traits: ["professor", { id: "incomeHigh", value: "$1,180,000" }, "dominant", "wellAdjusted"],
    },
    {
      id: "IN-0121",
      kind: "human",
      name: "Brett Halpern",
      role: "Senior Analyst",
      traits: [{ id: "incomeHigh", value: "$1,050,000" }, "sociopath", "warmBody", "badTaste"],
    },

    /* ---------- Creative assets ---------- */
    {
      id: "CR-0201",
      kind: "creative",
      name: "REBOOT: THE FRANCHISE",
      role: "Legacy IP reboot / 128 min",
      traits: [
        "reboot",
        "allStar",
        "pliableDirector",
        "qualityBad",
        "neverReadScript",
        "scriptIncomprehensible",
      ],
    },
    {
      id: "CR-0202",
      kind: "creative",
      name: "THE QUIET ORCHARD",
      role: "Original festival drama / 96 min",
      traits: ["original", "artsy", "unprofitable", "niche", "badTaste"],
    },
    {
      id: "CR-0203",
      kind: "creative",
      name: "SEQUEL: NIGHT OF THE ACCOUNTANTS II",
      role: "Studio sequel / 104 min",
      traits: ["sequel", "allStar", "presold", "unpaidInterns", "qualityBad"],
    },
    {
      id: "CR-0204",
      kind: "creative",
      name: "A24-STYLE AUTEUR VEHICLE",
      role: "Prestige drama / 142 min",
      traits: ["visionaryDirector", "artsy", "allStar", "original", "cgi"],
    },
    {
      id: "CR-0205",
      kind: "creative",
      name: "PREQUEL: THE BIRTH OF THE LEDGER",
      role: "Franchise prequel / 117 min",
      traits: ["prequel", "pliableStaff", "cgi", "qualityBad"],
    },
    {
      id: "CR-0206",
      kind: "creative",
      name: "UNTITLED PITCH",
      role: "A moody thing about lawns / 88 min",
      traits: ["badTaste", "microBudget", "scriptIncomprehensible", "neverReadScript"],
    },
    {
      id: "CR-0207",
      kind: "creative",
      name: "REMAKE: THE MALTESE FALCON, BUT LOUD",
      role: "Remake / 109 min",
      traits: ["remake", "allStar", "pliableDirector", "cgi", "qualityDisaster"],
    },
    {
      id: "CR-0208",
      kind: "creative",
      name: "THE VISIONARY",
      role: "Original sci-fi epic / 165 min",
      traits: ["visionaryDirector", "visionaryStaff", "original", "presold", "qualityBad"],
    },
    {
      id: "CR-0209",
      kind: "creative",
      name: "REBOOT: COSMIC ENFORCER",
      role: "Reboot / 99 min",
      traits: ["reboot", "pliableDirector", "microBudget", "unpaidInterns", "qualityBad"],
    },
    {
      id: "CR-0210",
      kind: "creative",
      name: "THE ARTISAN'S LAMENT",
      role: "Original drama / 121 min",
      traits: ["artsy", "unprofitable", "original", "practical", "niche", "microBudget"],
    },
    {
      id: "CR-0211",
      kind: "creative",
      name: "SEQUEL: THE QUOTA",
      role: "Franchise sequel / 112 min",
      traits: ["sequel", "allStar", "presold", "neverReadScript", "lawsuits"],
    },
    {
      id: "CR-0212",
      kind: "creative",
      name: "MID-BUDGET FESTIVAL DARLING",
      role: "Original coming-of-age / 94 min",
      traits: ["niche", "unprofitable", "visionaryDirector", "allStar", "badTaste"],
    },
    {
      id: "CR-0213",
      kind: "creative",
      name: "REMAKE: BEANSTALK PROTOCOL",
      role: "Remake / 101 min",
      traits: ["remake", "pliableStaff", "cgi", "badTaste"],
    },
    {
      id: "CR-0214",
      kind: "creative",
      name: "A FILM ABOUT A GUY",
      role: "Original character study / 83 min",
      traits: ["badTaste", "microBudget", "noOriginality", "scriptIncomprehensible"],
    },
    {
      id: "CR-0215",
      kind: "creative",
      name: "PREQUEL: THE LEDGER BEGINS",
      role: "Franchise prequel / 126 min",
      traits: ["prequel", "allStar", "pliableDirector", "qualityBad"],
    },
    {
      id: "CR-0216",
      kind: "creative",
      name: "THE ORIGINAL VISION",
      role: "Original space opera / 151 min",
      traits: ["original", "artsy", "visionaryStaff", "presold", "qualityBad"],
    },
    {
      id: "CR-0217",
      kind: "creative",
      name: "REBOOT: SHARK ACCOUNTANT",
      role: "Reboot / 97 min",
      traits: ["reboot", "pliableStaff", "unpaidInterns", "qualityDisaster"],
    },
    {
      id: "CR-0218",
      kind: "creative",
      name: "PRACTICAL EFFECTS SPECTACULAR",
      role: "Fantasy epic / 134 min",
      traits: ["practical", "visionaryDirector", "allStar", "unprofitable", "qualityBad"],
    },
    {
      id: "CR-0219",
      kind: "creative",
      name: "SEQUEL: THE RECKONING OF THE LEDGER",
      role: "Franchise sequel / 119 min",
      traits: ["sequel", "presold", "cgi", "neverReadScript"],
    },
    {
      id: "CR-0220",
      kind: "creative",
      name: "NOIR ABOUT A PENSION FUND",
      role: "Original noir / 106 min",
      traits: ["artsy", "niche", "original", "microBudget"],
    },
    {
      id: "CR-0221",
      kind: "creative",
      name: "SEQUEL: THE MONEY",
      role: "Franchise sequel / 91 min",
      traits: ["sequel", "badTaste", "microBudget", "neverReadScript"],
    },
  ];

  /* ---------- DOM ---------- */

  const refs = {
    time: document.querySelector("[data-hud-time]"),
    processed: document.querySelector("[data-hud-processed]"),
    correct: document.querySelector("[data-hud-correct]"),
    errors: document.querySelector("[data-hud-errors]"),
    accuracy: document.querySelector("[data-hud-accuracy]"),
    protocolPanel: document.querySelector("[data-protocol-panel]"),
    protocolToggle: document.querySelector("[data-protocol-toggle]"),
    protocolQual: document.querySelector("[data-protocol-qualifying]"),
    protocolDisq: document.querySelector("[data-protocol-disqualifying]"),
    paper: document.querySelector("[data-paper]"),
    portraitWrap: document.querySelector("[data-portrait-wrap]"),
    paperStamp: document.querySelector("[data-paper-stamp]"),
    fileClass: document.querySelector("[data-file-class]"),
    fileId: document.querySelector("[data-file-id]"),
    fileSlot: document.querySelector("[data-file-slot]"),
    fileName: document.querySelector("[data-file-name]"),
    fileRole: document.querySelector("[data-file-role]"),
    fileMeta: document.querySelector("[data-file-meta]"),
    traits: document.querySelector("[data-traits]"),
    flagCount: document.querySelector("[data-flag-count]"),
    beginBtn: document.querySelector("[data-begin]"),
    approveBtn: document.querySelector("[data-approve]"),
    denyBtn: document.querySelector("[data-deny]"),
    feedback: document.querySelector("[data-feedback]"),
    logEl: document.querySelector("[data-log]"),
    resetBtns: document.querySelectorAll("[data-reset]"),
    winEl: document.querySelector("[data-win]"),
    winTitle: document.querySelector("[data-win-title]"),
    winStats: document.querySelector("[data-win-stats]"),
    winLog: document.querySelector("[data-win-log]"),
    failEl: document.querySelector("[data-fail]"),
    failEyebrow: document.querySelector("[data-fail-eyebrow]"),
    failTitle: document.querySelector("[data-fail-title]"),
    failStats: document.querySelector("[data-fail-stats]"),
    failLog: document.querySelector("[data-fail-log]"),
  };

  if (!refs.paper || !refs.traits || !refs.fileName) return;

  const stampBtns = [refs.approveBtn, refs.denyBtn].filter(Boolean);

  /* ---------- Helpers ---------- */

  const shuffle = (items) => {
    const copy = items.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  };

  const pad = (value, length) => String(value).padStart(length, "0");

  const formatTime = (ms) => {
    const total = Math.max(0, Math.ceil(ms / 1000));
    const minutes = Math.floor(total / 60);
    const seconds = total % 60;
    return pad(minutes, 2) + ":" + pad(seconds, 2);
  };

  const formatTrait = (trait) => trait.field + ": " + trait.value;

  const resolveTrait = (ref) => {
    let id = null;
    let overrideValue = null;
    if (typeof ref === "string") {
      id = ref;
    } else if (ref && typeof ref === "object") {
      id = ref.id;
      if (ref.value != null) overrideValue = String(ref.value);
    }
    if (!id) return null;
    const base = TRAITS[id];
    if (!base) return null;
    return {
      id,
      field: base.field,
      value: overrideValue == null ? base.value : overrideValue,
      protocolId: base.protocolId,
    };
  };

  const evaluationFor = (caseDef) => {
    const qualifying = [];
    const disqualifying = [];
    for (let i = 0; i < caseDef.traits.length; i++) {
      const trait = resolveTrait(caseDef.traits[i]);
      if (!trait || !trait.protocolId) continue;
      const entry = PROTOCOL[trait.protocolId];
      if (!entry) continue;
      if (entry.status === "qualifying") qualifying.push(trait);
      else if (entry.status === "disqualifying") disqualifying.push(trait);
    }
    return {
      expected: qualifying.length > 0 && disqualifying.length === 0 ? "approve" : "deny",
      qualifying,
      disqualifying,
    };
  };

  const describeEvaluation = (evaluation) => {
    if (evaluation.disqualifying.length > 0) {
      return "DISQUALIFYING: " + evaluation.disqualifying.map(formatTrait).join(" / ");
    }
    if (evaluation.qualifying.length === 0) {
      return "NO QUALIFYING TRAIT";
    }
    return "QUALIFYING: " + evaluation.qualifying.map(formatTrait).join(" / ");
  };

  const ratingFor = (correct, errors) => {
    if (state.processed === 0) return "UNPAID INTERN";
    if (errors > MAX_ERRORS) return "LIABILITY";
    if (correct >= 30 && errors === 0) return "EMPLOYEE OF THE QUARTER (TEMPORARY)";
    if (correct >= 24) return "ASSET OF THE MONTH";
    if (correct >= 18) return "MEETS MINIMUM EXPECTATIONS";
    if (correct >= QUOTA_CORRECT) return "RETAINED";
    return "UNDERPERFORMING";
  };

  /* ---------- Protocol panel ---------- */

  const renderProtocol = () => {
    const renderGroup = (status, container) => {
      if (!container) return;
      container.innerHTML = "";
      Object.keys(PROTOCOL).forEach((id) => {
        const entry = PROTOCOL[id];
        if (entry.status !== status) return;
        const isQual = status === "qualifying";
        const item = document.createElement("li");
        item.className = "protocol-item " + (isQual ? "protocol-item--qual" : "protocol-item--disq");
        item.setAttribute("data-protocol-id", id);
        const mark = document.createElement("span");
        mark.className = "protocol-mark";
        mark.setAttribute("aria-hidden", "true");
        mark.textContent = isQual ? "+" : "\u2212";
        const text = document.createElement("span");
        text.className = "protocol-text";
        text.textContent = entry.label;
        item.appendChild(mark);
        item.appendChild(text);
        container.appendChild(item);
      });
    };
    renderGroup("qualifying", refs.protocolQual);
    renderGroup("disqualifying", refs.protocolDisq);
  };

  const initProtocolToggle = () => {
    if (!refs.protocolPanel || !refs.protocolToggle) return;
    const mobile =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(max-width: 980px)").matches;
    if (mobile) {
      refs.protocolPanel.classList.add("is-collapsed");
      refs.protocolToggle.setAttribute("aria-expanded", "false");
      refs.protocolToggle.textContent = "SHOW";
    }
    refs.protocolToggle.addEventListener("click", () => {
      const collapsed = refs.protocolPanel.classList.toggle("is-collapsed");
      refs.protocolToggle.setAttribute("aria-expanded", String(!collapsed));
      refs.protocolToggle.textContent = collapsed ? "SHOW" : "HIDE";
    });
  };

  /* ---------- State ---------- */

  const state = {
    phase: "ready",
    locked: false,
    timeLeft: SHIFT_SECONDS * 1000,
    lastTick: 0,
    timerId: 0,
    advanceTimer: 0,
    processed: 0,
    correct: 0,
    errors: 0,
    approved: 0,
    denied: 0,
    fileNumber: 0,
    queue: [],
    queueIndex: 0,
    current: null,
    flags: new Set(),
  };

  const buildQueue = () => {
    const starter = CASES.find((item) => item.id === STARTER_ID);
    const rest = shuffle(CASES.filter((item) => item.id !== STARTER_ID));
    return starter ? [starter, ...rest] : rest;
  };

  const nextCase = () => {
    if (state.queueIndex >= state.queue.length) {
      state.queue = state.queue.concat(shuffle(CASES));
    }
    const item = state.queue[state.queueIndex];
    state.queueIndex += 1;
    return item;
  };

  /* ---------- Rendering ---------- */

  const renderHud = () => {
    if (refs.time) {
      refs.time.textContent = formatTime(state.timeLeft);
      refs.time.classList.toggle(
        "is-low",
        state.phase === "playing" && state.timeLeft <= 15000
      );
    }
    if (refs.processed) refs.processed.textContent = String(state.processed);
    if (refs.correct) refs.correct.textContent = String(state.correct);
    if (refs.errors) {
      refs.errors.textContent = String(state.errors);
      refs.errors.classList.toggle("is-low", state.errors > MAX_ERRORS);
    }
    if (refs.accuracy) {
      const pct = state.processed ? Math.round((state.correct / state.processed) * 100) : null;
      refs.accuracy.textContent = pct === null ? "--" : pct + "%";
    }
  };

  const setFeedback = (text, tone) => {
    if (!refs.feedback) return;
    refs.feedback.textContent = text;
    refs.feedback.className = "intake-feedback" + (tone ? " is-" + tone : "");
  };

  const setStampsVisible = (visible) => {
    stampBtns.forEach((button) => {
      button.hidden = !visible;
    });
    if (refs.beginBtn) refs.beginBtn.hidden = visible;
  };

  const setLocked = (locked) => {
    state.locked = locked;
    if (refs.paper) refs.paper.classList.toggle("is-locked", locked);
    const disabled = locked || state.phase !== "playing";
    stampBtns.forEach((button) => {
      button.disabled = disabled;
    });
  };

  const hideStampOverlay = () => {
    if (!refs.paperStamp) return;
    refs.paperStamp.className = "paper-stamp";
    refs.paperStamp.textContent = "";
  };

  const showStampOverlay = (decision) => {
    if (!refs.paperStamp) return;
    refs.paperStamp.textContent = decision === "approve" ? "APPROVED" : "DENIED";
    refs.paperStamp.className =
      "paper-stamp is-visible " + (decision === "approve" ? "is-approve" : "is-deny");
  };

  const toggleTraitFlag = (button, traitId) => {
    if (state.phase === "ended" || state.locked) return;
    const flagged = button.classList.toggle("is-flagged");
    button.setAttribute("aria-pressed", String(flagged));
    if (flagged) state.flags.add(traitId);
    else state.flags.delete(traitId);
    if (refs.flagCount) refs.flagCount.textContent = String(state.flags.size);
  };

  const renderPortrait = (caseDef) => {
    if (!refs.portraitWrap || !refs.paper) return false;
    refs.portraitWrap.innerHTML = "";
    const portraitIndex =
      caseDef.kind === "human" ? PORTRAIT_BY_CASE[caseDef.id] : undefined;
    const source =
      typeof portraitIndex === "number" ? PORTRAITS[portraitIndex] : null;
    const show = Boolean(source);
    refs.paper.classList.toggle("has-portrait", show);
    refs.portraitWrap.hidden = !show;
    if (!show) return false;

    const image = document.createElement("img");
    image.className = "portrait-image";
    image.width = 264;
    image.height = 396;
    image.alt = "Holographic portrait of " + caseDef.name;
    image.src = TRANSPARENT_PIXEL;
    image.setAttribute("data-particle-image", "");
    image.setAttribute("data-particle-src", source);
    refs.portraitWrap.appendChild(image);
    return true;
  };

  const renderCurrent = () => {
    const caseDef = state.current;
    if (!caseDef) return;
    const hasPortrait = renderPortrait(caseDef);

    if (refs.fileClass) {
      refs.fileClass.textContent = caseDef.kind === "human" ? "HUMAN ASSET" : "CREATIVE ASSET";
    }
    const slot = "FILE " + pad(state.fileNumber, 3);
    if (refs.fileId) refs.fileId.textContent = caseDef.id;
    if (refs.fileSlot) refs.fileSlot.textContent = slot;
    if (refs.fileName) refs.fileName.textContent = caseDef.name;
    if (refs.fileRole) refs.fileRole.textContent = caseDef.role;
    if (refs.fileMeta) {
      refs.fileMeta.textContent =
        slot + " // " + (caseDef.kind === "human" ? "HUMAN ASSET" : "CREATIVE ASSET");
    }
    if (refs.flagCount) refs.flagCount.textContent = "0";
    state.flags.clear();
    hideStampOverlay();

    if (refs.paper) {
      refs.paper.classList.remove("is-entering", "is-wrong", "is-locked");
      void refs.paper.offsetWidth;
      refs.paper.classList.add("is-entering");
    }

    if (refs.traits) {
      refs.traits.innerHTML = "";
      caseDef.traits.forEach((traitRef) => {
        const trait = resolveTrait(traitRef);
        if (!trait) return;
        const item = document.createElement("li");
        item.className = "trait-item";
        const button = document.createElement("button");
        button.type = "button";
        button.className = "trait";
        button.setAttribute("data-trait-id", trait.id);
        button.setAttribute("aria-pressed", "false");
        const field = document.createElement("span");
        field.className = "trait-field";
        field.textContent = trait.field;
        const value = document.createElement("span");
        value.className = "trait-value";
        value.textContent = trait.value;
        button.appendChild(field);
        button.appendChild(value);
        button.addEventListener("click", () => toggleTraitFlag(button, trait.id));
        item.appendChild(button);
        refs.traits.appendChild(item);
      });
    }

    if (hasPortrait) {
      document.dispatchEvent(new Event("redward:pagechange"));
    }
  };

  const loadNextCase = () => {
    state.fileNumber += 1;
    state.current = nextCase();
    renderCurrent();
  };

  /* ---------- Log ---------- */

  const appendLog = (correct, decision, evaluation, reason) => {
    if (!refs.logEl || !state.current) return;
    const elapsed = SHIFT_SECONDS * 1000 - state.timeLeft;
    const line = document.createElement("li");
    line.className = "log-line " + (correct ? "log-line--ok" : "log-line--err");

    const time = document.createElement("span");
    time.className = "log-time";
    time.textContent = formatTime(elapsed);

    const tag = document.createElement("span");
    tag.className = "log-tag";
    tag.textContent = correct ? "OK" : "ERR";

    const text = document.createElement("span");
    text.className = "log-text";
    const label = "FILE " + pad(state.fileNumber, 3) + " // " + state.current.id + " // ";
    const decisionLabel = decision === "approve" ? "APPROVED" : "DENIED";
    if (correct) {
      text.textContent = label + decisionLabel + " \u2014 " + reason;
    } else {
      const expectedLabel = evaluation.expected === "approve" ? "APPROVED" : "DENIED";
      text.textContent =
        label +
        decisionLabel +
        " \u2014 WRONG \u2014 SHOULD BE " +
        expectedLabel +
        " // " +
        reason;
    }

    line.appendChild(time);
    line.appendChild(tag);
    line.appendChild(text);
    refs.logEl.appendChild(line);
    refs.logEl.scrollTop = refs.logEl.scrollHeight;
  };

  /* ---------- Outcome ---------- */

  const buildOutcomeLog = (pass, pct, rating, reason) => {
    const lines = [];
    lines.push(
      '<span class="win-log-cmd">' +
        (pass
          ? "&gt; intake --shift 09 --protocol 4.2 --status CLEARED"
          : "&gt; intake --shift 09 --protocol 4.2 --status TERMINATED") +
        "</span>"
    );
    const tag = pass
      ? '<span class="win-log-ok">[ok]</span> '
      : '<span class="win-log-err">[err]</span> ';
    const rows = [
      ["files processed", String(state.processed)],
      ["decisions compliant", String(state.correct)],
      ["errors logged", String(state.errors)],
      ["accuracy", pct.toFixed(1) + "%"],
      ["approved assets", String(state.approved)],
      ["denied assets", String(state.denied)],
      ["quota", pass ? "MET" : "NOT MET (" + QUOTA_CORRECT + " required)"],
      ["worker rating", rating],
      ["worker status", pass ? "RETAINED" : "PROBATION"],
      ["receipt", pass ? "POCKETS HOLDINGS" : "ERR:value=MISSING"],
    ];
    if (!pass && reason) rows.push(["termination reason", reason]);
    rows.forEach((row) => {
      const label = row[0];
      const value = row[1];
      const dots = ".".repeat(Math.max(3, 33 - label.length));
      lines.push(tag + label + " " + dots + " " + value);
    });
    return lines.join("\n");
  };

  const endShift = () => {
    if (state.phase === "ended") return;
    if (state.timerId) {
      window.clearInterval(state.timerId);
      state.timerId = 0;
    }
    if (state.advanceTimer) {
      window.clearTimeout(state.advanceTimer);
      state.advanceTimer = 0;
    }
    state.phase = "ended";
    state.timeLeft = 0;
    setLocked(true);
    renderHud();

    const accuracy = state.processed ? state.correct / state.processed : 0;
    const pct = accuracy * 100;
    const pass = state.correct >= QUOTA_CORRECT && state.errors <= MAX_ERRORS;
    const rating = ratingFor(state.correct, state.errors);
    let reason = "";
    if (!pass) {
      if (state.errors > MAX_ERRORS) {
        reason = "ACCURACY VIOLATION (" + state.errors + " ERRORS)";
      } else {
        reason = "QUOTA NOT MET";
      }
    }

    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          status: pass ? "cleared" : "terminated",
          processed: state.processed,
          correct: state.correct,
          errors: state.errors,
          accuracy: Number(pct.toFixed(1)),
          approved: state.approved,
          denied: state.denied,
          timestamp: Date.now(),
        })
      );
    } catch (error) {}
    if (pass) {
      try {
        localStorage.setItem(COMPLETE_KEY, "1");
      } catch (error) {}
    }

    const stats =
      "PROCESSED " +
      state.processed +
      " // CORRECT " +
      state.correct +
      " // ERRORS " +
      state.errors +
      " // ACCURACY " +
      pct.toFixed(1) +
      "% // RATING " +
      rating;

    if (pass) {
      if (refs.winStats) refs.winStats.textContent = stats;
      if (refs.winLog) refs.winLog.innerHTML = buildOutcomeLog(true, pct, rating, "");
    } else {
      if (refs.failEyebrow) refs.failEyebrow.textContent = "SHIFT TERMINATED // " + reason;
      if (refs.failStats) refs.failStats.textContent = stats;
      if (refs.failLog) refs.failLog.innerHTML = buildOutcomeLog(false, pct, rating, reason);
    }
    if (refs.winEl) refs.winEl.hidden = !pass;
    if (refs.failEl) refs.failEl.hidden = pass;

    if (window.ParticleText && typeof window.ParticleText.initPageTitles === "function") {
      window.ParticleText.initPageTitles();
    }
    if (pass && window.InjectFx && typeof window.InjectFx.celebrate === "function") {
      window.InjectFx.celebrate();
    }
    const panel = pass ? refs.winEl : refs.failEl;
    const title = pass ? refs.winTitle : refs.failTitle;
    if (panel) {
      const reduce =
        window.matchMedia &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      panel.scrollIntoView({
        behavior: reduce ? "auto" : "smooth",
        block: "center",
      });
    }
    if (title) title.focus({ preventScroll: true });
  };

  /* ---------- Shift flow ---------- */

  const startTimer = () => {
    state.lastTick = performance.now();
    state.timerId = window.setInterval(() => {
      if (state.phase !== "playing") return;
      const now = performance.now();
      const delta = now - state.lastTick;
      state.lastTick = now;
      state.timeLeft = Math.max(0, state.timeLeft - delta);
      renderHud();
      if (state.timeLeft <= 0) endShift();
    }, 100);
  };

  const beginShift = () => {
    if (state.phase !== "ready") return;
    state.phase = "playing";
    setStampsVisible(true);
    setLocked(false);
    setFeedback("Review the file and stamp a decision.");
    renderHud();
    startTimer();
  };

  const submitDecision = (decision) => {
    if (state.phase !== "playing" || state.locked || !state.current) return;
    const evaluation = evaluationFor(state.current);
    const correct = decision === evaluation.expected;
    const reason = describeEvaluation(evaluation);

    state.processed += 1;
    if (correct) state.correct += 1;
    else state.errors += 1;
    if (decision === "approve") state.approved += 1;
    else state.denied += 1;

    setLocked(true);
    showStampOverlay(decision);
    if (!correct && refs.paper) {
      refs.paper.classList.remove("is-wrong");
      void refs.paper.offsetWidth;
      refs.paper.classList.add("is-wrong");
    }

    if (correct) {
      const label = decision === "approve" ? "APPROVED" : "DENIED";
      setFeedback("STAMP ACCEPTED // " + label + " // " + reason, "ok");
    } else {
      const expectedLabel = evaluation.expected === "approve" ? "APPROVED" : "DENIED";
      setFeedback("STAMP REJECTED // SHOULD BE " + expectedLabel + " // " + reason, "err");
    }

    appendLog(correct, decision, evaluation, reason);
    renderHud();

    state.advanceTimer = window.setTimeout(
      () => {
        state.advanceTimer = 0;
        if (state.phase !== "playing") return;
        if (state.errors > MAX_ERRORS) {
          endShift();
          return;
        }
        if (state.timeLeft <= 0) {
          endShift();
          return;
        }
        loadNextCase();
        setLocked(false);
        setFeedback("Review the file and stamp a decision.");
      },
      correct ? NEXT_DELAY_OK : NEXT_DELAY_ERR
    );
  };

  const resetShift = () => {
    if (state.timerId) {
      window.clearInterval(state.timerId);
      state.timerId = 0;
    }
    if (state.advanceTimer) {
      window.clearTimeout(state.advanceTimer);
      state.advanceTimer = 0;
    }
    state.phase = "ready";
    state.timeLeft = SHIFT_SECONDS * 1000;
    state.processed = 0;
    state.correct = 0;
    state.errors = 0;
    state.approved = 0;
    state.denied = 0;
    state.fileNumber = 0;
    state.queue = buildQueue();
    state.queueIndex = 0;
    state.current = null;
    state.flags.clear();

    if (refs.winEl) refs.winEl.hidden = true;
    if (refs.failEl) refs.failEl.hidden = true;
    if (refs.logEl) refs.logEl.innerHTML = "";
    setStampsVisible(false);
    setLocked(false);
    setFeedback("Read the directive and protocol. Begin when ready.");
    renderHud();
    loadNextCase();
  };

  /* ---------- Events ---------- */

  if (refs.beginBtn) refs.beginBtn.addEventListener("click", beginShift);
  if (refs.approveBtn) {
    refs.approveBtn.addEventListener("click", () => submitDecision("approve"));
  }
  if (refs.denyBtn) {
    refs.denyBtn.addEventListener("click", () => submitDecision("deny"));
  }
  refs.resetBtns.forEach((button) => {
    button.addEventListener("click", resetShift);
  });

  window.addEventListener("keydown", (event) => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
    const target = event.target;
    if (
      target &&
      (target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.tagName === "SELECT" ||
        target.isContentEditable)
    ) {
      return;
    }
    if (state.phase !== "playing" || state.locked) return;
    const key = event.key.toLowerCase();
    if (key === "a") {
      event.preventDefault();
      submitDecision("approve");
    } else if (key === "d") {
      event.preventDefault();
      submitDecision("deny");
    }
  });

  /* ---------- Init ---------- */

  renderProtocol();
  initProtocolToggle();
  resetShift();
})();
