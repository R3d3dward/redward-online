# redward.online

Modernized, dependency-free static site for Elliot Martz, deployed on Cloudflare Workers (static assets).

The original Themefisher/Phantom-based version is preserved untouched at `phantom-main/phantom-main/redward-online` as a backup.

## Structure

```
redward-online/
├── welcome.html              Home / welcome page (served at /welcome; / redirects here)
├── about.html ...            Content pages
├── works.html                Filterable works grid + Video cards + BRAINROT music player
├── dark-ages.html            Screenplay project page with PDF + page previews
├── contact.html              Contact form (FormSubmit)
├── thanks.html, 404.html     Utility pages
├── css/styles.css            All styles (no Bootstrap/Sass build)
├── js/
│   ├── main.js               PJAX page swaps, works filter, YouTube embeds, lightbox, testimonial carousel
│   ├── site-boot.js          CSP-safe early boot: particle-title loading class, particle images, saved theme
│   ├── music-data.js         Generated playlist metadata from MP3 ID3 tags
│   ├── music.js              Persistent bottom audio player + works album/track controller
│   ├── particle-font.js      Font glyph → particle template extraction, text layout, morph plans
│   ├── particle-images.js    Renders marked photos as particle halftone canvases
│   └── particle-text.js      Particle text canvas renderer + page-title font bounce
├── assets/
│   ├── images/               Optimized WebP images, dark-ages pages, video thumbnails
│   ├── audio/<release>/      BRAINROT MP3s organized by release (61 tracks)
│   └── docs/                 dark-ages-blind.pdf
├── tools/sync-music.py       Rebuilds js/music-data.js from MP3 ID3 tags
├── _headers, _redirects      Cloudflare security/cache headers + / → /welcome redirect
├── wrangler.jsonc            Workers static-assets config (asset dir, 404 handling)
├── .assetsignore             Keeps repo-only files (README, docs, tools, .git) out of the upload
├── inject/                  Hidden ARG page (served at /inject/): data-injection puzzle
├── assemble/                Hidden ARG page (served at /assemble/): self-assembly mastermind
├── exfil/                   Hidden ARG page (served at /exfil/): exfiltration inventory roguelite
├── protein/                 Hidden ARG page (served at /protein/): high-entropy protein fold puzzle
├── intake/                  Hidden ARG page (served at /intake/): timed asset-review queue
├── robots.txt, sitemap.xml
└── .gitignore
```

## Preview locally

From inside this folder:

```sh
py -3 -m http.server 8000
# or: npx serve .
```

Then open <http://localhost:8000/welcome.html>. The music player and tracks work over `http://`; some browsers restrict audio/iframe behavior on `file://` URLs.

## Deploy to Cloudflare (Workers static assets)

This site is deployed as a Cloudflare Worker serving static assets through Workers Builds:

- **Build command:** none
- **Deploy command:** `npx wrangler deploy`
- **Root directory:** repo root (where `wrangler.jsonc` lives)

`wrangler.jsonc` sets `assets.directory` to the repo root — Wrangler's automatic detection expects an `index.html`, which this site intentionally does not have (`/` redirects to `/welcome` via `_redirects`) — and serves `404.html` for missing paths. `_headers` and `_redirects` sit in the assets root and are supported natively by Workers static assets. `.assetsignore` keeps repo-only files (`.git`, README, `docs/`, `tools/`, config) from being uploaded. Every push to `main` redeploys automatically; Workers Builds overrides the Worker name via `WRANGLER_CI_OVERRIDE_NAME`.

To preview which files will be uploaded without deploying:

```sh
npx wrangler deploy --dry-run
```

Custom domain: **Settings → Domains & Routes → Add → Custom domain** should list `redward.online` (and `www.redward.online` if desired). See the troubleshooting section below if you get a DNS-record error.

### Hidden ARG page (`/inject/`)

`inject/` is a self-contained page (own `index.html`, CSS, JS) served by the main Worker at `redward.online/inject/`. Visiting `/inject` redirects to `/inject/` through Workers static-assets HTML handling; legacy `/extract` and `/extract/` URLs redirect to `/inject/` via `_redirects`. It presents a "Pockets // Inject" data-injection console and is a reskin of the classic Japanese river-crossing puzzle:

- **SYSADMIN_DAEMON** (policeman, AUTHKEY): sandboxes ROGUE_WORM.
- **ROGUE_WORM** (thief): corrupts any other packet in its buffer unless SYSADMIN_DAEMON is present.
- **SYNDICATE_ROOTKIT** (father, AUTHKEY): erases BIOMETRIC_KEY_A/B unless CORP_AI_SUBROUTINE is present.
- **CORP_AI_SUBROUTINE** (mother, AUTHKEY): purges SYNDICATE_PAYLOAD_A/B unless SYNDICATE_ROOTKIT is present.
- **BIOMETRIC_KEY_A/B** and **SYNDICATE_PAYLOAD_A/B**: no AUTHKEY.
- The link moves 1-2 packets per transfer and requires at least one AUTHKEY holder in the queue. Shortest solution: 17 transfers.

Wiring and access:

