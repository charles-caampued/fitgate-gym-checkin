/**
 * Tiny animation adapter.
 * Uses GSAP when it is loaded (window.gsap from /vendor), otherwise the browser's
 * native Web Animations API, so the hero still works if the vendor file is missing.
 * Only transform and opacity are animated (GPU-friendly, no layout thrash).
 *
 * Props: { x, y, xPercent, yPercent, scale, rotate, opacity }
 */

const CSS_EASE = {
  none: 'linear',
  'power1.inOut': 'cubic-bezier(0.37, 0, 0.63, 1)',
  'power2.out': 'cubic-bezier(0.33, 1, 0.68, 1)',
  'power2.in': 'cubic-bezier(0.32, 0, 0.67, 0)',
  'power2.inOut': 'cubic-bezier(0.65, 0, 0.35, 1)',
  'power3.in': 'cubic-bezier(0.55, 0, 1, 0.45)',
  'power3.out': 'cubic-bezier(0.22, 1, 0.36, 1)',
  'expo.out': 'cubic-bezier(0.16, 1, 0.3, 1)',
};

const TRANSFORM_KEYS = ['x', 'y', 'xPercent', 'yPercent', 'scale', 'rotate'];

export function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function toArray(targets) {
  if (!targets) return [];
  if (targets instanceof Element) return [targets];
  return Array.from(targets).filter(Boolean);
}

function hasTransform(props) {
  return TRANSFORM_KEYS.some((k) => props[k] !== undefined);
}

function cssTransform(p) {
  const parts = [];
  if (p.x !== undefined || p.y !== undefined) parts.push(`translate(${p.x || 0}px, ${p.y || 0}px)`);
  if (p.xPercent !== undefined || p.yPercent !== undefined) {
    parts.push(`translate(${p.xPercent || 0}%, ${p.yPercent || 0}%)`);
  }
  if (p.rotate !== undefined) parts.push(`rotate(${p.rotate}deg)`);
  if (p.scale !== undefined) parts.push(`scale(${p.scale})`);
  return parts.length ? parts.join(' ') : 'none';
}

function keyframe(p) {
  const k = {};
  if (hasTransform(p)) k.transform = cssTransform(p);
  if (p.opacity !== undefined) k.opacity = p.opacity;
  return k;
}

function gsapProps(p) {
  const out = { ...p };
  if (out.rotate !== undefined) {
    out.rotation = out.rotate;
    delete out.rotate;
  }
  return out;
}

export class Motion {
  constructor() {
    this.active = new Set();
    this.instant = false;
  }

  get gsap() {
    return window.gsap || null;
  }

  /** Apply final values immediately. */
  set(targets, props) {
    const els = toArray(targets);
    if (!els.length) return;
    if (this.gsap) {
      this.gsap.set(els, gsapProps(props));
      return;
    }
    for (const el of els) {
      if (hasTransform(props)) el.style.transform = cssTransform(props);
      if (props.opacity !== undefined) el.style.opacity = String(props.opacity);
    }
  }

  /** Remove inline animation styles so CSS takes over again. */
  clear(targets) {
    const els = toArray(targets);
    if (this.gsap) this.gsap.set(els, { clearProps: 'transform,opacity' });
    for (const el of els) {
      el.style.removeProperty('transform');
      el.style.removeProperty('opacity');
    }
  }

  /** Animate from -> to. Resolves when finished (or immediately when instant). */
  tween(targets, from, to, { duration = 0.6, delay = 0, ease = 'power2.out', stagger = 0 } = {}) {
    const els = toArray(targets);
    if (!els.length) return Promise.resolve();
    if (this.instant || duration <= 0) {
      this.set(els, to);
      return Promise.resolve();
    }

    const g = this.gsap;
    if (g) {
      return new Promise((resolve) => {
        const tween = g.fromTo(els, gsapProps(from), {
          ...gsapProps(to),
          duration,
          delay,
          ease,
          stagger,
          overwrite: 'auto',
          onComplete: () => {
            this.active.delete(tween);
            resolve();
          },
          onInterrupt: () => {
            this.active.delete(tween);
            resolve();
          },
        });
        this.active.add(tween);
      });
    }

    const easing = CSS_EASE[ease] || ease;
    const runs = els.map((el, i) => {
      const anim = el.animate([keyframe(from), keyframe(to)], {
        duration: duration * 1000,
        delay: (delay + i * stagger) * 1000,
        easing,
        fill: 'both',
      });
      this.active.add(anim);
      return anim.finished
        .then(() => {
          // Keep the end state as inline style, then drop the animation object.
          try {
            anim.commitStyles();
          } catch (_) {
            this.set(el, to);
          }
          anim.cancel();
        })
        .catch(() => {})
        .finally(() => this.active.delete(anim));
    });
    return Promise.all(runs).then(() => undefined);
  }

  /** Jump every running animation to its end (used by Skip). */
  finishAll() {
    for (const a of Array.from(this.active)) {
      try {
        if (typeof a.progress === 'function') a.progress(1);
        else a.finish();
      } catch (_) {
        /* already finished */
      }
    }
  }
}
