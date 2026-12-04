/**
 * Cinematic hero: an explicit state machine.
 *
 *   opening ──advance──▶ transitioning ──(clip ends | timeout | skip | error)──▶ reveal
 *      ▲                                                                           │
 *      └────────────────────────── resetting ◀──────────── reset ─────────────────┘
 *
 * - Only one sequence can run at a time (state check = transition lock), so rapid
 *   clicks are ignored rather than stacking timelines.
 * - Every sequence ends in a known state even if something throws (forceState).
 * - Two media modes share the same machine:
 *     video       — idle loop, one-shot transition clip, reveal loop (public/videos)
 *     placeholder — the SVG scenes, animated so the subject drives toward the camera
 * - Reduced motion: same states and content, crossfades only, no particles.
 */
import { Motion, prefersReducedMotion } from './motion.js';
import { Chalk } from './chalk.js';

const STATE = Object.freeze({
  OPENING: 'opening',
  TRANSITIONING: 'transitioning',
  REVEAL: 'reveal',
  RESETTING: 'resetting',
});

export function initHero(root) {
  if (!root || root.dataset.heroReady === 'true') return null; // never bind twice
  root.dataset.heroReady = 'true';
  return new Hero(root);
}

class Hero {
  constructor(root) {
    this.root = root;
    this.mode = root.dataset.mode === 'video' ? 'video' : 'placeholder';
    this.timeoutMs = Number(root.dataset.transitionTimeout) || 8000;
    this.motion = new Motion();
    this.mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.reduced = prefersReducedMotion();
    this.state = STATE.OPENING;
    this.skipping = false;
    this.waiters = new Set();
    this.videoBroken = false;

    const q = (sel) => root.querySelector(sel);
    this.panels = { opening: q('[data-panel="opening"]'), reveal: q('[data-panel="reveal"]') };
    this.scenes = { opening: q('[data-scene="opening"]'), reveal: q('[data-scene="reveal"]') };
    this.layers = {
      idle: q('[data-layer="idle"]'),
      transition: q('[data-layer="transition"]'),
      reveal: q('[data-layer="reveal"]'),
    };
    this.barbell = q('[data-part="barbell"]');
    this.skipButton = q('[data-hero-skip]');
    this.status = q('[data-hero-status]');

    const canvas = q('[data-chalk]');
    this.chalk = canvas ? new Chalk(canvas, { reduced: this.reduced }) : null;

    if (this.barbell && this.motion.gsap) this.motion.gsap.set(this.barbell, { transformOrigin: '50% 60%' });

    this.onClick = this.onClick.bind(this);
    this.onKey = this.onKey.bind(this);
    root.addEventListener('click', this.onClick);
    root.addEventListener('keydown', this.onKey);
    this.mq.addEventListener?.('change', (e) => {
      this.reduced = e.matches;
    });

    this.setupVideo();
    // The page-load line reveal is pure CSS (runs before JS, no flash of hidden text).
    // Clear its marker once it has finished so it never fights the JS animations.
    window.setTimeout(() => root.removeAttribute('data-intro'), 2200);
    root.dataset.state = this.state;
  }

  /* ------------------------------------------------------------ events */

  onClick(event) {
    const advance = event.target.closest('[data-hero-advance]');
    if (advance) {
      // The link still points at #plans for no-JS users and as a fallback.
      event.preventDefault();
      this.advance();
      return;
    }
    if (event.target.closest('[data-hero-reset]')) {
      this.reset();
      return;
    }
    if (event.target.closest('[data-hero-skip]')) this.skip();
  }

  onKey(event) {
    if (event.key === 'Escape' && this.state === STATE.TRANSITIONING) this.skip();
  }

  /* ------------------------------------------------------------ video */