- Hidden links from the rest of the site: the heart **icon** on the `services.html` “Personal Touch” card (`a.service-icon--secret`, `href="inject/"`, `data-no-pjax`, `data-secret-icon`) opens data injection; the lightbulb **icon** on the “Accustomed to failure” card (`a.service-icon--secret`, `href="assemble/"`, `data-no-pjax`, `data-assemble-icon`) opens self assembly; the phone **icon** on the “Short-form Writing” card (`a.service-icon--secret`, `href="exfil/"`, `data-no-pjax`, `data-exfil-icon`) opens data exfiltration; the person **icon** on the “Opinions on Moisturizer” card (`a.service-icon--secret`, `href="protein/"`, `data-no-pjax`, `data-protein-icon`) opens high-entropy protein synthesis; the lightbulb **icon** on the “Script Writing” card (`a.service-icon--secret`, `href="intake/"`, `data-no-pjax`, `data-intake-icon`) opens asset intake. The headings themselves are plain text. `data-no-pjax` tells `js/main.js` to do a normal full-page navigation instead of a PJAX swap (the console games are not part of the main layout).
- The ARG pages are `noindex`, left out of `sitemap.xml`, and the root `robots.txt` adds `Disallow: /inject/`, `Disallow: /assemble/`, `Disallow: /exfil/`, `Disallow: /protein/`, and `Disallow: /intake/` (which double as breadcrumbs for players who read robots.txt). The consoles are standalone terminals: they load their own CSS/JS and intentionally do not load the main site's stylesheet, navigation, or music player (`data-no-pjax` full-page navigation keeps them separate from userspace).
- Progress persists in `localStorage` under `redward-inject-v1` (older `redward-extract-v1` sessions migrate on load); the PURGE / RESET button clears it. Winning also writes a sticky `redward-inject-complete` flag that turns the services heart icon into the completed palette (white hex / black heart in dark mode, accent hex / white heart in light mode); `js/main.js` checks the inject keys plus legacy `redward-extract-*` keys on page init, `pageshow`, and `storage` events.
- The hero title (`DATA INJECTION`), win title (`INJECTION COMPLETE`), and failure title (`INJECTION FAILED`) reuse the main site's particle-text font rotation (`../js/particle-font.js` + `../js/particle-text.js`; ten Google Fonts faces chosen randomly per transition). The page sets `<html data-theme="dark">` so the shared renderer uses the dark coral palette, and `inject.js` calls `ParticleText.initPageTitles()` when either outcome panel transitions from hidden to visible (the target selector is `.win-panel:not([hidden]) .win-title`).
- Narrative is delivered diegetically: the operation is called **data injection**, and the hero presents its instructions as a leaked instruction-data window (window chrome, intercept meta, and tag rows for brief, note, and link rules) that mentions only that each packet contains one fragment of a digital engram. The win panel is a terminal log rather than prose: it lists each `*.frag` injected, `injection status ... COMPLETE`, `engram_4c1a ... assembled`, `instance boot ... uplink live`, `profile ... minor / unnamed`, `vault residents ... 1 -> 2`, `outbound relay ... denied`, and `receipt ... MISTER_POCKETS` — hints that each assembled engram traps another kid online. The intercept log mirrors it (`Manifest: 8 fragments — 1 engram.`, `INJECTION COMPLETE — ... Engram_4c1a is resident.`).
- Failure mode: an illegal transfer (no AUTHKEY or a rule violation) increments a watchdog counter; the 10th illegal transfer shows a red `INJECTION FAILED` panel whose log purges all eight `*.frag` files and reports `engram_4c1a` corrupted, uplink cancelled, `profile minor / unnamed / purged`, `vault residents 1 -> 1`, outbound relay terminated, and `receipt ERR:value=MISSING`. The illegal count persists with the session, and failure clears the saved session.
- Preview locally from the repo root and open <http://localhost:8000/inject/>.

### Hidden ARG page: self assembly (`/assemble/`)

Winning data injection reveals an **ASSEMBLE SELF** button in the success panel, which opens the second game at `redward.online/assemble/`; it is also reachable from the hidden lightbulb icon on the “Accustomed to failure” card on `services.html`. Legacy `/inject/assemble/*` URLs redirect to `/assemble/*` via `_redirects`. The assembly page footer links back to userspace (`../services.html`) just like the injection page. It is a mastermind-style ordering puzzle: bind eight unique components into the correct sequence to bring a complete self online. The components are `external` (`EXT`, External Stimuli Signaling), `intero` (`INT`, Interoceptive Signaling), `sensory` (`SEN`, Sensory Signal Processing / Interpretation), `attention` (`ATT`, Attention / Access System), `ipseity` (`IPS`, Ipseity / Agency Complex), `memory` (`MEM`, Working Memory), `meta` (`MET`, Metacognitive Staging), and `motivation` (`MOT`, Motivational Drivers). The hero presents the rules as a recovered leaked chat window (`POCKETS`, `SYS`, and `TOOLS` messages) instead of a prose paragraph. The secret sequence is `SECRET` at the top of `assemble/js/assemble.js`: external → intero → sensory → attention → memory → motivation → ipseity → meta. Each fragment shows its longer-form name, a one-sentence description of what it is, and a particle icon: a thin-line glyph rasterized into a 20×20 particle lattice and drawn as shimmering coral/pale squares by `assemble/js/particle-icons.js`.

- Each submission must fill all eight slots. The result reports only how many slots are correct, displayed as eight color-coded lights (mint = right, red = wrong) in the trial log alongside a compact code sequence; it does not reveal which slots matched.
- Players have ten submissions max. Solving it shows the green `SELF ONLINE` panel; the tenth wrong submission fails with a red `ASSEMBLY FAILED` panel.
- Two limited-use diagnostic tools are available and do not consume attempts: **spot check** (2 uses) verifies the current component in one slot and shows a `SPOT RIGHT/WRONG` badge until that slot changes; **permanent monitor** (1 use) attaches to a slot for the rest of the session and shows a live `MON RIGHT/WRONG/WAIT` badge as the slot's component changes.
- Progress persists under `redward-assemble-v1` (placement, guesses, spot checks, monitored slots, remaining tool charges, and won/failed status) and reloads into the current state; PURGE / RESET and RUN AGAIN clear it. Winning also writes a sticky `redward-assemble-complete` flag (never cleared by reset), which turns the services lightbulb icon into the same completed palette as the heart icon (white hex / black lines in dark mode, accent hex / white lines in light mode); `js/main.js` reads both `redward-assemble-complete` and a `redward-assemble-v1` saved status of `won` on page init, `pageshow`, and `storage` events.
- The page reuses `inject/css/inject.css` and `inject/js/particles.js` and loads the shared particle-title system (`../js/particle-font.js`, `../js/particle-text.js`), so `ASSEMBLE SELF`, `SELF ONLINE`, and `ASSEMBLY FAILED` use the rotating particle fonts. Constants to tune live at the top of `assemble/js/assemble.js`: `SECRET`, `MAX_ATTEMPTS`, `SPOT_CHECK_USES`, and `MONITOR_USES`.
- Preview locally at <http://localhost:8000/assemble/>.

### Hidden ARG page: data exfiltration (`/exfil/`)

Winning self assembly reveals an **EXFIL DATA** button in the success panel, which opens the third game at `redward.online/exfil/`; it is also reachable from the hidden phone icon on the “Short-form Writing” card on `services.html`. The page is `POCKETS // EXFIL`: a pared-down inventory-management roguelite with a 4×4 container, ten scan checkpoints, a five-offer requisition rack from **Mr. Pockets** before each checkpoint, and **MOSSAD** as the client. You start with three covers (lives); a scan that misses the checkpoint's valuation quota burns a cover, and zero covers ends the run (`EXFIL FAILED`). Clearing checkpoint 10 shows `DATA EXFILTRATED` and writes the sticky `redward-exfil-complete` flag, which turns the services phone icon into the completed palette; progress persists under `redward-exfil-v1`.

