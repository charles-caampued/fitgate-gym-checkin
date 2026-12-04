/**
 * Camera and barbell animation for the three hero clips.
 * Each function maps normalised time u (0..1) to render parameters for scene.html.
 * Continuity rules: idle(0) == transition(0) and transition(1) == reveal(0).
 */
const FOV = 42.0;
const C0 = [1.9, 0.28, 0.75]; // opening camera
const T0 = [0.6, 0.22, 0.05]; // opening target
const BAR_REST_Y = 0.225; // plate radius: bar resting on the floor

const lerp = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
const easeInOut = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const easeIn = (t, p = 2.4) => t ** p;
const bezier = (p0, p1, p2, t) => lerp(lerp(p0, p1, t), lerp(p1, p2, t), t);
const dist = (a, b) => Math.sqrt(a.reduce((sum, x, i) => sum + (x - b[i]) ** 2, 0));

// ---- bar pose helpers ----------------------------------------------------------
const BAR_UP_Y = 0.62;
const BAR_UP_Z = 0.32;
const BAR_UP_YAW = -0.42;
const KNURL_X = 0.27; // local x on the shaft where the close-up lands

/** World position of a point on the bar axis (inverse of the shader's rotY). */
function barPoint(localX, barY, barZ, yaw) {
  return [localX * Math.cos(yaw), barY, barZ + localX * Math.sin(yaw)];
}

function reveal(u) {
  const k = barPoint(KNURL_X, BAR_UP_Y, BAR_UP_Z, BAR_UP_YAW);
  const w = 2 * Math.PI * u;
  // ~9 cm away, a little below the bar's top so the gym behind is dark, not the lit floor
  const cam = [k[0] + 0.03 + 0.004 * Math.sin(w), k[1] + 0.012 + 0.003 * Math.sin(2 * w), k[2] + 0.085 + 0.004 * Math.cos(w) - 0.004];
  const target = [k[0] - 0.012, k[1] - 0.012, k[2]]; // bar sits in the upper right; text corner stays dark
  return {
    cam, target, fov: 36.0, barY: BAR_UP_Y, barZ: BAR_UP_Z, yaw: BAR_UP_YAW,
    roll: 0.6 + 0.05 * Math.sin(w), aperture: 0.0022, focus: dist(cam, k) - 0.012, exposure: 1.0,
    camRoll: -13.0 + 0.8 * Math.sin(w),
  };
}

function idle(u) {
  const w = 2 * Math.PI * u;
  const cam = [C0[0] + 0.03 * Math.sin(w), C0[1] + 0.012 * Math.sin(2 * w), C0[2] + 0.02 * (1 - Math.cos(w))];
  return {
    cam, target: T0, fov: FOV, barY: BAR_REST_Y, barZ: 0.0, yaw: 0.0, roll: 0.0,
    aperture: 0.006, focus: dist(cam, [0.75, 0.22, 0.0]), camRoll: 0.0, exposure: 1.55,
  };
}

function transition(u) {
  const a = idle(0);
  const b = reveal(0);
  // The bar leaves the floor first and swings toward the lens...
  const lift = easeInOut(Math.min(u / 0.72, 1.0));
  const barY = BAR_REST_Y + (BAR_UP_Y - BAR_REST_Y) * lift;
  const barZ = BAR_UP_Z * lift;
  const yaw = BAR_UP_YAW * lift;
  const roll = 0.6 * lift;
  // ...while the camera keeps it framed and then drives in hard onto the knurl.
  const c = easeIn(u, 1.7);
  const cam = bezier(a.cam, [1.05, 0.85, 1.25], b.cam, c);
  // aim at a point sliding from the plate hub to the knurl, on the bar's current pose
  const aimLocal = 0.7 + (KNURL_X - 0.7) * easeInOut(u);
  const onBar = barPoint(aimLocal, barY, barZ, yaw);
  const blend = easeInOut(Math.min(u / 0.35, 1.0)); // hand over from the opening target to the bar
  let target = lerp(a.target, onBar, blend);
  target = lerp(target, b.target, easeIn(u, 6)); // land exactly on the reveal framing
  return {
    cam, target, fov: a.fov + (b.fov - a.fov) * c, barY, barZ, yaw, roll,
    aperture: a.aperture + (b.aperture - a.aperture) * c,
    focus: dist(cam, target) * (1 - c) + b.focus * c,
    camRoll: b.camRoll * easeInOut(u),
    exposure: a.exposure + (b.exposure - a.exposure) * easeInOut(u),
  };
}

// ---- site-wide shots (same gym, light and materials as the hero) -----------------------
const TAU = 2 * Math.PI;
/** Camera on a sphere around `t`: azimuth from +z toward +x, elevation, radius. */
const orbit = (t, az, el, r) => [t[0] + r * Math.sin(az) * Math.cos(el), t[1] + r * Math.sin(el), t[2] + r * Math.cos(az) * Math.cos(el)];
const look = (cam, target, extra) => ({ cam, target, focus: dist(cam, target), ...extra });

