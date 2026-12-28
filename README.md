# redward.online

Modernized, dependency-free static rebuild of Elliot Martz's portfolio site, ready for Cloudflare Pages.

The original Themefisher/Phantom-based version is preserved untouched at `phantom-main/phantom-main/redward-online` as a backup.

## Structure

```
redward-online/
├── index.html              Home (hexagon menu)
├── welcome.html ...        Content pages
├── works.html              Filterable works grid (PDF / illustrations / music)
├── dark-ages.html          Screenplay project page with PDF + page previews
├── contact.html            Contact form (FormSubmit)
├── thanks.html, 404.html   Utility pages
├── css/styles.css          All styles (no Bootstrap/Sass build)
├── js/main.js              Works filter, lightbox, single-audio playback
├── assets/
│   ├── images/             Optimized WebP images + logo/favicon + JPEG OG banner
│   ├── audio/              MP3s (kebab-case filenames)
│   └── docs/               PDFs
├── _headers                Cloudflare Pages security + cache headers
├── robots.txt, sitemap.xml
└── .gitignore
```

## Preview locally

From inside this folder:

```sh
py -3 -m http.server 8000
# or: npx serve .
```

Then open <http://localhost:8000>.

## Deploy to Cloudflare Pages

### Git integration (recommended)

1. Create a Git repository containing this folder. If this folder is the repository root, use `/` as the output directory; if you put the repo at `F:\Projects\Web`, set the **root directory** to `redward-online` and the **output directory** to `/`.
2. In the Cloudflare dashboard: **Workers & Pages → Create → Pages → Connect to Git**, pick the repo.
3. Framework preset: **None**. Build command: leave blank. Output directory: `/` (or `.`, depending on the repo layout above).
4. Deploy. Every push to the production branch redeploys automatically; pull requests get preview URLs.
5. Under the project's **Custom domains**, add `redward.online` (and optionally `www.redward.online`). If the domain is not already on Cloudflare DNS, add the site to Cloudflare and update the nameservers at your registrar. TLS is automatic.

You can also upload directly without Git:

```sh
npx wrangler pages deploy .
```

### Domain note

The `.online` renewal at some registrars is around $35/yr. Porkbun currently lists regular renewal/transfer at about $28.84 (first year promo ~$1.96), and Cloudflare Registrar sells at wholesale cost. Wait until your promo period is over, then transfer near renewal (unlock domain, get auth code, 60-day ICANN rule) instead of paying the $35 renewal. Keep your cheap prepaid years.

## Contact form

`contact.html` uses [FormSubmit](https://formsubmit.co/) pointed at `elliotet@msn.com` — no backend required. **Submit the form once after deploying and click the confirmation link FormSubmit emails to that address**; after activation, messages are delivered normally. Subsequent submissions redirect to `https://redward.online/thanks.html` (the `_next` field). To swap providers, change the form `action` and hidden fields (e.g. Formspree/Netlify Forms).

Note: your phone number is public in `contact.html` and on the PDF cover page. Remove or replace it if you'd rather not have it scraped.

## Adding works / media

Edit `works.html` and drop files in the matching folder:

- **Music:** copy MP3s into `assets/audio/` (lowercase, hyphens, no spaces), then duplicate an audio card. `preload="none"` keeps the page light; only one track plays at a time.
- **PDFs:** put files in `assets/docs/`. A PDF under 25 MiB can live in the Pages deployment directly (Pages limit is 25 MiB per file / 20,000 files). Link it with `target="_blank" rel="noopener"` and a separate `download` link. For larger PDFs or audio, use Cloudflare R2 (10 GB free, free egress) on a custom domain such as `media.redward.online`, or Internet Archive.
- **YouTube:** a ready-to-uncomment card is at the bottom of the works grid in `works.html`. Add the `Video` filter button, paste the video ID into `https://www.youtube-nocookie.com/embed/VIDEO_ID`, and keep the `work-media--video` wrapper (16:9, lazy loading). The `_headers` CSP already allows `youtube-nocookie.com`/`youtube.com` frames.
- **Images:** use WebP/JPEG; the grid is responsive. Add `loading="lazy"` for below-the-fold images.

Example YouTube card:

```html
<li class="work-item" data-category="video">
  <article class="work-card">
    <div class="work-media work-media--video">
      <iframe src="https://www.youtube-nocookie.com/embed/VIDEO_ID" title="Video title" loading="lazy" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>
    </div>
    <div class="work-body">
      <h3>Video title</h3>
      <p>Short description</p>
    </div>
  </article>
</li>
```

And add this filter button next to the others:

```html
<button class="filter-btn" type="button" data-filter="video" aria-pressed="false">Video</button>
```

## Updating content

- Pages share the same header/footer/nav markup; if you add a new page, copy the structure from an existing one and add it to the nav, footer chain, and `sitemap.xml`.
- Update `assets/docs/dark-ages-1-10.pdf` or page images to refresh the screenplay project.
- If you add embeds from a new external service (Bandcamp, SoundCloud, Vimeo, etc.), update the `Content-Security-Policy` in `_headers` (`frame-src`, `script-src`) to allow that domain.
- Preview locally → `git commit` → `git push`; Cloudflare Pages handles the rest.