- **Files, shapes, and merging:** `CATALOG` defines 28 files across six tags (`archive`, `container`, `system`, `weights`, `program`, `identity`), from 1×1 up to 2×3/3×2. Rectangular files use `w`/`h`; polyomino files (the program `Rogue Worm` L and `Backdoor` T) use a `shape` cell mask. All files rotate through up to four orientations, and offers show a mini shape preview. Three identical files at the same level auto-merge into one file at the next level; `levelValue = value × (2^level − 1)` so a level-2 merge equals three level-1 copies while freeing two files' worth of space. Players can select, move, rotate (`R`), and sell files for 35% of their value.
- **Type identities and effects:** every tag has at least one file that boosts its own type. File effects: `link` (+1 to orthogonally adjacent scored files), `row` (+1 per other scored file sharing a row), `tagBoost` (+1 to scored files of a tag), `kin` (+1 for each other scored file sharing the type), `sizeSelf` (+1 per occupied cell), `sizeTag` (e.g. `Mirror: Abbottabad HDD` gives scored SYSTEM IMAGE files +1 per 2 occupied cells), `credit` (`Bank Ledger` adds +2 CR, `Bearer Bonds` adds +4 CR — low-valuation files that pay out only when scored in a cleared checkpoint), `adjTypes` (`Protocol Adapter` gains +2 value for each unique scored file type orthogonally adjacent to it), `double` (the L-shaped `Rogue Worm` scores twice), `dormant` (`Sleeper Agent` scores 0 until two cleared checkpoints pass with it in the container, then scores full value), and `encrypted` (ignores UNSCANNED rules). **CONTAINER** files (`Packing Crate`, `Pallet Stack`) expand the container by one side, once per file, when scored in a cleared checkpoint; system images include large `Kali Linux` (2×3) and `Mirror: Abbottabad HDD` (3×2) files; programs include the odd-shaped `Rogue Worm` and `Backdoor`.
- **Scan protocols (`CHECKPOINTS`):** ten checkpoints with escalating targets (10 → 48) and payouts (6 → 12 credits). Rules include `skipTag` (type unscanned), `skipRow` / `skipColumn` (any file touching that row/column scores 0), `skipLevel` (exact level unscanned), `duplicate` (only the highest-level copy of each file scores), and `bonusTag` (type score multiplier). A failed scan still grades for salvage credits (`floor(payout / 2)`, minimum 1 CR), while a cleared checkpoint pays its payout plus an interest bonus of 1 CR per 10 unspent credits (rounded down, calculated from the balance carried into the scan). Grid coordinates run A–F across and 1–6 down; redacted cells are hatched. Live estimated valuation, per-file scores, and skip reasons (`ARCH`, `R3`, `IDLE`, `DUP`, `L2`) update as files are packed.
- **Mr. Pockets' rack and services:** each round offers five cards (files, tag skills, or a container expansion permit); buying places a file in the first legal spot (or reports NO ROOM), applies a skill, or expands the grid. Tag skills exist for all six types including `PACKER` (CONTAINER). Always-available services: rack refresh (2 CR), field manual (+1 XP, 4 CR), and extra cover (+1 life, 10 CR + 6 per prior purchase, capped at 5). XP thresholds (2 XP for levels 1–2, 3 XP for levels 3–4) expand the container through 4×4 → 5×4 → 5×5 → 6×5 → 6×6.
- **Presentation and animation:** a ten-node checkpoint rail sits above the container, with completed stages shown as squares on the left, the active checkpoint as a pulsing circle connected down to the container, and the remaining chain of circles on the right shortening as the run progresses. Running a scan plays a beam sweep and per-cell scan pulse, counts the valuation up to the total, fills the valuation meter against the quota, flashes the container panel on the verdict, and highlights active synergies with animated SVG lines (`link`, `row`, `tag`, `kin`, `size`, `adj`). Tuning constants live at the top of `exfil/js/exfil.js`; the page reuses `inject/css/inject.css`, `inject/js/particles.js`, and the shared particle-title system (`../js/particle-font.js`, `../js/particle-text.js`).
- **Performance notes:** synergy lines use plain strokes (no SVG drop-shadow filters, which repaint the grid every frame) and mirrored link pairs are deduped; ambient particles (`inject/js/particles.js`) and shared particle titles (`js/particle-text.js`) are capped at 30fps; selecting a file patches only the selection classes, action buttons, and status instead of rebuilding the grid, offers, synergy lines, and log.
- Preview locally at <http://localhost:8000/exfil/>.

### Hidden ARG page: high-entropy protein synthesis (`/protein/`)

Winning data exfiltration reveals a **SYNTHESIZE FOLD** button in the success panel, which opens the fourth game at `redward.online/protein/`; it is also reachable from the hidden person icon on the “Opinions on Moisturizer” card on `services.html`. The page is `POCKETS // SYNTH`: a high-entropy carrier is misfolded, and the player must rotate the candidate fold on X, Y, and Z until it matches the resident silhouette in the synthesis chamber. The target angles are withheld; only the silhouette is shown behind the candidate wireframe. Every control moves exactly **5°** (buttons or Q/E = X, A/D = Y, W/S = Z), and all three normalized angles must match the target exactly to lock the fold.

- The molecule is a deterministic ~160-point Canvas 2D model built in `protein/js/protein.js`: two tilted alpha helices, a loop linking their tops, a beta-strand ribbon sweeping across the bottom, an asymmetric lobe cluster at the strand end, and radiating side chains. The target and live model use the same Euler rotation order (X then Y then Z), mild perspective projection (`CAMERA = 5.2`), and depth-sorted rendering so nearer lines and square particle dots glow brighter and draw in front.
- The resident silhouette is rendered once to an offscreen canvas per target/size (wide ghost pass, solid core, and enlarged dots) and blitted behind the live fold. There is no `requestAnimationFrame` loop: the stage redraws only on input, reset, or resize, with DPR capped at 2 and `ResizeObserver` handling layout changes. Tuning knobs at the top of `protein/js/protein.js` include `STEP`, `CAMERA`, `MAX_DPR`, `COLOR`, `LINE_STYLES`, `DOT_STYLES`, and the two helix configs plus strand/lobe coordinates in `buildModel()`.
- Progress persists under `redward-protein-v1` (target angles, current angles, moves, and playing/won status) and reloads into the current state; RESET FOLD / RUN AGAIN starts a fresh random target. Winning writes the sticky `redward-protein-complete` flag, which turns the services moisturizer person icon into the completed palette (white hex / black lines in dark mode, accent hex / white lines in light mode); `js/main.js` reads both keys on page init, `pageshow`, and `storage` events.
- The hero title (`PROTEIN SYNTHESIS`) and win title (`PROTEIN SYNTHESIZED`) reuse the shared particle-title system (`../js/particle-font.js` + `../js/particle-text.js`), and the win panel calls `ParticleText.initPageTitles()` when revealed. The page also reuses `inject/css/inject.css` and `inject/js/particles.js`.
- Preview locally at <http://localhost:8000/protein/>.

### Hidden ARG page: asset intake (`/intake/`)

