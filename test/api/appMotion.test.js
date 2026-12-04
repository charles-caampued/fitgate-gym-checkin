import '../helpers/setup-env.js';
import { describe, test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { closeDb } from '../../src/db/connection.js';
import { freshDb } from '../helpers/db.js';
import { createUser, loggedInAgent } from '../helpers/http.js';
import { createApp } from '../../src/app.js';

const PUBLIC = path.join(import.meta.dirname, '..', '..', 'public');
const has = (rel) => fs.existsSync(path.join(PUBLIC, rel));

describe('in-app 3D scenes and motion', () => {
  let app;
  beforeEach(async () => {
    freshDb();
    app = createApp();
    await createUser('owner', 'owner@t.test');
  });
  afterEach(() => closeDb());

  test('each owner section shows its own moving scene, loaded lazily', async () => {
    const agent = await loggedInAgent(app, 'owner@t.test');
    // [page, preferred clip, fallback still]
    const expected = [
      ['/admin', 'athlete-login', 'auth-login'],
      ['/members', 'app-kettlebells', 'home-crowd'],
      ['/admin/payments', 'app-bench', 'home-plans'],
      ['/admin/analytics', 'app-dumbbells-wide', 'home-faq'],
      ['/admin/settings', 'app-bench', 'home-plans'],
    ];
    for (const [page, clip, still] of expected) {
      const res = await agent.get(page);
      assert.equal(res.status, 200, page);
      assert.match(res.text, /class="app-scene" aria-hidden="true"/, page);
      assert.doesNotMatch(res.text, /<video[^>]*class="scene-media__video"[^>]*\ssrc=/, `${page}: no eager video`);
      if (has(`videos/${clip}.mp4`)) assert.match(res.text, new RegExp(`data-src="/videos/${clip}\\.mp4\\?v=`), page);
      else if (page !== '/admin') assert.match(res.text, new RegExp(`/images/${still}\\.webp\\?v=`), page);
    }
  });

  test('the overview capacity meter is server-rendered without inline styles (CSP)', async () => {
    const agent = await loggedInAgent(app, 'owner@t.test');
    const res = await agent.get('/admin');
    assert.match(res.text, /class="meter__fill" data-fill="\d{1,3}"/);
    assert.doesNotMatch(res.text, /class="meter__fill"[^>]*style=/);
  });
});