  setupVideo() {
    if (this.mode !== 'video') return;
    const { idle, transition, reveal } = this.layers;
    for (const v of [idle, transition, reveal]) {
      if (!v) continue;
      v.muted = true; // required for autoplay; there is never sound
      v.addEventListener('error', () => {
        this.videoBroken = true;
      });
    }
    // Autoplay may be refused (data saver, low-power mode). The poster stays up; fine.
    idle?.play().catch(() => {});

    // Do not burn battery decoding video nobody can see.
    const io = new IntersectionObserver(([entry]) => {
      const active = this.state === STATE.REVEAL ? reveal : idle;
      if (!active) return;
      if (entry.isIntersecting) active.play().catch(() => {});
      else active.pause();
    });
    io.observe(this.root);
  }

  /* ------------------------------------------------------------ helpers */

  setState(next) {
    this.state = next;
    this.root.dataset.state = next;
  }

  announce(text) {
    if (this.status) this.status.textContent = text;
  }

  /** setTimeout that Skip can cut short. */
  sleep(ms) {
    if (this.skipping || this.motion.instant || ms <= 0) return Promise.resolve();
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(id);
        this.waiters.delete(done);
        resolve();
      };
      const id = setTimeout(done, ms);
      this.waiters.add(done);
    });
  }

  releaseWaiters() {
    for (const done of Array.from(this.waiters)) done();
  }

  partsOf(name) {
    const panel = this.panels[name];
    return {
      panel,
      lines: panel.querySelectorAll('[data-line]'),
      actions: panel.querySelector('[data-actions]'),
      band: panel.querySelector('[data-band]'),
      headline: panel.querySelector('[data-headline]'),
      primary: panel.querySelector('[data-hero-advance]'),
    };
  }

  activatePanel(name) {
    for (const [key, panel] of Object.entries(this.panels)) {
      const on = key === name;
      panel.classList.toggle('is-inactive', !on);
      panel.toggleAttribute('inert', !on);
      if (on) panel.removeAttribute('aria-hidden');
      else panel.setAttribute('aria-hidden', 'true');
    }
  }

  showSkip(show) {
    if (!this.skipButton) return;
    clearTimeout(this.skipTimer);
    if (show) {
      // Only offer Skip if the sequence is long enough to want skipping.
      this.skipTimer = setTimeout(() => {
        if (this.state === STATE.TRANSITIONING) this.skipButton.hidden = false;
      }, 500);
    } else {
      this.skipButton.hidden = true;
    }
  }

  /* ------------------------------------------------------------ text */

  async exitText(name) {
    const { lines, actions, band, primary } = this.partsOf(name);
    if (primary && !this.reduced) {
      primary.classList.add('is-pressed');
      await this.sleep(160);
    }
    const quick = this.reduced ? { duration: 0.2 } : null;
    await Promise.all([
      this.motion.tween(lines, { yPercent: 0, opacity: 1 }, { yPercent: -105, opacity: 0 }, quick || {
        duration: 0.55,
        ease: 'power3.in',
        stagger: 0.06,
      }),
      this.motion.tween([actions, band], { y: 0, opacity: 1 }, { y: 14, opacity: 0 }, quick || {
        duration: 0.4,
        ease: 'power2.in',
      }),
    ]);
  }

  async enterText(name) {
    const { lines, actions, band, primary } = this.partsOf(name);
    primary?.classList.remove('is-pressed');
    this.activatePanel(name);
    if (this.reduced) {
      this.motion.set(lines, { yPercent: 0, opacity: 1 });
      await this.motion.tween([actions, band], { y: 0, opacity: 0 }, { y: 0, opacity: 1 }, { duration: 0.25 });
      return;
    }
    await Promise.all([
      this.motion.tween(lines, { yPercent: 110, opacity: 1 }, { yPercent: 0, opacity: 1 }, {
        duration: 1,
        ease: 'expo.out',
        stagger: 0.09,
      }),
      this.motion.tween([actions, band], { y: 16, opacity: 0 }, { y: 0, opacity: 1 }, {
        duration: 0.7,
        delay: 0.3,
        ease: 'expo.out',
        stagger: 0.08,
      }),
    ]);
  }

  /* ------------------------------------------------------------ scenes */

  /** Placeholder: the bar leaves the floor and drives into the lens, landing on the knurl close-up. */
  async placeholderToReveal() {
    const { opening, reveal } = this.scenes;
    if (this.reduced) {
      await Promise.all([
        this.motion.tween(opening, { opacity: 1 }, { opacity: 0 }, { duration: 0.4, ease: 'power1.inOut' }),
        this.motion.tween(reveal, { opacity: 0 }, { opacity: 1 }, { duration: 0.4, ease: 'power1.inOut' }),
      ]);
      return;
    }
    const bar = this.barbell;

    // 1. Anticipation: the bar loads before it moves.
    this.chalk?.burst('floor');
    await this.motion.tween(bar, { y: 0, scale: 1, rotate: 0 }, { y: 10, scale: 0.99, rotate: 0 }, {
      duration: 0.3,
      ease: 'power2.out',
    });

    // 2. The lift: the bar rises and drives at the lens; the camera pushes in with it.
    const lift = this.motion.tween(bar, { y: 10, scale: 0.99, rotate: 0 }, { y: -190, scale: 4.4, rotate: -9 }, {
      duration: 1.4,
      ease: 'power2.in',
    });
    const push = this.motion.tween(opening.querySelector('svg'), { scale: 1 }, { scale: 1.22 }, { duration: 1.4, ease: 'power2.in' });

    // 3. Once the bar fills the frame, chalk crosses the lens and the close-up resolves.
    await this.sleep(950);
    if (!this.skipping) this.chalk?.burst('camera');
    const fade = this.motion.tween(opening, { opacity: 1 }, { opacity: 0 }, { duration: 0.5, ease: 'power2.in' });
    const land = this.motion.tween(reveal, { scale: 1.45, opacity: 0 }, { scale: 1, opacity: 1 }, {
      duration: 1.3,
      ease: 'expo.out',
    });
    await Promise.all([lift, push, fade]);
    await Promise.race([land, this.sleep(250)]);
  }

  async placeholderToOpening() {
    const { opening, reveal } = this.scenes;
    this.motion.set(this.barbell, { y: 0, scale: 1, rotate: 0 });
    this.motion.set(opening.querySelector('svg'), { scale: 1 });
    const d = this.reduced ? 0.4 : 0.75;
    await Promise.all([
      this.motion.tween(reveal, { scale: 1, opacity: 1 }, { scale: 1.04, opacity: 0 }, { duration: d * 0.7, ease: 'power2.in' }),
      this.motion.tween(opening, { scale: 1.08, opacity: 0 }, { scale: 1, opacity: 1 }, { duration: d, ease: 'expo.out' }),
    ]);
  }

  /** Resolve when the clip ends, errors, is skipped, or overruns the timeout. */
  waitForEnd(video) {
    return new Promise((resolve) => {
      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        video.removeEventListener('ended', finish);
        video.removeEventListener('error', finish);
        this.waiters.delete(finish);
        resolve();
      };
      const timer = setTimeout(finish, this.timeoutMs);
      video.addEventListener('ended', finish);
      video.addEventListener('error', finish);
      this.waiters.add(finish);
      if (this.skipping) finish();
    });
  }

  /** Wait for a decoded frame so swapping layers never flashes black. */
  firstFrame(video) {
    return new Promise((resolve) => {
      if (typeof video.requestVideoFrameCallback === 'function') {
        video.requestVideoFrameCallback(() => resolve());
        setTimeout(resolve, 400);
      } else {
        resolve();
      }
    });
  }

  async videoToReveal() {
    const { idle, transition, reveal } = this.layers;
    const crossfadeOnly = this.reduced || this.videoBroken;
    if (!crossfadeOnly) {
      try {
        transition.currentTime = 0;
        await transition.play();
        await this.firstFrame(transition);
        // The idle loop may be mid-drift when clicked, so blend instead of cutting.
        await this.motion.tween(transition, { opacity: 0 }, { opacity: 1 }, { duration: 0.3, ease: 'power1.inOut' });
        idle.pause();
        await this.waitForEnd(transition);
      } catch (_) {
        this.videoBroken = true; // play() refused: fall through to a crossfade
      }
    }
    reveal.currentTime = 0;
    reveal.play().catch(() => {});
    await this.motion.tween(reveal, { opacity: 0 }, { opacity: 1 }, { duration: crossfadeOnly ? 0.5 : 0.3, ease: 'power1.inOut' });
    this.motion.set(transition, { opacity: 0 });
    transition.pause();
    idle.pause();
  }

  async videoToOpening() {
    const { idle, transition, reveal } = this.layers;
    this.motion.set(transition, { opacity: 0 });
    idle.currentTime = 0;
    idle.play().catch(() => {});
    await this.motion.tween(reveal, { opacity: 1 }, { opacity: 0 }, { duration: 0.7, ease: 'power1.inOut' });
    reveal.pause();
  }

  /* ------------------------------------------------------------ transitions */

  async advance() {
    if (this.state !== STATE.OPENING) return; // transition lock
    this.root.removeAttribute('data-intro');
    this.setState(STATE.TRANSITIONING);
    this.skipping = false;
    this.showSkip(!this.reduced);
    try {
      await this.exitText('opening');
      if (this.mode === 'video') await this.videoToReveal();
      else await this.placeholderToReveal();
      this.motion.instant = false; // let the new copy animate in even after Skip
      this.skipping = false;
      await this.enterText('reveal');
    } catch (err) {
      console.warn('[hero] advance failed, jumping to reveal', err);
      this.forceState(STATE.REVEAL);
    } finally {
      this.finish(STATE.REVEAL);
    }
  }

  async reset() {
    if (this.state !== STATE.REVEAL) return;
    this.setState(STATE.RESETTING);
    try {
      await this.exitText('reveal');
      if (this.mode === 'video') await this.videoToOpening();
      else await this.placeholderToOpening();
      await this.enterText('opening');
    } catch (err) {
      console.warn('[hero] reset failed, jumping to opening', err);
      this.forceState(STATE.OPENING);
    } finally {
      this.finish(STATE.OPENING);
    }
  }

  skip() {
    if (this.state !== STATE.TRANSITIONING) return;
    this.skipping = true;
    this.motion.instant = true;
    this.motion.finishAll();
    this.releaseWaiters();
    this.showSkip(false);
  }

  finish(target) {
    this.showSkip(false);
    this.skipping = false;
    this.motion.instant = false;
    this.setState(target);
    const { headline } = this.partsOf(target);
    const text = Array.from(this.partsOf(target).lines).map((l) => l.textContent.trim()).join(' ');
    this.announce(text);
    // Move focus to the new heading so keyboard and screen-reader users follow the change.
    headline?.focus({ preventScroll: true });
  }

  /** Last-resort: put every element in its final position for `target`. */
  forceState(target) {
    const other = target === STATE.REVEAL ? 'opening' : 'reveal';
    const name = target === STATE.REVEAL ? 'reveal' : 'opening';
    const show = this.partsOf(name);
    const hide = this.partsOf(other);
    this.motion.instant = true;
    this.motion.finishAll();
    this.motion.set(show.lines, { yPercent: 0, opacity: 1 });
    this.motion.set([show.actions, show.band], { y: 0, opacity: 1 });
    this.motion.set(hide.lines, { yPercent: -105, opacity: 0 });
    hide.primary?.classList.remove('is-pressed');
    show.primary?.classList.remove('is-pressed');
    this.activatePanel(name);
    if (this.mode === 'placeholder') {
      this.motion.set(this.barbell, { y: 0, scale: 1, rotate: 0 });
      this.motion.set(this.scenes.opening.querySelector('svg'), { scale: 1 });
      this.motion.set(this.scenes[name], { scale: 1, opacity: 1 });
      this.motion.set(this.scenes[other], { scale: 1, opacity: 0 });
    } else {
      this.motion.set(this.layers.transition, { opacity: 0 });
      this.motion.set(this.layers.reveal, { opacity: target === STATE.REVEAL ? 1 : 0 });
      const playing = target === STATE.REVEAL ? this.layers.reveal : this.layers.idle;
      playing?.play().catch(() => {});
    }
    this.motion.instant = false;
  }
}
