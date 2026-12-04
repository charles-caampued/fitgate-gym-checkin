import '../helpers/setup-env.js';
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getSceneMedia, getHeroMedia } from '../../src/services/mediaService.js';

describe('rendered scene media (only files that exist are referenced)', () => {
  let dir;
  const touch = (rel) => {
    fs.mkdirSync(path.join(dir, path.dirname(rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), 'x');
  };
  before(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fitgate-media-'));
    touch('images/auth-login.webp');
    touch('videos/auth-login.mp4');
    touch('images/auth-join-start.webp');
    touch('images/auth-join.webp');
    touch('images/home-plans.webp'); // poster without its video
    touch('images/app-plate.webp');
  });
  after(() => fs.rmSync(dir, { recursive: true, force: true }));

  test('a scene with poster and video gets versioned URLs and its loop flag', () => {
    const { scenes } = getSceneMedia({ publicDir: dir });
    assert.match(scenes.authLogin.video, /^\/videos\/auth-login\.mp4\?v=[0-9a-z]+$/);
    assert.match(scenes.authLogin.poster, /^\/images\/auth-login\.webp\?v=/);
    assert.equal(scenes.authLogin.loop, true);
  });

  test('a play-once scene keeps its end frame for reduced motion', () => {
    const { scenes } = getSceneMedia({ publicDir: dir });
    assert.equal(scenes.authJoin.loop, false);
    assert.match(scenes.authJoin.posterEnd, /auth-join\.webp/);
    assert.equal(scenes.authJoin.video, null, 'video file missing, so it is shown as a still');
  });

  test('boundary: poster only means a still image; no poster means no scene at all', () => {
    const { scenes } = getSceneMedia({ publicDir: dir });
    // app-bench clip missing, so the bench scene falls back to the older still
    assert.equal(scenes.appBench.video, null);
    assert.match(scenes.appBench.poster, /home-plans\.webp/);
    assert.equal(scenes.appDumbbells, null);
  });

  test('the filmed login clip wins over the rendered one only when its files exist', () => {
    assert.match(getSceneMedia({ publicDir: dir }).scenes.authLogin.video, /auth-login\.mp4/);
    touch('images/athlete-login.jpg');
    touch('videos/athlete-login.mp4');
    const { scenes } = getSceneMedia({ publicDir: dir });
    assert.match(scenes.authLogin.video, /^\/videos\/athlete-login\.mp4\?v=/);
    assert.match(scenes.authLogin.poster, /athlete-login\.jpg/);
    fs.rmSync(path.join(dir, 'images/athlete-login.jpg'));
    fs.rmSync(path.join(dir, 'videos/athlete-login.mp4'));
  });

  test('stills are listed only when present', () => {
    const { stills } = getSceneMedia({ publicDir: dir });
    assert.match(stills.plate, /app-plate\.webp/);
    assert.equal(stills.dumbbells, null);
  });

  test('the hero falls back to the placeholder scene when its clips are missing', () => {
    assert.equal(getHeroMedia({ publicDir: dir }).mode, 'placeholder');
  });
});
