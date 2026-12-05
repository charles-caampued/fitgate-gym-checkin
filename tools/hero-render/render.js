/**
 * Render the hero clips with the WebGL scene (scene.html) in headless Chrome, then encode them
 * with ffmpeg into public/videos (MP4) and public/images (WebP posters).
 *
 *   node tools/hero-render/render.js                       the three hero clips, full quality
 *   node tools/hero-render/render.js --all                 every clip and still in shots.js (CLIPS)
 *   node tools/hero-render/render.js --only home-plans,auth-login
 *   node tools/hero-render/render.js --preview             quick check: half size, 1 sample
 *   node tools/hero-render/render.js --only idle --limit 3 --no-encode   smoke test: 3 frames, no video
 *   --start N renders from frame N (with --limit, to inspect one moment of a clip)
 *
 * Requirements: Node.js 22+, Google Chrome or Chromium, ffmpeg on PATH. No npm packages:
 * Chrome is driven over the DevTools protocol with Node's built-in WebSocket, and the
 * multi-sample averaging (anti-aliasing, depth of field, motion blur) runs inside the page.
 * Set CHROME_PATH if Chrome is not found automatically.
 *
 * This is an offline content tool. The FitGate server never runs it; the rendered files are
 * committed in public/videos and public/images.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import * as shots from './shots.js';

const HERE = import.meta.dirname;
const ROOT = path.resolve(HERE, '..', '..');
const FPS = 24;
const { CLIPS } = shots;
const CHROME_ARGS = ['--headless=new', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-first-run', '--no-default-browser-check'];

/** Golden-angle disk pattern, rotated per frame so noise does not freeze in place. */
function lensSample(i, n, frame) {
  const r = Math.sqrt((i + 0.5) / n);
  const a = i * 2.39996 + frame * 0.7;
  return [r * Math.cos(a), r * Math.sin(a)];
}

function frameJobs(clip, w, h, limit, start = 0) {
  const n = Math.max(1, Math.round(clip.seconds * FPS));
  const jobs = [];
  for (let f = start; f < Math.min(n, start + limit); f += 1) {
    const u = n === 1 ? 0 : clip.loop ? f / n : f / (n - 1);
    const samples = [];
    for (let s = 0; s < clip.samples; s += 1) {
      const du = (((s + 0.5) / clip.samples) - 0.5) * clip.shutter / n;
      const uu = clip.loop ? (((u + du) % 1) + 1) % 1 : Math.min(Math.max(u + du, 0), 1);
      const [lx, ly] = lensSample(s, clip.samples, f);
      const jx = ((s * 0.618) % 1) - 0.5;
      const jy = ((s * 0.382 + 0.5) % 1) - 0.5;
      samples.push({ ...clip.fn(uu), w, h, lx, ly, jx, jy, frame: f * 7 + s });
    }
    jobs.push({ f, samples });
  }
  return jobs;
}

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  ].filter(Boolean);
  const hit = candidates.find((p) => fs.existsSync(p));
  if (!hit) throw new Error('Chrome not found. Set CHROME_PATH to your Chrome or Chromium executable.');
  return hit;
}

/** Start headless Chrome and resolve with its DevTools WebSocket URL. */
function launchChrome() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'fitgate-render-'));
  const proc = spawn(findChrome(), [...CHROME_ARGS, '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  return new Promise((resolve, reject) => {
    let err = '';
    const timer = setTimeout(() => reject(new Error(`Chrome did not start:\n${err}`)), 30000);
    proc.stderr.on('data', (chunk) => {
      err += chunk;
      const m = err.match(/DevTools listening on (ws:\/\/\S+)/);
      if (m) {
        clearTimeout(timer);
        resolve({ proc, wsUrl: m[1], profile });
      }
    });
    proc.on('exit', (code) => reject(new Error(`Chrome exited (${code}):\n${err}`)));
  });
}

/** Minimal DevTools-protocol client: send(method, params, sessionId) -> Promise<result>. */
function connect(wsUrl) {
  const ws = new WebSocket(wsUrl);
  let nextId = 1;
  const pending = new Map();
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data);
    if (!msg.id || !pending.has(msg.id)) return;
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) reject(new Error(msg.error.message));
    else resolve(msg.result);
  });
  const send = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
  return new Promise((resolve, reject) => {
    ws.addEventListener('open', () => resolve({ send, close: () => ws.close() }));
    ws.addEventListener('error', () => reject(new Error('Could not connect to Chrome DevTools.')));
  });
}

