# PR Timeline website

Static pages for https://prcanada.northedge.app, served by nginx. No build step: edit the HTML in `public/` and the stylesheet `public/styles.css`. The home page (`/` and `/fr`) also loads `public/home.css`.

Images are in `public/img/`, one per language (`-en`, `-fr`). The screenshots are the real app showing a sample application: the IRCC figures are the ones published on 7 December 2026, the community figures are made up. Keep the captions that say so, and update their date if you replace the screenshots. `og-en.png` and `og-fr.png` are the link previews. The app icon in them, `favicon.png` and `apple-touch-icon.png` are written by `assets/source/build.sh`. When the app is in the stores, replace the "Coming soon" text (hero and last question, in both languages) with the store links.

Every page exists in English and in French (Canadian French, in `public/fr/`):

| English | French | File |
| --- | --- | --- |
| `/` | `/fr` | `index.html`, `fr/index.html` |
| `/privacy` | `/fr/privacy` | `privacy.html`, `fr/privacy.html` |
| `/delete-account` | `/fr/delete-account` | `delete-account.html`, `fr/delete-account.html` |
| `/support` | `/fr/support` | `support.html`, `fr/support.html` |
| any missing page (404) | any missing page under `/fr/` (404) | `404.html`, `fr/404.html` |

`/privacy.html`, `/privacy/`, `/fr/privacy.html` and `/fr/privacy/` redirect (301) to the clean URL; `/fr/` redirects to `/fr`. `/healthz` answers `ok` for the health check.

Keep both languages in sync: any change to a page must be made to its counterpart in the other language, in the same commit. This matters most for the privacy policy, a legal text: the French `fr/privacy.html` must say exactly what the English says, paragraph for paragraph, with the same effective date. Each page has a language switch in the header (English ⇄ Français) and `hreflang` alternate links in `<head>`; a new page needs both, in both languages. In French text, put a non-breaking space (`&nbsp;`) before `: ; ? !` and inside « ».

The contact address appears in the HTML as `{{CONTACT_EMAIL}}` and is filled in by nginx from the `CONTACT_EMAIL` variable (default in `Dockerfile`), so opening the files directly shows the placeholder. `CONTACT_EMAIL` must be a plain address (letters, digits, `. _ % + -`, one `@`): the container refuses to start otherwise (`nginx/05-check-contact-email.sh`), because the value is pasted into the nginx config and the pages.

- Run locally: `docker build -t prtimeline-site site && docker run --rm -p 8080:8080 prtimeline-site`, then open http://localhost:8080.
- Deploy on Coolify: Application, Build Pack **Dockerfile**, Base Directory `/site`, Ports Exposes `8080`, domain `https://prcanada.northedge.app`, health check path `/healthz` on port 8080. Watch Paths: `site/**`.
- When you change the privacy policy, update the effective date at the top of `public/privacy.html` and `public/fr/privacy.html`.