/** Login: slow loop around the collar, plates and sleeve end. */
function authLogin(u) {
  const t = [0.62, 0.2, 0.0];
  const cam = orbit(t, 0.55 + 0.14 * Math.sin(TAU * u), 0.2 + 0.03 * Math.sin(2 * TAU * u), 1.55);
  return look(cam, t, { fov: 40, barY: BAR_REST_Y, aperture: 0.006, exposure: 1.05 });
}

/** Join: a spring collar slides along the sleeve and locks against the plates (plays once). */
function authJoin(u) {
  const slide = 0.24 * (1 - easeInOut(Math.min(u / 0.7, 1)));
  const settle = u > 0.7 ? 0.004 * Math.sin((u - 0.7) * 40) * Math.exp(-(u - 0.7) * 18) : 0; // small click at the end
  const t = [0.86 + slide * 0.4, 0.2, 0.0];
  const cam = orbit(t, 0.9 - 0.1 * u, 0.22, 1.05 - 0.1 * easeInOut(u));
  return look(cam, t, { fov: 36, barY: BAR_REST_Y, collarSlide: slide + settle, aperture: 0.004, exposure: 1.05 });
}

/** Facilities: the training floor, a row of lit barbell stations. */
function homeFloor(u) {
  const w = TAU * u;
  const cam = [2.55 + 0.25 * Math.sin(w), 1.05, 3.3 + 0.12 * Math.cos(w)];
  const target = [0.35, 0.18, -0.9];
  return look(cam, target, { scene: 2, fov: 40, barY: BAR_REST_Y, aperture: 0.012, focus: dist(cam, [0.7, 0.2, 1.7]), exposure: 1.0 });
}

/** Live crowd: looking down the row of stations from its end. */
function homeCrowd(u) {
  const w = TAU * u;
  const cam = [1.25 + 0.05 * Math.sin(w), 0.42 + 0.02 * Math.sin(2 * w), 5.4 - 0.25 * (0.5 - 0.5 * Math.cos(w))];
  const target = [0.55, 0.22, -2.5];
  return look(cam, target, { scene: 2, fov: 34, barY: BAR_REST_Y, aperture: 0.01, focus: dist(cam, [0.75, 0.22, 3.4]), exposure: 1.05 });
}

/** Plans: three bumper plates stacked, one per plan length. */
function homePlans(u) {
  const t = [0.3, 0.1, 0.62];
  const cam = orbit(t, 0.75 + 0.18 * Math.sin(TAU * u), 0.34, 1.25);
  return look(cam, t, { scene: 1, fov: 34, barY: BAR_REST_Y, stackPos: [0.3, 0, 0.62], keyPos: [0.35, 2.4, 0.8], keyDir: [0, -1, -0.06], aperture: 0.006, exposure: 1.0 });
}

/** How it works: tracking along the bar from the sleeve toward the knurl. */
function homeHow(u) {
  const x = 0.38 - 0.2 * (0.5 - 0.5 * Math.cos(TAU * u));
  const cam = [x + 0.035, 0.258, 0.1];
  const target = [x - 0.05, 0.212, 0.0];
  return look(cam, target, { fov: 32, barY: BAR_REST_Y, aperture: 0.0018, focus: dist(cam, [x, 0.225, 0]), exposure: 1.0, camRoll: -11 });
}

/** FAQ: a pair of hex dumbbells under the spotlight. */
function homeFaq(u) {
  const t = [0.33, 0.07, 0.56];
  const cam = orbit(t, 0.95 + 0.16 * Math.sin(TAU * u), 0.36, 1.75);
  return look(cam, t, { scene: 3, fov: 36, barY: BAR_REST_Y, dbPos: [0.3, 0, 0.4], keyPos: [0.35, 2.4, 0.6], keyDir: [0, -1, -0.04], aperture: 0.006, exposure: 0.9 });
}

/**
 * In-app backdrops (behind the page headings). Slow, small camera moves with motion blur and
 * nothing with fine repeating detail, so they stay calm behind the work.
 */
/** Members: a row of kettlebells, the camera gliding slowly along it. */
function appKettlebells(u) {
  const w = TAU * u;
  const t = [-0.05 + 0.15 * Math.sin(w), 0.13, 0.0];
  const cam = [t[0] + 0.2, 0.45, 2.3];
  return look(cam, t, { scene: 4, fov: 38, barY: BAR_REST_Y, keyPos: [0.25, 2.4, 0.4], keyDir: [0, -1, -0.12], aperture: 0.01, focus: dist(cam, [0.15, 0.12, 0.0]), exposure: 1.05 });
}

/** Payments and Settings: a flat bench with a medicine ball and kettlebells, slow push in and out. */
function appBench(u) {
  const k = 0.5 - 0.5 * Math.cos(TAU * u);
  const t = [-0.22, 0.22, 0.12];
  const cam = orbit([0.05, 0.25, 0.12], 0.62 + 0.08 * k, 0.3, 2.85 - 0.3 * k);
  return look(cam, t, { scene: 5, fov: 38, barY: BAR_REST_Y, keyPos: [0.1, 2.4, 0.35], keyDir: [0, -1, -0.08], aperture: 0.008, exposure: 1.0 });
}

