# Repository setup checklist (do this only after approving the audit)

Nothing here has been done yet: no `git init`, no repository, no commits. Follow ELEC3 section 11.

## 1. Repository root and name

- **Root:** the `fitgate/` folder (it contains `package.json`, `src/`, `test/`, `docs/`, `README.md`). Do not include the folder above it.
- **Suggested name:** `fitgate-gym-membership` (change it if your group prefers).

## 2. Public or private?

| | Public | Private |
|---|---|---|
| Pros | Anyone (panel, future employers) can open it; GitHub Pages can host `docs/architecture.html` for free | Classmates cannot copy it before the presentation |
| Cons | Visible to other groups; sample-account passwords in the README become public (test data only) | **You must add the instructor as a collaborator** (ELEC3 §11.1); GitHub Pages on private repositories needs a paid plan |

Either is allowed. If you write the demo passwords in the README (section 11), prefer private, or use passwords you do not use anywhere else.

## 3. What goes in, what stays out

**Include:** `src/`, `views/`, `public/` (including `public/videos/*.mp4`, `public/images/`, `public/css/input.css`, `public/js/`), `test/`, `docs/` (including `screenshots/`, `diagrams/`, `architecture.html` and `.css`, `test-evidence/`), `ai-slop/`, `scripts/`, `tools/hero-render/`, `package.json`, **`package-lock.json`** (created by your first `npm install`), `.env.example`, `.gitignore`, `.nvmrc`, `render.yaml`, `tailwind.config.js`, `README.md`, `CHANGELOG.md`.

**Must stay out** (already in `.gitignore`): `node_modules/`, `.env` and any `.env.*` except `.env.example`, `data/` and every `*.sqlite`/`*.db` file (the database is rebuilt by `npm run seed`), `public/css/app.css` and `public/vendor/` (built by `npm install`), `.render-frames/`, logs, `.vscode/`, `.idea/`, `Thumbs.db`, `.DS_Store`.

The hero videos (about 2.8 MB together) are small enough for Git; no Git LFS needed.

## 4. Check `.gitignore` before the first commit

```powershell
git init
git status --short                 # nothing from the "must stay out" list may appear
git check-ignore -v .env node_modules data/fitgate.sqlite public/css/app.css
git add -A
git status --short | Select-String -Pattern "\.env$|node_modules|\.sqlite|app\.css"   # must print nothing
git grep -nE "xnd_(development|production)_[A-Za-z0-9]{10,}|sk_(live|test)_[A-Za-z0-9]{10,}" -- . ":!*.md"   # must print nothing
```

## 5. Each member sets their own Git identity (on their own PC)

GitHub counts a commit for a member only when the commit email matches that member's GitHub account (ELEC3 §11.3).

```powershell
git config --global user.name "Your Full Name"
git config --global user.email "the-email-on-your-github-account@example.com"
git config --global user.email     # check it
```

Never commit from a teammate's account or a teammate's PC login.

## 6. Create the repository and invite people

1. The owner creates the empty repository on GitHub (no README, no .gitignore, no license; the project already has them).
2. **Settings → Collaborators → Add people:** every group member. If private, also the instructor.
3. Put the live URL in the repository's **About** box after deployment.

## 7. First push (owner)

```powershell
git branch -M main
git commit -m "chore: initial import of FitGate v1.1.0 (audited)"
git remote add origin https://github.com/<owner>/fitgate-gym-membership.git
git push -u origin main
```

## 8. Branches and pull requests (everyone, from now on)

```powershell
git switch -c feat/<short-topic>          # e.g. feat/member-edit-validation
# work, then:
git add -A
git commit -m "feat: validate phone numbers when editing a member"
git push -u origin feat/<short-topic>
```

Open a pull request on GitHub, ask **another member** to review and approve it, then merge. Descriptive messages: `feat:`, `fix:`, `test:`, `docs:`, `refactor:`.

## 9. Real contributions over time

- Each member works on their own part (for example: one on attendance and tests, one on payments and the external APIs, one on the UI, README and architecture page) and commits **their own** changes regularly until the presentation (December 8 to 11, 2026).
- The rubric marks down a single big upload, all commits from one account, and commits only in the last days. No fake or back-dated history: don't rewrite dates or commit on someone else's behalf.
- Every member must be able to explain the whole system without AI help (ELEC3 §14).

## 10. After pushing

- [ ] `npm test > docs/test-results.txt` on a clean clone; commit it and a screenshot (README §12).
- [ ] Deploy on Render (README §13); check the live database counts (README §11).
- [ ] Xendit test keys and the payment proof screenshots (README §8).
- [ ] Fill in the README PENDING items: live URL, contributors, AI tools, test-account passwords (or share privately).
- [ ] Update the statuses on `docs/architecture.html` (GitHub → Live, Render → Live, live URL).
