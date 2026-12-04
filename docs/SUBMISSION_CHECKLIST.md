# GitHub and Render submission checklist

## Repository

- [ ] `npm install` done and **`package-lock.json` committed**.
- [ ] `npm test` green; output saved with `npm test > docs/test-results.txt`, committed, and a screenshot added to README section 12.
- [ ] Not committed: `.env`, `data/`, `*.sqlite`, `node_modules/`, `public/vendor/`, `public/css/app.css` (all in `.gitignore`). Check with `git status` before every commit.
- [ ] No real keys anywhere: `git grep -nE "xnd_(development|production)_[A-Za-z0-9]{10,}" -- . ":!*.md"` returns nothing.
- [ ] README opens with the case title, stack, quick start and links to docs.
- [ ] Commits per stage (suggested messages are in each stage's notes and the CHANGELOG).
- [ ] Tag the submission: `git tag v1.0.0 && git push --tags`.

## Render (Option A, free demo)

- [ ] Blueprint deployed from `render.yaml`; build `npm ci --include=dev`, start `npm start`, health check `/healthz`.
- [ ] Environment set in the dashboard: `APP_BASE_URL`, `DEMO_OWNER_PASSWORD`, `DEMO_STAFF_PASSWORD`, `DEMO_MEMBER_PASSWORD`; payments either `XENDIT_SECRET_KEY` + `XENDIT_WEBHOOK_TOKEN` (test mode) or `PAYMENT_PROVIDER=mock` + `ALLOW_PAYMENT_SIMULATOR=true`.
- [ ] `/healthz` returns `{"status":"ok"}`.
- [ ] Xendit test webhook URL = `https://<service>.onrender.com/api/webhooks/xendit` (if using Xendit).
- [ ] Data-loss notice understood: free instances rebuild demo data on every boot.

## What to hand in

- [ ] GitHub repository link (and Render URL).
- [ ] `docs/STAGE0_SPEC.md` (requirements traceability), `docs/ARCHITECTURE.md` + `docs/diagrams/*.png` (architecture, ERD, sequences), `docs/API.md`, `docs/PAYMENTS.md`, `docs/TESTING.md`, `docs/SECURITY.md`.
- [ ] Demo accounts and passwords **sent privately** to the instructor (not in the repo).
- [ ] Rehearse `docs/DEMO_SCRIPT.md` once end to end.

## Reconciled with the official ELEC3 guide

The pre-GitHub audit (`docs/PRE_GITHUB_AUDIT_REPORT.md`) checked the project against the official *ELEC3 Node.js Case Study Project: Requirements and Guides (SY 2026–2027)*. Repository creation steps: `docs/REPOSITORY_SETUP_CHECKLIST.md`.
