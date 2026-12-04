# Defense demo script (10 to 15 minutes, ELEC3 section 14)

Case CS-19 · Gym Membership and Check-in System. Follow the steps in order; each one names the feature, the requirement it proves and the syllabus topic to mention.

## Before you start (5 minutes, the day before and again 10 minutes before)

- [ ] `.env`: `DEMO_MODE=true`, your own `DEMO_OWNER_PASSWORD`, `DEMO_STAFF_PASSWORD`, `DEMO_MEMBER_PASSWORD`, and `PAYMENT_PROVIDER=mock` (or `xendit` with test keys, see PAYMENTS.md).
- [ ] Fresh demo data: `npm run db:reset` then `npm run dev`. (On Render: open the site 2 minutes early so the free instance wakes up; every restart rebuilds demo data.)
- [ ] Three browser windows: **A** public site, **B** front desk (staff), **C** owner. Phone with the member account (or a fourth window).
- [ ] Terminal ready with `npm test`.
- [ ] Turn screen brightness up for QR scanning; use `localhost` or HTTPS for the camera.

## 1. The problem and the public site (1.5 min) — window A

1. Open `/`. "Paper cards can't tell staff who has expired or how busy the gym is."
2. Click **Discover your potential**: the barbell lifts into the lens and lands on the knurl close-up; click **Start over**. Mention: explicit state machine, Skip, reduced motion, works without JavaScript.
3. Scroll: plans come **from the database** (prices in centavos), live crowd count shows only a number (privacy).

*Topics: objects (view model), REST (`/api/plans`, `/api/public/crowd`).*

## 2. Register a member (1.5 min) — window A then phone

1. **Join** → register "Juan Dela Cruz" with a real-looking email (use `@example.test`). Show the validation messages by first submitting an empty form.
2. Land on the member dashboard: member ID `FG-…`, "No plan yet".
3. Mention: password hashed with bcrypt, session regenerated at login, CSRF token on every form.

*Topics: middleware (session, CSRF, rate limit), conditionals (validation).*

## 3. Pay and watch the expiry date appear (2 min)

- **GCash path** (phone, member): **Pay ₱1,200 with GCash** → Continue to GCash → (simulator or Xendit test) approve → return page says *Confirming…* then *Payment confirmed*, receipt. Point out: the return URL alone does nothing; only the verified webhook or a server-to-server status check activates access.
- **Cash path** (window B, staff): Members → search "Juan" → **Record cash payment** (Monthly) → receipt `FG-R-…`. Show **Print or save as PDF**.
- Back on the member page: *30/31 days left, access until …* Explain the Manila calendar rule (Jan 31 → Feb 28) and early renewal queuing.

*Topics: date computations (`membershipDates.js`), conditionals, npm packages (Xendit via fetch, qrcode).*

## 4. Check in with the QR (2 min) — phone + window B

1. Phone: **Member card** (QR contains a random token only).
2. Window B: **Check in** → **Start camera** → scan → green card with name and initials, *N days left*. Occupancy number goes up.
3. Scan again → refused: *already checked in* (also enforced by a database unique index).
4. Type `FG-000005` (Carla, expired) → refused with the reason and the end date.
5. Check Juan out from the **Inside now** list.

*Topics: conditionals (check-in rules), REST (`POST /api/attendance/check-in`).*

## 5. Expired-member alerts and the desk (1 min) — window B

- Front desk: **Ending within 7 days**, **Remind these members**, desk note "3 memberships end within 7 days".
- **Forgot to check out?**: close the stale visit with a time and a reason → audited.

## 6. Owner view (2 min) — window C

1. **Analytics**: peak-hour chart (grouped by Manila hour; arrivals, not occupancy), visits vs different members, revenue by day split cash/GCash; open "Show as a table".
2. **Reports**: download Attendance CSV; mention formula-injection escaping and opt-in contact details.
3. **Settings → Plans and prices**: change Monthly to ₱1,300 → public site updates; **Audit log** shows who changed what.
4. **Settings → Staff accounts**: create a staff member; temporary password shown once.

## 6b. Live user test, edit and delete (2 min): the panel will ask for this

1. Register a brand-new member on the spot (window A), log in as them, open the member card (QR made by **goQR**, say so).
2. Window B: open that member → **Edit details** (change the phone) → saved. Enter an empty name first to show the validation message.
3. Still on that member (no payments yet) → **Delete member** → confirm → gone. Then try deleting a sample member who has payments: refused, "deactivate instead" (409).
4. Log in as one sample user of each role (owner, staff, member) and show their records.

## 6c. External API and architecture (1.5 min)

1. Owner → **Reports** → **Show chart**: the peak-hour PNG comes from **QuickChart** (counts only). Mention the timeout, cache and the friendly message if it is down.
2. Open `/architecture`: walk the layers top to bottom, the pipeline statuses, the two runtime flows, and the Compare section (AI slop vs FitGate).

## 7. Security and tests (1.5 min) — terminal

1. As the member, try `/admin` → 403. Try `/api/members/<another id>` → 404 (no data leak).
2. Run `npm test` (Node's built-in runner) and show the green suite; open `test/services/externalApis.test.js` to show `mock.method(globalThis, 'fetch', …)`. Run `npm run test:slop` to show the slop version failing 9 of 11 cases.
3. Start the project locally with `npm start` and `npm run dev`.
4. Show `README.md` → section 6 *Course topics map* and section 7 endpoint table.

## Likely questions

| Question | Short answer |
|---|---|
| How do you know a membership expired if no job ran? | Status is computed from `membership_periods` at every request and every check-in; nothing is stored as "expired". |
| What if Xendit sends the webhook twice? | Events are stored with a unique key, and a payment can create only one membership period (`payment_id` UNIQUE). |
| Can a member fake payment? | No. Prices and roles come from the server; only a token-verified webhook or an authenticated status check marks GCash paid. |
| Why SQLite on Render? | Required stack. Free Render disks are ephemeral (demo data rebuilds on boot); a paid disk keeps it (README, Option B). |
| What is in the QR? | A 192-bit random token. No name, no ID, no URL. It can be replaced if leaked. |
