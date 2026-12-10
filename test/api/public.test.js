import '../helpers/setup-env.js';
import { describe, test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { assertFields } from '../helpers/assertions.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { request } from '../helpers/http.js';
import { getHeroMedia } from '../../src/services/mediaService.js';
import { closeDb } from '../../src/db/connection.js';
import { freshDb, insertMember } from '../helpers/db.js';
import { createApp } from '../../src/app.js';

describe('public pages and read-only API', () => {
  let db;
  let app;

  beforeEach(() => {
    db = freshDb();
    app = createApp();
  });
  afterEach(() => closeDb());

  test('GET /architecture serves the architecture page with its status legend and screenshots', async () => {
    const res = await request(app).get('/architecture');
    assert.equal(res.status, 200);
    assert.match(res.headers['content-type'], /^text\/html/);
    for (const word of ['Live', 'Inactive', 'Simulated', 'Planned', 'Key runtime flows']) assert.ok(res.text.includes(word), word);
    assert.equal((await request(app).get('/architecture.css')).status, 200);
    assert.equal((await request(app).get('/screenshots/slop-checkin-desktop.png')).status, 200);
  });

  test('GET /healthz reports the database is reachable', async () => {
    const res = await request(app).get('/healthz');
    assert.equal(res.status, 200);
    assertFields(res.body, { status: 'ok', database: 'ok' });
  });

  test('GET / renders the hero and prices straight from the database', async () => {
    db.prepare("UPDATE membership_plans SET price_centavos = 135000 WHERE code = 'monthly'").run();
    const res = await request(app).get('/');
    assert.equal(res.status, 200);
    assert.ok((res.text).includes('Greatness'), "expected to contain 'Greatness'");
    assert.ok((res.text).includes('data-state="opening"'), "expected to contain 'data-state=\"opening\"'");
    assert.ok((res.text).includes('₱1,350'), "expected to contain '₱1,350'"); // changed price shows up: not hardcoded
    assert.ok((res.text).includes('href="/register?plan=annual"'), "expected to contain 'href=\"/register?plan=annual\"'");
  });

  test('the hero references only media files that exist', async () => {
    const res = await request(app).get('/');
    const refs = [...res.text.matchAll(/(?:src|poster)="(\/(?:videos|images)\/[^"?]+)/g)].map((m) => m[1]);
    for (const ref of refs) {
      assert.equal(fs.existsSync(path.join(import.meta.dirname, '..', '..', 'public', ref)), true);
    }
    const mode = /data-mode="(video|placeholder)"/.exec(res.text)[1];
    if (mode === 'video') assert.ok((refs).includes('/videos/hero-transition.mp4'), "expected to contain '/videos/hero-transition.mp4'");
  });

  test('home, login and join reference only scene files that exist, loaded lazily', async () => {
    for (const page of ['/', '/login', '/register']) {
      const res = await request(app).get(page);
      assert.equal(res.status, 200);
      const refs = [...res.text.matchAll(/(?:src|poster|data-src|data-poster-end)="(\/(?:videos|images)\/[^"?]+)/g)].map((m) => m[1]);
      for (const ref of refs) assert.equal(fs.existsSync(path.join(import.meta.dirname, '..', '..', 'public', ref)), true, ref);
      // scene videos never start downloading on page load
      assert.doesNotMatch(res.text, /<video(?![^>]*data-hero)[^>]*class="scene-media__video"[^>]*\ssrc=/);
    }
    const login = await request(app).get('/login');
    const pub = (rel) => fs.existsSync(path.join(import.meta.dirname, '..', '..', 'public', rel));
    const loginClip = pub('images/athlete-login.jpg') ? 'athlete-login' : 'auth-login';
    if (pub(`videos/${loginClip}.mp4`)) {
      assert.match(login.text, new RegExp(`data-src="/videos/${loginClip}\\.mp4\\?v=`));
      assert.doesNotMatch(login.text, /class="scene scene--opening/, 'the old drawing is replaced');
    }
  });

  test('without video files the hero falls back to the placeholder scene', () => {
    const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'fitgate-media-'));
    const hero = getHeroMedia({ publicDir: empty });
    assert.equal(hero.mode, 'placeholder');
    assert.deepEqual(hero.videos, { idle: null, transition: null, reveal: null });
  });

  test('security headers: strict CSP with no inline scripts allowed', async () => {
    const res = await request(app).get('/');
    const csp = res.headers['content-security-policy'];
    assert.ok((csp).includes("script-src 'self'"), "expected to contain \"script-src 'self'\"");
    assert.ok(!(csp).includes('unsafe-inline'), "expected not to contain 'unsafe-inline'");
    assert.equal(res.headers['x-powered-by'], undefined);
    assert.match(res.headers['permissions-policy'], /camera=\(self\)/);
    assert.doesNotMatch(res.text, /<script(?![^>]*\bsrc=)[^>]*>/); // no inline <script> blocks
    assert.doesNotMatch(res.text, /\sstyle="/); // no inline style attributes
  });

  test('our scripts are re-checked on every visit, so a deploy reaches browsers at once', async () => {
    for (const file of ['/js/app.js', '/js/member-search.js', '/js/scanner.js']) {
      const res = await request(app).get(file);
      assert.equal(res.status, 200, file);
      assert.equal(res.headers['cache-control'], 'no-cache', file);
    }
  });

  test('PWA: the manifest makes FitGate installable, with icons that exist', async () => {
    const res = await request(app).get('/manifest.webmanifest');
    assert.equal(res.status, 200);
    assert.match(res.headers['content-type'], /application\/manifest\+json/);
    const m = JSON.parse(res.text);
    assertFields(m, { short_name: 'FitGate', display: 'standalone', scope: '/', start_url: '/login?source=app' });
    const sizes = m.icons.map((i) => i.sizes);
    assert.ok(sizes.includes('192x192') && sizes.includes('512x512'), 'needs 192 and 512 icons');
    assert.ok(m.icons.some((i) => i.purpose === 'maskable'), 'needs a maskable icon for Android');
    for (const icon of [...m.icons, { src: '/images/icons/apple-touch-icon.png' }]) {
      const img = await request(app).get(icon.src);
      assert.equal(img.status, 200, icon.src);
      assert.match(img.headers['content-type'], /image\/png/, icon.src);
    }
  });

  test('PWA: every page links the manifest; the service worker and offline page are served', async () => {
    for (const page of ['/', '/login', '/register']) {
      const res = await request(app).get(page);
      assert.ok(res.text.includes('<link rel="manifest" href="/manifest.webmanifest">'), page);
      assert.ok(res.text.includes('apple-touch-icon'), page);
    }
    const sw = await request(app).get('/sw.js');
    assert.equal(sw.status, 200);
    assert.equal(sw.headers['cache-control'], 'no-cache'); // a new service worker reaches browsers at once
    assert.ok(sw.text.includes("addEventListener('fetch'"));
    assert.ok(sw.text.includes("request.mode === 'navigate'")); // pages go network-first, never served stale
    const offline = await request(app).get('/offline.html');
    assert.equal(offline.status, 200);
    assert.ok(offline.text.includes("You're offline"));
    const css = await request(app).get('/css/offline.css');
    assert.equal(css.status, 200);
  });

  test('GET /api/plans returns integer centavos, PHP, and the demo flag', async () => {
    const res = await request(app).get('/api/plans');
    assert.equal(res.status, 200);
    assert.equal((res.body.data).length, 3);
    for (const plan of res.body.data) {
      assert.equal(Number.isInteger(plan.priceCentavos), true);
      assert.equal(plan.currency, 'PHP');
      assert.equal(plan.isDemoPrice, true);
    }
  });

  test('inactive plans are not offered', async () => {
    db.prepare("UPDATE membership_plans SET is_active = 0 WHERE code = 'daily'").run();
    const res = await request(app).get('/api/plans');
    assert.deepEqual(res.body.data.map((p) => p.code), ['monthly', 'annual']);
  });

  test('GET /api/public/crowd exposes counts only, never member data', async () => {
    db.prepare("UPDATE gym_settings SET opens_at = '00:00', closes_at = '00:00'").run(); // open 24h for the test
    const member = insertMember(db, { email: 'secret.person@example.test', name: 'Secret Person' });
    db.prepare(
      "INSERT INTO attendance_visits (member_user_id, checked_in_at, check_in_method) VALUES (?, ?, 'manual')",
    ).run(member, new Date().toISOString());

    const res = await request(app).get('/api/public/crowd');
    assert.equal(res.status, 200);
    assertFields(res.body.data, { open: true, inside: 1, capacity: 40, level: 'quiet' });
    assert.deepEqual(Object.keys(res.body.data).sort(), 
      ['available', 'capacity', 'inside', 'label', 'level', 'open', 'percent'].sort(),
    );
    assert.doesNotMatch(JSON.stringify(res.body), /Secret|example\.test|FG-/);
  });

  test('crowd status can be switched off by the owner', async () => {
    db.prepare('UPDATE gym_settings SET show_public_crowd = 0').run();
    assert.equal((await request(app).get('/api/public/crowd')).status, 404);
    assert.ok(!((await request(app).get('/')).text).includes('id="crowd"'), "expected not to contain 'id=\"crowd\"'");
  });

  test('register pre-selects the plan from the query string and ignores unknown plans', async () => {
    const annual = await request(app).get('/register?plan=annual');
    assert.equal(annual.status, 200);
    assert.match(annual.text, /value="annual"\s+checked/);
    const bogus = await request(app).get('/register?plan=<script>');
    assert.match(bogus.text, /value="monthly"\s+checked/);
    assert.ok(!(bogus.text).includes('<script>alert'), "expected not to contain '<script>alert'");
  });

  test('login page renders a working form with a CSRF token', async () => {
    const res = await request(app).get('/login');
    assert.equal(res.status, 200);
    assert.match(res.text, /<form[^>]+action="\/login"/);
    assert.match(res.text, /name="_csrf" value="[\w-]{20,}"/);
  });

  test('anonymous public pages do not set a session cookie', async () => {
    const res = await request(app).get('/');
    assert.equal(res.headers['set-cookie'], undefined);
  });

  test('/plans redirects to the plans section', async () => {
    const res = await request(app).get('/plans');
    assert.equal(res.status, 302);
    assert.equal(res.headers.location, '/#plans');
  });

  test('unknown API routes return consistent JSON errors; unknown pages return HTML 404', async () => {
    const api = await request(app).get('/api/does-not-exist');
    assert.equal(api.status, 404);
    assert.deepEqual(api.body, { error: { code: 'not_found', message: 'No such endpoint.' } });

    const page = await request(app).get('/nowhere').set('Accept', 'text/html');
    assert.equal(page.status, 404);
    assert.ok((page.text).includes('This page does not exist.'), "expected to contain 'This page does not exist.'");
  });
});
