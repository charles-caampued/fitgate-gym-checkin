# Local verification commands (Windows PowerShell)

Run these in the `fitgate` folder. Git Bash works too (use `cp` instead of `copy`, and `rm -f` instead of `Remove-Item`).

## A. Safe now (before the repository exists)

```powershell
node -v                      # expect v22.x or newer
npm -v                       # expect 10.x

copy .env.example .env       # then open .env and set DEMO_OWNER_PASSWORD, DEMO_STAFF_PASSWORD, DEMO_MEMBER_PASSWORD

npm install                  # installs packages, creates package-lock.json, builds CSS and vendor files (postinstall)
npm ls --depth=0             # every dependency listed, no "missing" or "invalid"

npm test                     # expect: all tests pass (184), 0 failed
npm test > docs/test-results.txt
Get-Content docs/test-results.txt -Tail 12    # take the screenshot for README section 12 from this

npm run test:slop            # expect FAILURES on purpose: engineered 11/11 pass, slop 2/11 pass
```

### Seed a safe local database

The default `DB_PATH` is `./data/fitgate.sqlite`, a local file that is not committed. Seeding never touches a deployed database.

```powershell
npm run seed                 # expect: "Users by role: member 24, owner 20, staff 20"
npm run seed                 # run again: "Sample data: skipped (already seeded)" (idempotent)
```

To start over with a fresh local database: `npm run db:reset` (it refuses in production and keeps a backup in `data/backups/`).

### Start and check the app

```powershell
npm run dev                  # http://localhost:3000, restarts when you save a file (Ctrl+C to stop)
npm start                    # what Render runs: npm install first (prestart), then node src/server.js
```

With the server running, in a second PowerShell window:

```powershell
Invoke-RestMethod http://localhost:3000/healthz            # status ok, database ok
Invoke-RestMethod http://localhost:3000/api/plans          # 3 plans
Invoke-RestMethod http://localhost:3000/api/public/crowd   # inside / capacity / level
(Invoke-WebRequest http://localhost:3000/architecture).StatusCode   # 200
```

In the browser:
- `/`: hero, plans, crowd. Footer link **System architecture**.
- Log in as `owner@fitgate.test`, `staff@fitgate.test` and `member@fitgate.test` with your `.env` passwords.
- Member → **Member card**: the note says the image was made by goQR (needs internet; otherwise it says it was drawn locally).
- Owner → **Reports** → **Show chart**: QuickChart image (needs internet; otherwise a friendly error).
- Staff → **Members** → a member → edit details; register a walk-in, then delete it.
- Run the manual API requests in `docs/fitgate.http` (VS Code REST Client).

## B. After the repository exists

```powershell
git clone https://github.com/<owner>/fitgate-gym-membership.git fitgate-check
cd fitgate-check
copy .env.example .env       # set the three demo passwords
npm start                    # must work on a clean clone (this is the presentation-day check)
npm test
```

## C. After deployment (Render)

```powershell
Invoke-RestMethod https://<service>.onrender.com/healthz
(Invoke-WebRequest https://<service>.onrender.com/architecture).StatusCode
```

Then log in as sample users of each role on the live URL, check the counts in Owner → Members and Payments, make a test payment (Xendit test mode or the labelled simulator), and take the payment-proof screenshots for README section 8.