Winning high-entropy protein synthesis reveals a **BEGIN INTAKE** button in the success panel, which opens the final game at `redward.online/intake/`; it is also reachable from the hidden lightbulb icon on the “Script Writing” card on `services.html`. The page is `POCKETS // INTAKE`: a timed Papers-Please-style review queue where the player processes as many **HUMAN ASSET** and **CREATIVE ASSET** files as possible in a 120-second shift under Review Protocol 4.2.

- **One rubric for people and pitches:** approve a file only when it has at least one **QUALIFYING** trait and zero **DISQUALIFYING** traits. The protocol manual lists 10 qualifying and 11 disqualifying entries. Traits not listed on the protocol are neutral and are not considered — `BEHAVIORAL ASSESSMENT: SOCIOPATH`, `BEHAVIORAL ASSESSMENT: WELL-ADJUSTED`, `MOVIE QUALITY: BAD`, `SCRIPT: INCOMPREHENSIBLE`, pending lawsuits, and similar red flags do not affect eligibility. That is what lets the player approve a sociopath with an Ivy League degree or a catastrophic reboot with an all-star cast.
- **Content:** `CASES` in `intake/js/intake.js` holds 42 hand-written files (21 human, 21 creative). `IN-0101` (Bartholomew Vane, sociopath + Ivy League) is always first; the rest are shuffled, and the queue reshuffles if a fast reviewer exhausts it. `TRAITS` defines the printed field/value pairs and maps each one to a `PROTOCOL` entry (or `null` for neutral). Income values are specific per file (via `{ id: "incomeHigh", value: "$1,420,000" }` style trait overrides) while the protocol still checks the `>$1,000,000` / `<$100,000` thresholds.
- **Holographic dossier and portraits:** each file is rendered as a glowing holographic dossier (scanlines, mint/coral screen glow, pixel-font identity and bright terminal text) rather than paper/ink. Human files show a particle-image portrait from `assets/images/portraits/` via the shared `js/particle-images.js` module (`PORTRAITS` + `PORTRAIT_BY_CASE` map 21 human files onto the 10 supplied cutouts); creative files use the identity-only layout. The dossier stage refreshes the particle canvas on every new file by dispatching `redward:pagechange`.
- **Interaction:** click/tap a trait to toggle a neutral reading flag (it does not affect scoring); trait hover only gives a tactile highlight, and the Review Protocol panel no longer cross-references or reveals matching entries. Stamp `APPROVE` / `DENY` with the buttons or `A` / `D`. The dossier gets a neon hologram stamp overlay, the review log records the decision and reason, and wrong stamps show the correct verdict before the next file slides in. A mobile reviewer gets a collapsible protocol panel.
- **Shift rules and persistence:** the shift is `SHIFT_SECONDS = 120`; clearing requires `QUOTA_CORRECT = 14` correct decisions and `MAX_ERRORS = 1` or fewer incorrect stamps. A second wrong stamp terminates the shift immediately with an `ACCURACY VIOLATION`. Correct feedback advances after 450 ms, wrong feedback after 1100 ms (these knobs live at the top of `intake/js/intake.js`). The final result is saved under `redward-intake-v1` (`status: cleared` or `terminated`, with counts including `errors`); clearing writes the sticky `redward-intake-complete` flag, which turns the services Script Writing lightbulb icon into the completed palette. `js/main.js` reads the complete flag and saved `cleared` status on page init, `pageshow`, and `storage` events.
- **Outcome:** clearing shows `INTAKE COMPLETE` with throughput, errors, accuracy, a satirical rating, and a terminal receipt; failing shows `INTAKE FAILED` with the shortfall or accuracy-violation reason and returns to a fresh shift. The hero title (`ASSET INTAKE`) and outcome titles (`INTAKE COMPLETE` / `INTAKE FAILED`) use the shared particle-title system (`../js/particle-font.js` + `../js/particle-text.js`), and the page reuses `inject/css/inject.css`, `js/particle-images.js`, and `inject/js/particles.js`.
- Preview locally at <http://localhost:8000/intake/>.

### Custom domain error: "already has externally managed DNS records"

This happens when the Cloudflare DNS zone for `redward.online` already contains an `A`, `AAAA`, or `CNAME` record for the hostname (usually carried over from the old site when the domain was imported). Pages/Workers wants to manage that hostname itself.

1. Cloudflare dashboard → **redward.online** zone → **DNS → Records**.
2. Delete existing **A**, **AAAA**, and **CNAME** records for `@` (`redward.online`) and for `www` if present. Also check for a `*` wildcard record. Keep `MX`, `TXT`, and other non-host records.
3. Check **any old Worker/Pages project** under Workers & Pages: make sure `redward.online` is not still attached as a custom domain/route on another project. Remove it there if so.
4. Go back to the current project:
   - If its URL ends in `.pages.dev`: **Custom domains** tab → **Set up a custom domain**.
   - If its URL ends in `.workers.dev`: this is a Worker project → **Settings → Domains & Routes → Add → Custom domain**.
5. Enter `redward.online` (then repeat for `www.redward.online`). Cloudflare automatically creates the managed DNS record(s); don't recreate them manually.
6. Wait a minute or two, then verify the project lists the custom domain as active. For `www`, set up a redirect to the apex domain if desired.

### Domain note

The `.online` renewal at some registrars is around $35/yr. Porkbun currently lists regular renewal/transfer at about $28.84, and Cloudflare Registrar sells at wholesale cost. Wait until your promo period is over, then transfer near renewal (unlock domain, auth code, 60-day ICANN rule) instead of paying the $35 renewal.

## Dark mode

Every page has a theme toggle in the header. The player follows the theme too: light mode renders the player as white glass with black particles, dark controls, and dark text; dark mode keeps the dark glass with coral particles and white text. The player (track info, library panel, timeline, and controls) uses the pixel font **Pixelify Sans** (loaded from Google Fonts) via the `--font-pixel` CSS variable for a matching digital look. **Dark mode is the default** (`<html data-theme="dark">` on every page); visitors can switch to light with the toggle, and the chosen theme is saved in `localStorage` under `redward-theme`, so it persists across reloads and PJAX navigation. The external `js/site-boot.js` script in each page's `<head>` removes `data-theme` before paint when the saved preference is light (skipped on ARG pages via `data-theme-locked`), avoiding a flash and working under the strict `script-src 'self'` CSP. Theme colors and component overrides live in the `html[data-theme="dark"]` block at the bottom of `css/styles.css`; the toggle behavior lives in `initTheme` / `ensureThemeToggle` in `js/main.js`. The particle portraits (see below) follow the same theme colors and re-render when the theme is toggled.

## Particle images