/** Analytics and Reports: the hex dumbbells, slow orbit, wide frame. */
function appDumbbellsWide(u) {
  const c = [0.33, 0.07, 0.56];
  const cam = orbit(c, 0.85 + 0.22 * Math.sin(TAU * u), 0.3, 1.5);
  const t = orbit(c, 0.85 + 0.22 * Math.sin(TAU * u) - Math.PI / 2, 0, 0.22); // aim left of the pair so it sits right of centre
  return look(cam, t, { scene: 3, fov: 34, focus: dist(cam, c), barY: BAR_REST_Y, dbPos: [0.3, 0, 0.4], keyPos: [0.35, 2.4, 0.6], keyDir: [0, -1, -0.04], aperture: 0.007, exposure: 0.95 });
}

/** In-app stills. */
const appPlate = () => look([1.6, 0.42, 0.95], [0.8, 0.19, 0.0], { fov: 34, barY: BAR_REST_Y, aperture: 0.004, exposure: 1.05 });
const appDumbbells = () => homeFaq(0.1);
const appStack = () => homePlans(0.15);

/**
 * Everything render.js can produce. size = [w, h]; video = output under public/videos (omit for a
 * still); poster = first frame under public/images; posterEnd = last frame (clips that play once);
 * encodeWidth scales the video down when encoding (fine detail like knurl compresses badly).
 */
const CLIPS = {
  idle: { fn: idle, seconds: 5.0, loop: true, samples: 3, shutter: 0.0, size: [1280, 720], video: 'hero-idle.mp4', poster: 'hero-opening.webp', crf: 26 },
  transition: { fn: transition, seconds: 2.6, loop: false, samples: 5, shutter: 0.5, size: [1280, 720], video: 'hero-transition.mp4', crf: 24 },
  reveal: { fn: reveal, seconds: 5.0, loop: true, samples: 3, shutter: 0.0, size: [1280, 720], video: 'hero-reveal.mp4', poster: 'hero-reveal.webp', crf: 26 },
  'auth-login': { fn: authLogin, seconds: 6.0, loop: true, samples: 2, shutter: 0.0, size: [1200, 1000], video: 'auth-login.mp4', poster: 'auth-login.webp', crf: 27 },
  'auth-join': { fn: authJoin, seconds: 3.5, loop: false, samples: 3, shutter: 0.4, size: [1200, 1000], video: 'auth-join.mp4', poster: 'auth-join-start.webp', posterEnd: 'auth-join.webp', crf: 27 },
  'home-floor': { fn: homeFloor, seconds: 4.0, loop: true, samples: 2, shutter: 0.0, size: [1280, 548], video: 'home-floor.mp4', poster: 'home-floor.webp', crf: 28 },
  'home-plans': { fn: homePlans, seconds: 4.0, loop: true, samples: 2, shutter: 0.0, size: [1280, 548], video: 'home-plans.mp4', poster: 'home-plans.webp', crf: 28 },
  'home-how': { fn: homeHow, seconds: 4.0, loop: true, samples: 3, shutter: 0.0, size: [1280, 548], video: 'home-how.mp4', poster: 'home-how.webp', crf: 32, encodeWidth: 960 },
  'home-crowd': { fn: homeCrowd, seconds: 4.0, loop: true, samples: 2, shutter: 0.0, size: [1280, 548], video: 'home-crowd.mp4', poster: 'home-crowd.webp', crf: 28 },
  'home-faq': { fn: homeFaq, seconds: 4.0, loop: true, samples: 2, shutter: 0.0, size: [880, 1100], video: 'home-faq.mp4', poster: 'home-faq.webp', crf: 28 },
  'app-kettlebells': { fn: appKettlebells, seconds: 8.0, loop: true, samples: 3, shutter: 0.6, size: [1280, 548], video: 'app-kettlebells.mp4', poster: 'app-kettlebells.webp', crf: 30, encodeWidth: 1024 },
  'app-bench': { fn: appBench, seconds: 8.0, loop: true, samples: 3, shutter: 0.6, size: [1280, 548], video: 'app-bench.mp4', poster: 'app-bench.webp', crf: 30, encodeWidth: 1024 },
  'app-dumbbells-wide': { fn: appDumbbellsWide, seconds: 8.0, loop: true, samples: 3, shutter: 0.6, size: [1280, 548], video: 'app-dumbbells-wide.mp4', poster: 'app-dumbbells-wide.webp', crf: 30, encodeWidth: 1024 },
  'app-plate': { fn: appPlate, seconds: 0, samples: 6, size: [640, 480], poster: 'app-plate.webp' },
  'app-dumbbells': { fn: appDumbbells, seconds: 0, samples: 6, size: [640, 480], poster: 'app-dumbbells.webp' },
  'app-stack': { fn: appStack, seconds: 0, samples: 6, size: [640, 480], poster: 'app-stack.webp' },
};

export { idle, transition, reveal, authLogin, authJoin, homeFloor, homeCrowd, homePlans, homeHow, homeFaq, appKettlebells, appBench, appDumbbellsWide, barPoint, dist, CLIPS };