async function openScene(cdp) {
  const { targetId } = await cdp.send('Target.createTarget', { url: pathToFileURL(path.join(HERE, 'scene.html')).href });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const evaluate = async (expression) => {
    const r = await cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, sessionId);
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  for (let i = 0; i < 300 && (await evaluate('window.ready === true')) !== true; i += 1) await new Promise((r) => setTimeout(r, 100));
  return evaluate;
}

const writeDataUrl = (dataUrl, file) => fs.writeFileSync(file, Buffer.from(dataUrl.split(',')[1], 'base64'));

/** posters: { frameNumber: absolute .webp path } written from those frames. */
async function worker(wsUrl, jobs, dir, label, posters) {
  const cdp = await connect(wsUrl);
  const evaluate = await openScene(cdp);
  for (const { f, samples } of jobs) {
    const posterFile = posters[f];
    const out = await evaluate(`window.renderAveraged(${JSON.stringify(samples)}, { webp: ${Boolean(posterFile)} })`);
    writeDataUrl(out.png, path.join(dir, `${String(f).padStart(4, '0')}.png`));
    if (posterFile) {
      fs.mkdirSync(path.dirname(posterFile), { recursive: true });
      writeDataUrl(out.webp, posterFile);
      console.log('poster', path.relative(ROOT, posterFile));
    }
    console.log(`[${label}] frame ${f}`);
  }
  cdp.close();
}

function encode(file, framesDir, crf, width) {
  const out = path.join(ROOT, 'public', 'videos', file);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-framerate', String(FPS), '-i', path.join(framesDir, '%04d.png'), ...(width ? ['-vf', `scale=${width}:-2`] : []),
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', String(crf), '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', out], { stdio: 'inherit' });
  if (r.status !== 0) throw new Error(`ffmpeg failed for ${file}`);
  return out;
}

async function main() {
  const { values: args } = parseArgs({
    options: {
      preview: { type: 'boolean', default: false },
      workers: { type: 'string', default: '2' },
      'frames-dir': { type: 'string', default: path.join(ROOT, '.render-frames') },
      only: { type: 'string' },
      limit: { type: 'string', default: String(Number.MAX_SAFE_INTEGER) },
      start: { type: 'string', default: '0' },
      'no-encode': { type: 'boolean', default: false },
      all: { type: 'boolean', default: false },
    },
  });
  const only = args.only ? args.only.split(',') : null;
  for (const name of only || []) if (!CLIPS[name]) throw new Error(`--only takes: ${Object.keys(CLIPS).join(', ')}`);
  const workers = Math.max(1, Number(args.workers) || 1);
  const limit = Math.max(1, Number(args.limit) || 1);
  const t0 = Date.now();
  const chrome = await launchChrome();
  try {
    for (const [name, clip] of Object.entries(CLIPS)) {
      if (only ? !only.includes(name) : !['idle', 'transition', 'reveal'].includes(name) && !args.all) continue;
      const c = { ...clip, samples: args.preview ? 1 : clip.samples };
      const [w, h] = args.preview ? clip.size.map((v) => Math.round(v / 2)) : clip.size;
      const dir = path.join(args['frames-dir'], name);
      fs.rmSync(dir, { recursive: true, force: true });
      fs.mkdirSync(dir, { recursive: true });
      const jobs = frameJobs(c, w, h, limit, Number(args.start) || 0);
      const n = Math.max(1, Math.round(clip.seconds * FPS));
      const write = !args['no-encode'];
      const posters = {};
      if (write && clip.poster) posters[0] = path.join(ROOT, 'public', 'images', clip.poster);
      if (write && clip.posterEnd) posters[n - 1] = path.join(ROOT, 'public', 'images', clip.posterEnd);
      const chunks = Array.from({ length: workers }, (_, i) => jobs.filter((_, j) => j % workers === i));
      await Promise.all(chunks.map((chunk, i) => worker(chrome.wsUrl, chunk, dir, `${name}/${i}`, posters)));
      if (write && clip.video) console.log('encoded', path.relative(ROOT, encode(clip.video, dir, clip.crf || 26, clip.encodeWidth)));
    }
  } finally {
    const exited = new Promise((resolve) => chrome.proc.once('exit', resolve));
    chrome.proc.kill();
    await exited;
    fs.rmSync(chrome.profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
  console.log(`done in ${Math.round((Date.now() - t0) / 1000)}s`);
}

main().catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});