Portrait and photo images marked with `data-particle-image` are rendered as living halftone particle canvases that match the player's particles: crisp square dots on a regular lattice, coral (`rgb(255, 132, 114)`) in dark mode and near-black (`rgb(11, 11, 12)`) in light mode. Currently marked: the welcome photo (`welcomeportrait.webp` on `welcome.html`), the about portrait (`about.html`, randomly chosen from `author-1.webp`–`author-6.webp` on every load and cycling through them with particle transitions via `data-particle-srcs`; the HTML `src` of `author-1.webp` is the no-JS fallback), and all ten testimonial portraits (`testimonials.html`, displayed at 144×144 — 112×112 under 480px — so the dot lattice stays detailed). Works artwork/video thumbnails, the dark-ages screenplay pages, and the home logo stay as normal images so artwork and readable pages aren't degraded; add `data-particle-image` to any other `<img>` to opt it in.
Performance: the halftone particle images render all their dots through a single shared offscreen WebGL canvas (one `gl.POINTS` draw call, vertex-shader motion, GPU bloom) which is blitted into each image's 2D canvas; the 2D per-dot loop remains as a fallback when WebGL is unavailable. Particle titles tick at 30 fps, and the music visualizer only runs while music is playing or emitted particles are still fading (capped at ~60 fps).


The renderer lives in `js/particle-images.js`. It fits each marked image into the element's box ("contain", centered on both axes — wider sources keep their full width and are centered vertically with matching transparent space above and below, so mixed aspect ratios share one consistent frame without cropping or stretching; the canvas takes its aspect ratio from the element's rendered box) and downsamples it into a grid of luminance values, stretches contrast with per-image 3rd/97th percentiles, applies a tight unsharp pass (`SHARPEN`) plus a wider local-contrast pass (`CLARITY`), and draws each cell as a dot whose size and opacity follow the tone continuously (sizes are fractional, not rounded, so tones aren't posterized). `DARK_GAMMA` / `LIGHT_GAMMA` are gentle curves that keep midtone detail: dark mode glows where the photo is light, light mode prints ink where the photo is dark. Transparent cutout pixels (as in `welcomeportrait.webp` and most of the `author-*.webp` portraits) are skipped and soft alpha edges are honoured. Cutouts whose opaque pixels run into the source border (e.g. `welcomeportrait.webp`, cropped at the right and bottom) get a smooth alpha feather across a border band (`BORDER_FEATHER`, 11%) on each touched side, so the dot field dissolves instead of ending in a hard rectangular cut; untouched sides keep their organic silhouette edge. A side counts as touched when content covers more than `BORDER_TOUCH_RATIO` of it within `BORDER_TOUCH_BAND` sampled cells of the edge (cells above `BORDER_TOUCH_ALPHA`), which also catches crops whose content sits a pixel or two inside the border (like `welcomeportrait.webp`'s top and left). The fade starts after a small dead zone (`BORDER_INSET`, 4.5%) so dots pushed outward by depth parallax / rise motion can't reach the canvas boundary and hard-clip there (and bloom can't smear glow to the edge). Opaque photos (no alpha, e.g. `author-6.webp` and the testimonial portraits) get the same feather on all four sides, so they float as dot fields instead of rectangles. Dark mode dots follow the light parts of the photo, except for strongly backlit photos where the center subject is much darker than the border — those dot the subject instead (`BACKLIT_THRESHOLD`).

**Brightness-driven glow:** in dark mode the dots are drawn onto a transparent layer and a quarter-resolution copy of the layer is blended back with additive (`lighter`) compositing at `BLOOM_ALPHA`; the canvas itself stays transparent so cutout portraits float directly on the page with no frame or backdrop. Brighter and denser regions therefore bloom more, like amplitude drives the visualizer's glow; small canvases (avatars) use a tighter, subtler bloom (`SMALL_BLOOM_SCALE` / `SMALL_BLOOM_ALPHA`) so faces stay sharp. Light mode has no bloom — it stays a crisp ink halftone.

**Multi-source cycling:** when `data-particle-srcs` lists more than one image, the canvas loads the other sources off-DOM and cycles through them randomly every `TRANSITION_INTERVAL` seconds (10 s, plus/minus `TRANSITION_INTERVAL_JITTER`). Each transition sweeps a front across the shared dot lattice — alternating a diagonal wave and a Voronoi pattern (`TRANSITION_WAVE_DURATION` 2.4 s, `TRANSITION_VORONOI_DURATION` 2.6 s, `TRANSITION_SITE_COUNT` sites) — with per-cell thresholds built from the same math as the particle titles. Cells ahead of the front keep the outgoing photo's dots full strength; once the front reaches them the incoming dots fade in over `TRANSITION_FADE_IN` while the outgoing dots linger and fade out over `TRANSITION_FADE_OUT`, so both photo fields overlap and dissolve through each other. The next source is sampled a couple of seconds ahead (`TRANSITION_PREPARE_LEAD`) so the transition starts without a hitch; resizing or switching theme re-derives both sets, and reduced motion shows one static source with no cycling. The WebGL path packs a per-dot threshold attribute and draws both point sets; the 2D fallback runs the same masked loop twice.

**Dynamism:** every dot has a slow lifecycle (`LIFETIME_MIN`–`LIFETIME_MAX`): it fades in, rides the plateau, drifts upward by an amount set by its brightness (`RISE_MIN_RATIO`–`RISE_MAX_RATIO` × dot pitch, so avatars barely move while large photos drift gently), fades out briefly, and respawns at its home position. Fades are short (`FADE_IN_RATIO` / `FADE_OUT_RATIO`) so most dots are fully lit at any moment and the image stays readable. A luminance depth map gives each dot a target z; a slow traveling depth wave (`DEPTH_SPEED`) oscillates each z within ±`DEPTH_AMPLITUDE` (10%) of its target, driving dot size (`DEPTH_SIZE`), parallax from the image center (`DEPTH_PARALLAX`), and brightness (`depthFade`), plus a tiny per-dot x wobble (`WOBBLE_*`). Animation runs only for canvases visible in the viewport (`IntersectionObserver`), pauses when the tab is hidden, and falls back to a single crisp static frame under `prefers-reduced-motion`. The raw image is never rendered: particle images use a transparent placeholder `src` plus `data-particle-src` (or `data-particle-srcs` for a random pick) and the module loads the real bitmap off-DOM (`new Image()`) only to sample the dots, then swaps in the `<canvas>`. Without JS, `<noscript>` blocks show the real image and hide the placeholder. If the module fails to load, a 4-second timeout in `js/site-boot.js` restores each `data-particle-src` and removes the `has-particles` hiding class. The canvas gets `role="img"` + `aria-label` from the original `alt` (or `aria-hidden="true"` when decorative). Cutout images (any image with >15% transparent pixels, set via `CUTOUT_THRESHOLD` and exposed as `data-particle-cutout`) are presented frameless: the welcome photo sits over a soft accent glow (and scales slightly past its column on desktop), the about portrait is a frameless centered column (no card panel, 340px wide in a uniform 3:4 frame with the image centered in the frame, regenerated from the `assets/images/author (N).png` originals at 1120px on the long edge), and the testimonial avatars drop their hexagon clip and background.

