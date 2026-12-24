# Pousar website

Static pages for https://pousar.northedge.app, served by nginx. No build step: edit the HTML in `public/` and the stylesheet `public/styles.css`. The home page (`/` and `/fr`) also loads `public/days.css` and `public/home.css`.

nginx sends a Content-Security-Policy that allows only our own stylesheets and images: no script of ours, no `<style>`, no `style=""`, no web font. The one exception is the visit counter, when it is switched on (see below). All movement on the home page is CSS (scroll-driven animations, checkboxes and radio buttons with `:has()`). Where a browser does not know scroll-driven animations the page shows the finished timeline, and with reduced motion nothing slides or grows.

## The sample application

The home page follows one invented application, day by day, from 8 December 2025 to 27 July 2026. Each day is one line, as long as that day's daylight in Toronto. `tools/days.mjs` calculates this and writes `public/days.css` and `public/img/days-*.svg`; run `node site/tools/days.mjs` after changing a date in it. The same dates and figures are typed in `index.html`, `fr/index.html` and `home.css` (the "Two figures" bars): change them there too.

The line below the last day, "Pousar is Portuguese for “to land”…", explains the app's name (`.landing` in `home.css`). It stands where the wait ends on purpose.

The cards on the page are HTML copies of the app's Home screen and use its exact wording. When a string on that screen changes in `src/i18n/messages/`, change it here as well. All figures, IRCC's included, are examples and the page says so; do not remove those lines.

## Images

- `public/img/{home,timeline,estimate,community}-{en,fr}.webp` (1206 px wide) and `-2x.webp` (804 px): the app's own screens with the same sample application. They were taken from the app's source running in a browser with invented data, not from a phone, so the status bar is missing. Real captures at 402 × 820 points can replace them; keep the size, or change `width` and `height` in the HTML.
- `public/img/og-en.png` and `og-fr.png`: the link previews, drawn in `tools/og.html` (the file says how).
- The app icon in the previews, `favicon.png` and `apple-touch-icon.png` are written by `assets/source/build.sh`.

`tools/` is not copied into the site's image.

When the app is in the stores, replace the "Coming soon" text with the store links, in both languages: in the hero, in the last question and at the top of the footer. Then change what search engines and AI assistants read, too: the description and the JSON-LD block in the `<head>` of both home pages (add `installUrl`), and `public/llms.txt`.

## Search engines and AI assistants

- Each home page has a JSON-LD block in its `<head>` that names the app, its publisher and the questions of the page. The questions and answers must be the same as the visible ones: change both.
- `public/llms.txt` describes the app in plain text for AI assistants. Keep it true: what the app does, what it does not do, and whether it can be downloaded.
- `public/sitemap.xml` lists every page in both languages. Add new pages.
- `public/robots.txt` lets everybody read everything and names the search and retrieval crawlers of the main assistants.
- Business questions go to https://northedge.app/contact/?about=pousar, linked in every footer. Support for the app stays with `CONTACT_EMAIL`.

## Counting visits

`CF_BEACON_TOKEN` is the site token of Cloudflare Web Analytics, which sets no cookies. It is empty by default, and then the pages load nothing from Cloudflare. When it is set (a runtime environment variable in Coolify), nginx adds Cloudflare's tag to every page and allows its two hosts in the Content-Security-Policy. Only the token, not the whole snippet: the container refuses to start otherwise (`nginx/06-check-beacon-token.sh`). Section 12 of the privacy policy describes it.

Every page exists in English and in French (Canadian French, in `public/fr/`):

| English | French | File |
| --- | --- | --- |
| `/` | `/fr` | `index.html`, `fr/index.html` |
| `/privacy` | `/fr/privacy` | `privacy.html`, `fr/privacy.html` |
| `/delete-account` | `/fr/delete-account` | `delete-account.html`, `fr/delete-account.html` |
| `/support` | `/fr/support` | `support.html`, `fr/support.html` |
| any missing page (404) | any missing page under `/fr/` (404) | `404.html`, `fr/404.html` |

`/privacy.html`, `/privacy/`, `/fr/privacy.html` and `/fr/privacy/` redirect (301) to the clean URL; `/fr/` redirects to `/fr`. `/healthz` answers `ok` for the health check, on any host.

The site was at https://prcanada.northedge.app until December 2026. nginx redirects (301) every request for that host to the same path and query on the new address, except `/healthz`. Keep the old domain on the application: app builds made before the change open it.

Keep both languages in sync: any change to a page must be made to its counterpart in the other language, in the same commit. This matters most for the privacy policy, a legal text: the French `fr/privacy.html` must say exactly what the English says, paragraph for paragraph, with the same effective date. Each page has a language switch in the header (English ⇄ Français) and `hreflang` alternate links in `<head>`; a new page needs both, in both languages. In French text, put a non-breaking space (`&nbsp;`) before `: ; ? !` and inside « ».

The contact address appears in the HTML as `{{CONTACT_EMAIL}}` and is filled in by nginx from the `CONTACT_EMAIL` variable (default in `Dockerfile`), so opening the files directly shows the placeholder. `CONTACT_EMAIL` must be a plain address (letters, digits, `. _ % + -`, one `@`): the container refuses to start otherwise (`nginx/05-check-contact-email.sh`), because the value is pasted into the nginx config and the pages.

- Run locally: `docker build -t prtimeline-site site && docker run --rm -p 8080:8080 prtimeline-site`, then open http://localhost:8080.
- Deploy on Coolify: Application, Build Pack **Dockerfile**, Base Directory `/site`, Ports Exposes `8080`, domains `https://pousar.northedge.app,https://prcanada.northedge.app` (the second one only redirects), health check path `/healthz` on port 8080. Watch Paths: `site/**`.
- When you change the privacy policy, update the effective date at the top of `public/privacy.html` and `public/fr/privacy.html`.
