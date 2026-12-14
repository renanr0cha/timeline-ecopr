# PR Timeline website

Static pages for https://prcanada.northedge.app (`/`, `/privacy`, `/delete-account`, `/support`), served by nginx. No build step: edit the HTML in `public/` and the one stylesheet `public/styles.css`.

The contact address appears in the HTML as `{{CONTACT_EMAIL}}` and is filled in by nginx from the `CONTACT_EMAIL` variable (default in `Dockerfile`), so opening the files directly shows the placeholder. `CONTACT_EMAIL` must be a plain address (letters, digits, `. _ % + -`, one `@`): the container refuses to start otherwise (`nginx/05-check-contact-email.sh`), because the value is pasted into the nginx config and the pages.

- Run locally: `docker build -t prtimeline-site site && docker run --rm -p 8080:8080 prtimeline-site`, then open http://localhost:8080.
- Deploy on Coolify: Application, Build Pack **Dockerfile**, Base Directory `/site`, Ports Exposes `8080`, domain `https://prcanada.northedge.app`, health check path `/healthz` on port 8080. Watch Paths: `site/**`.
- When you change the privacy policy, update the effective date at the top of `public/privacy.html`.