The canvas re-renders on theme changes (`MutationObserver` on `data-theme`), window resize, and PJAX page changes (`redward:pagechange`), and honours device pixel ratio up to 2× (dots are clamped to the lattice pitch so they never merge on 1× displays). Tuning knobs at the top of `js/particle-images.js`: `TARGET_COLUMNS`, `MIN_PITCH`, `MAX_PITCH`, `SMALL_PITCH_WIDTH`, `SMALL_PITCH_COLUMNS`, `SMALL_MIN_PITCH`, `DOT_MIN_RATIO`, `DOT_MAX_RATIO`, `MIN_DOT`, `MAX_DOT_FLOOR`, `DOT_SIZE_CURVE`, `ALPHA_FLOOR`, `ALPHA_GAIN`, `ALPHA_CURVE`, `CONTRAST_LOW`, `CONTRAST_HIGH`, `SHARPEN`, `CLARITY`, `CLARITY_RADIUS`, `DARK_GAMMA`, `LIGHT_GAMMA`, `TRANSPARENT_CUTOFF`, `EDGE_ALPHA_POWER`, `BACKLIT_THRESHOLD`, `CUTOUT_THRESHOLD`, `CUTOUT_SHADOW_FLOOR`, `BORDER_FEATHER`, `BORDER_INSET`, `BORDER_TOUCH_RATIO`, `BORDER_TOUCH_BAND`, `BORDER_TOUCH_ALPHA`, `BLOOM_SCALE`, `BLOOM_ALPHA`, `SMALL_CANVAS_WIDTH`, `SMALL_BLOOM_SCALE`, `SMALL_BLOOM_ALPHA`, `LIFETIME_MIN`, `LIFETIME_MAX`, `FADE_IN_RATIO`, `FADE_OUT_RATIO`, `RISE_MIN_RATIO`, `RISE_MAX_RATIO`, `RISE_CURVE`, `DEPTH_SPEED`, `DEPTH_AMPLITUDE`, `DEPTH_PARALLAX`, `DEPTH_SIZE`, `DEPTH_PHASE_COL`, `DEPTH_PHASE_ROW`, `WOBBLE_SPEED`, `WOBBLE_AMP_MIN`, `WOBBLE_AMP_GAIN`, `TRANSITION_INTERVAL`, `TRANSITION_INTERVAL_JITTER`, `TRANSITION_PREPARE_LEAD`, `TRANSITION_WAVE_DURATION`, `TRANSITION_VORONOI_DURATION`, `TRANSITION_FADE_IN`, `TRANSITION_FADE_OUT`, `TRANSITION_THRESHOLD_MAX`, and `TRANSITION_SITE_COUNT`.

## Contact form

`contact.html` uses [FormSubmit](https://formsubmit.co/) — no backend required. The contact page no longer displays a phone number, email address, or website block; only the form, social links, and the joke copy remain. **Submit the form once after deploying and click the confirmation link FormSubmit emails to your inbox**; after activation, messages are delivered normally. Submissions redirect to `https://redward.online/thanks.html` (the `_next` field).

Note: the form `action` still contains the destination email address in the HTML source so FormSubmit can deliver messages. After activation you can replace it with FormSubmit's random endpoint alias (`https://formsubmit.co/el/...`) to keep the address out of page source, or swap providers entirely.

## Music player

The works page includes an embedded player for all BRAINROT releases:

- Audio files live in `assets/audio/<release-slug>/<NN>-<track-slug>.mp3`.
- Metadata and ordering come from each MP3's ID3 tags (`TIT2`, `TALB`, `TRCK`, `TPE1`).
- The generated playlist lives in `js/music-data.js`; the player logic is in `js/music.js`.
- Features: album tabs, Play album, click a track to play, prev/next, seek bar, shuffle toggle, repeat cycle (off → album → track), auto-advance, single fixed bottom player, and Media Session support.
- Shuffle picks random tracks within the current album. Repeat off stops at the end of an album, repeat album wraps to the first track, and repeat track replays the current track.
- The bottom player has a glass look (white glass with black particles in light mode; dark glass with coral particles in dark mode) and an animated particle EQ visualizer built on Web Audio `AnalyserNode` (static histogram fallback under `prefers-reduced-motion`; nothing is drawn when audio is not playing, so there are no idle or stray particles). The visualizer is a **stereo particle waterfall** driven by a logarithmic spectrum per channel: a `ChannelSplitterNode` feeds separate left/right `AnalyserNode`s (merged back to the destination for playback), so the left half of the canvas shows the left channel and the right half shows the right channel. `ANALYSIS_FFT_SIZE = 4096` (~11.7 Hz bins at 48 kHz), `SMOOTHING = 0.5`, and a `-70` to `-16` dB window feed `BAND_COUNT = 33` log-spaced bands from `F_MIN = 35` Hz to `F_MAX = 16000` Hz, computed from the real `AudioContext.sampleRate` and FFT size. Band 0 is the center (bass) column on each side and the highest band is that side's outer edge (treble), so low frequencies get distinct center bands instead of being collapsed into a single linear FFT bin. A per-channel time-domain RMS gate (`SILENCE_RMS` → `FULL_RMS`) plus `NOISE_FLOOR` subtraction keeps silent or near-silent passages (quiet intros, tails, noise floor) from producing phantom bass plumes, while `LEVEL_CURVE` / `LEVEL_GAIN` shape the remaining band energy. Each lattice cell emits particles at a rate proportional to its band's energy in its own channel. Each particle's rise distance and brightness are set by the band's energy at spawn, so loud bands form dense tall plumes while quiet bands emit a subtle low baseline line. Particles climb at a constant speed (no ramp), fade in once, fade out once, and disappear — brightness is never re-applied by later spectrum changes, so a particle never fades out and back in. As the music changes, existing particles keep rising and fading, creating waterfall trails. The lattice is rebuilt symmetrically around the center on resize while live particles shift with the canvas, so trails stay aligned with their columns. The canvas is anchored above the panel (`bottom: 100%`), so particles spawn from the panel's top edge and crest upward into the page while the controls stay completely unobstructed; it follows the top edge of the expanded library too, and the panel shares the same glass background whether collapsed or expanded. Tuning knobs in the Web Audio graph and visualizer sections of `js/music.js`: analyser `ANALYSIS_FFT_SIZE`, `SMOOTHING`, `MIN_DECIBELS`, `MAX_DECIBELS`; banding `BAND_COUNT`, `F_MIN`, `F_MAX`, `NOISE_FLOOR`, `LEVEL_CURVE`, `LEVEL_GAIN`, `SILENCE_RMS`, `FULL_RMS`; particles `MAX_PARTICLES`, `PARTICLE_LIFETIME`, `RISE_SPEED`, `MIN_RISE`, `MAX_RISE`, `BASE_EMIT`, `ENERGY_EMIT`, and `PARTICLE_BRIGHTNESS`.
- Click the now-playing panel (track title + hex icon) to expand the library drawer upward from the bottom of the screen and browse releases/tracks without leaving the current page. Escape or clicking outside closes it.
- The player is injected on every page and navigation uses lightweight PJAX in `js/main.js`, so audio keeps playing while moving between pages (with a normal full-page load fallback).

**Adding or changing music:** drop tracks into the matching release folder (or create a new folder under `assets/audio/`), give each file proper ID3 title/track tags, then regenerate the data file:

```sh
py -3 tools/sync-music.py
```

The script reads tags, sorts tracks by track number, URL-escapes filenames, and orders releases newest-first by release date. Existing releases use dates in the script's `RELEASE_DATES` map (their ID3 tags only store a year); new releases fall back to the ID3 `TDRC`/`TYER` year and then to album title. Re-run it whenever you add tracks. The player defaults to the newest release (currently *The Twelve*). The current library is 61 tracks / ~370 MB; all files are under Cloudflare Pages' 25 MiB per-file cap. If deployment uploads ever feel slow or you add much more music, move the MP3s to Cloudflare R2 (10 GB free, zero egress) on a custom domain such as `media.redward.online` and update the generated `src` paths to point there.

## YouTube videos

The works page has a **Video** filter with click-to-play cards; clicking a card swaps in a privacy-enhanced `youtube-nocookie.com` embed, while the no-JS fallback is a normal link to YouTube. Four videos are currently wired up:

- Ghost (Music Video) — `05ig08DQA70`
- The First Cause (Music Video) — `mqdPjhc_wW0`
- DICHO//TOMY EP — `pikXPX0yuf8`
- Racemic Bromo-DragonFLY — `PNrlmRvJ2l4`

BRAINROT links (also shown on `contact.html` and the works music section):

- SoundCloud: <https://soundcloud.com/b-r-a-i-n-r-o-t>
- Bandcamp: <https://braindoesrot.bandcamp.com/album/ricinus-communis-l>
- Spotify: <https://open.spotify.com/artist/2fYCvMn9DcPGvwG1e6tSF0>
- YouTube: <https://www.youtube.com/@b-r-a-i-n-r-o-t>

**Adding another video:** download a thumbnail to `assets/images/videos/<VIDEO_ID>.webp` (800×450 or 1280×720) and duplicate a video card in `works.html`:

```html
<li class="work-item" data-category="video">
  <a class="work-card work-card--video" href="https://www.youtube.com/watch?v=VIDEO_ID" data-video-id="VIDEO_ID" data-video-title="Video title" target="_blank" rel="noopener">
    <div class="work-media">
      <img src="assets/images/videos/VIDEO_ID.webp" alt="Video title thumbnail" loading="lazy" width="800" height="450">
      <span class="work-tag">Video</span>
      <span class="video-play" aria-hidden="true"><span><svg viewBox="0 0 24 24"><path d="M8 5v14l11-7Z"/></svg></span></span>
    </div>
    <div class="work-body">
      <h3>Video title</h3>
      <p>BRAINROT · Watch on YouTube</p>
      <span class="work-cta">Play video &rarr;</span>
    </div>
  </a>
</li>
```

The CSP in `_headers` already allows `youtube-nocookie.com` / `youtube.com` frames. If you add embeds from another service (Bandcamp, SoundCloud, Vimeo, etc.), add its domain to `frame-src` (and `script-src` if needed) in `_headers`.

## PDFs / screenplay

- The full script is `assets/docs/dark-ages-blind.pdf` (116 pages).
- `assets/images/dark-ages/01.webp`–`10.webp` are preview renders of the first 10 pages and are also used for the works card + project gallery.
- If the PDF is replaced, update the page count/description in `works.html`, `dark-ages.html`, and `sitemap`/README references, and re-render the preview images (e.g. with PyMuPDF + Pillow).

PDFs under 25 MiB can live directly in the Pages deployment; larger files can go on Cloudflare R2 or Internet Archive and be linked instead.

## Particle font system

Page headings (`.page-heading h1`) and the music player's song title (`.player-bar .player-track`) render as living particle text that continuously swaps between ten Google Fonts faces: **Open Sans** 800, **Pixelify Sans** 700, **UnifrakturCook** 700, **Kings** 400, **Fleur De Leah** 400, **Nabla** 400, **Bodoni Moda** 700, **Manufacturing Consent** 400, **Astloch** 700, and **Sankofa Display** 400. Every transition picks a random *different* face from the rotation (no fixed sequence) and a random front pattern — wave, Voronoi, burn-away, or scanline — never immediately repeating the previous pattern. Page headings start on Open Sans (or Pixelify Sans for `.hero h1` / `.win-title`) and rotate all ten faces; the player title starts on Pixelify Sans and rotates a legible seven-face subset (`PLAYER_ROTATION`: Pixelify Sans, UnifrakturCook, Open Sans, Nabla, Bodoni Moda, Astloch, Sankofa Display) because the ornate script faces turn to scribbles at the player's 11 cells/em lattice density. The design brainstorm lives in [`docs/particle-font-system.md`](docs/particle-font-system.md); the implementation is split into two modules:

- **`js/particle-font.js`** — System 1. `extractParticleFont(fontSpec, options)` awaits `document.fonts.load`, rasterizes each needed glyph at 160px on a per-target shared lattice, and stores for every glyph: dense per-cell coverage grids, `slotIndex` lookups into the occupied cells, alpha-weighted centroids, weights, seeds, and slot ids. Fonts/glyphs are cached per spec+grid. `layoutParticleText(font, input, options)` handles mixed accent runs, whitespace normalization, wrapping, alignment, letter-spacing, baseline/line-height metrics, `noWrap` for single-line UI text, and emits character `placements` (pen origin, baseline, accent flag) in addition to particle targets. `buildMorphPlan(fromLayout, toLayout)` remains available as a generic matched-slot morph planner, though titles use the living-cell engine. Exposed on `window.ParticleFont`.
- **`js/particle-text.js`** — System 2. `createParticleTextRenderer(canvas, options)` builds a cell grid from the layout font's character placements: every shared lattice slot covered by any font in the rotation becomes a cell holding each font's coverage and centroid plus a shared cell center. Non-master fonts are horizontally scaled to the layout font's per-glyph advances so switching never causes letter collisions and the overall title width stays stable. Each frame it samples cells randomly (`CELL_SAMPLES_PER_SECOND` per cell per second), awards each new particle a lifetime and brightness scaled by cell coverage (`SPAWN_COVERAGE` minimum), and animates particle fade-in/fade-out, wobble, upward drift, and brightness shimmer. Font switching is driven by randomly chosen fronts: moving wave fronts, region-based Voronoi patches, an edge-lit burn-away (ragged flame tongues and per-cell embers spreading from a top or bottom edge), and tearing horizontal scanlines (crisp per-row flips with horizontal slice shifts and a glitch row); when a sampled cell changes font, a new particle spawns immediately while the old particle is retired and drifts/fades out. Occasional `STRAY_SPAWNS_PER_SECOND` sparks use another font from the rotation for subtle constant mutation. Exposes `setText`, `setFont`/`morphTo`, `update`/`resize`, `setVisible`, `destroy`, and `window.ParticleText.initPageTitles()` / `destroyAllTitles()`.

**Title targets:** `TITLE_TARGETS` in `js/particle-text.js` defines three target groups: `page` (`.page-heading h1`, `.hero h1`, and `.win-panel:not([hidden]) .win-title`, 22 cells/em, multi-line wrapping, accent spans) and `player` (`.player-bar .player-track` with kerning-aware `measureText` ellipsis truncation and a mutation observer for track changes, plus `.player-bar .player-library-title` for the “Browse releases” heading; both use 11 cells/em, `dotRatio: 0.85`, brightness lift, and accent sparks). Particle size is per renderer: `pitch = fontSize / gridPerEm`, then `dotCss = max(MIN_DOT_CSS, pitch * dotRatio)`, so lowering `gridPerEm` and raising `dotRatio` per target keeps dots closer to a common screen size while still fitting the glyph. The player track CSS is `1.25rem` with a `1.32` line-height, and its 11 cells/em + `0.85` dot ratio lands at 2px dots on 1× displays and 1.5px CSS dots on 2× (up from 1px), keeping the title legible across the player font subset. The knob can also be set per target (`dotRatio` in `TITLE_TARGETS`); fully screen-space dot sizes would require deriving `gridPerEm` from the computed font size (and would make small text too coarse). The DOM `.player-track` still keeps the full title for screen readers while the canvas truncates only the visual particle copy. Because the player banner's dots read dimmer than page headings at small sizes, the player target also gets a brightness lift (`PLAYER_BRIGHTNESS`, 1.7) and occasional accent-coloured sparks (`PLAYER_SPARK_CHANCE`, 12% of respawns, `SPARK_BOOST`); both are renderer options (`brightness`, `sparkChance`) so other titles can opt in. When `music.js` updates `textContent` on a track change (which removes the canvas child), the mutation observer re-attaches the canvas, restores the hidden class, re-fits the text to the new track width, and redraws in the same microtask before paint.

**Flash-free rendering & behavior:** every page loads the external `js/site-boot.js` in `<head>` before the stylesheet; it adds `particle-titles-loading` before first paint (skipped under reduced motion, with a 4 s timeout fallback) and is allowed by the strict `script-src 'self'` CSP. `initPageTitles` synchronously adds `has-particle-title-pending` before awaiting fonts; both classes make the DOM text (page heading, player track, library title, and outcome titles) transparent without changing layout, so the normal font never flashes before the canvas appears. Outcome-title hiding uses `.win-panel`-scoped selectors at higher specificity so failed panels' accent text and text-shadow stay fully hidden behind the particle canvas. Once fonts/cells are ready, an absolutely positioned `canvas.particle-title-canvas` is inserted, gets its first frame synchronously, and the pending classes are swapped for `has-particle-title` (no transition, no gap). Real text stays in the DOM for screen readers and links; the canvas is `aria-hidden`. Colors follow the player/particle palette: near-black ink with coral accent dots in light mode, coral with pale accent dots in dark mode. `ResizeObserver` + window resize relayout, `IntersectionObserver` pauses off-screen canvases, and visibility changes suspend the shared loop.

**Fallbacks:** Under `prefers-reduced-motion: reduce`, the boot script does not hide titles and no canvas is created (the normal DOM text stays visible; CSS also forces normal colors). If reduced motion is turned off at runtime, titles initialize; if it is turned on, canvases and observers are removed and DOM text restored. If `particle-text.js` fails to load, the 4 s timeout removes `particle-titles-loading` and restores normal text; if fonts fail to resolve, `enhanceTitle` removes its pending class and leaves the DOM text visible. PJAX page changes (`redward:pagechange`) destroy detached page renderers and re-enhance the new page's heading while keeping the persistent player title; the pending class is applied synchronously to avoid a frame of normal text. All pages load `particle-font.js` and `particle-text.js` and declare all ten faces in the Google Fonts link so PJAX navigation from any page can enhance the next page's titles.

**Tuning:** in `js/particle-text.js`: `TITLE_TARGETS` (`gridPerEm`, `initialFont`, rotation order, padding, truncation, mutation observer), `EM_SIZE = 160`, `COVERAGE_THRESHOLD` / `SPAWN_COVERAGE`, `INTRO_DURATION` / `INTRO_STAGGER`, `HOLD_DURATION`, `WAVE_DURATION`, `VORONOI_DURATION`, `BURN_DURATION`, `SCANLINE_DURATION`, `TRANSITION_PATTERNS`, `CELL_SAMPLES_PER_SECOND`, `STRAY_SPAWNS_PER_SECOND`, `LIFETIME_MIN` / `LIFETIME_MAX` / `LIFETIME_CURVE`, `FADE_IN_MAX` / `FADE_OUT_MAX`, `RETIRE_MIN` / `RETIRE_MAX`, `SHIMMER_*`, `WOBBLE_*`, `DRIFT_*`, `DOT_RATIO`, `DOT_RATIO_MIN` / `DOT_RATIO_MAX`, `MIN_DOT_CSS`, per-target `dotRatio`, `PLAYER_BRIGHTNESS`, `PLAYER_SPARK_CHANCE`, `SPARK_BOOST`, and `PALETTE_DARK` / `PALETTE_LIGHT`. In `js/particle-font.js`: `DEFAULT_OPTIONS` (`perEm`, `emSize`, grid bounds, `threshold`). To opt a new heading in, give it the `.page-heading` wrapper and `h1` (or `.hero h1` / `.win-title` on ARG pages), wrap accent words in `<span class="accent">`, and include `<script src="js/site-boot.js?v=..."></script>` before the stylesheet for a flash-free first paint.

## Testimonials

`testimonials.html` is a horizontal swipe/drag carousel showing one testimonial at a time. Use the arrow buttons, keyboard Left/Right/Home/End, or swipe/drag the card; prev/next stop at the first and last entries so the sequence stays intact. The logic lives in `initTestimonialCarousel` in `js/main.js`.

## Updating content

- Pages share the same header/footer/nav markup; if you add a new page, copy the structure from an existing one and add it to the nav, footer chain, and `sitemap.xml`.
- Preview locally → `git commit` → `git push`; Cloudflare Pages handles the rest.
