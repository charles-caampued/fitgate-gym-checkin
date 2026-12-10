/**
 * Site-wide behaviour (ES module, loaded after the optional GSAP vendor scripts).
 * Everything here is progressive enhancement: pages work without it.
 */
import { initHero } from './hero.js';
import { prefersReducedMotion } from './motion.js';
import { initSceneMedia } from './scenes.js';
import { registerServiceWorker } from './pwa.js';

const reduced = prefersReducedMotion();

/* ------------------------------------------------ header: transparent over hero, solid after */
function initHeader() {
  const header = document.querySelector('[data-site-header]');
  if (!header) return;
  const hero = document.querySelector('[data-hero]');
  if (!hero) {
    header.classList.add('is-solid');
    return;
  }
  // Solid once the hero has scrolled away under the header.
  const onScroll = () => {
    if (window.scrollY > hero.offsetHeight - header.offsetHeight) header.classList.add('is-solid');
    else header.classList.remove('is-solid');
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
}

/* ------------------------------------------------ mobile navigation */
function initNav() {
  const toggle = document.querySelector('[data-nav-toggle]');
  const nav = document.querySelector('[data-site-nav]');
  if (!toggle || !nav) return;
  const setOpen = (open) => {
    toggle.setAttribute('aria-expanded', String(open));
    nav.classList.toggle('is-open', open);
  };
  toggle.addEventListener('click', () => setOpen(toggle.getAttribute('aria-expanded') !== 'true'));
  nav.addEventListener('click', (e) => {
    if (e.target.closest('a')) setOpen(false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') {
      setOpen(false);
      toggle.focus();
    }
  });
  window.matchMedia('(min-width: 861px)').addEventListener?.('change', () => setOpen(false));
}

/* ------------------------------------------------ live crowd (aggregate count only) */
function renderCrowd(data) {
  document.querySelectorAll('[data-crowd-inside]').forEach((el) => {
    el.textContent = String(data.inside);
  });
  document.querySelectorAll('[data-crowd-label]').forEach((el) => {
    el.textContent = data.label.toLowerCase();
  });
  const full = document.querySelector('[data-crowd-label-full]');
  if (full) full.textContent = data.open ? data.label : 'Closed';
  const meter = document.querySelector('[data-meter]');
  if (meter) {
    meter.dataset.level = data.level;
    meter.dataset.percent = String(data.percent);
    meter.setAttribute('aria-valuenow', String(data.inside));
  }
  const meta = document.querySelector('[data-crowd-meta]');
  if (meta && data.open) meta.textContent = `${data.available} places free. Updates every minute.`;
  paintMeter();
}

function paintMeter() {
  const meter = document.querySelector('[data-meter]');
  const fill = document.querySelector('[data-meter-fill]');
  if (meter && fill) fill.style.transform = `scaleX(${Math.min(Number(meter.dataset.percent) || 0, 100) / 100})`;
}

function initCrowd() {
  if (!document.querySelector('[data-crowd]')) return;
  paintMeter();
  const refresh = async () => {
    if (document.hidden) return;
    try {
      const res = await fetch('/api/public/crowd', { headers: { Accept: 'application/json' } });
      if (!res.ok) return;
      const { data } = await res.json();
      if (data) renderCrowd(data);
    } catch (_) {
      /* offline or server asleep: keep the last value */
    }
  };
  setInterval(refresh, 60_000);
  document.addEventListener('visibilitychange', refresh);
}

/* ------------------------------------------------ section headings: one restrained reveal */
function initScrollReveals() {
  const g = window.gsap;
  const ST = window.ScrollTrigger;
  const targets = document.querySelectorAll('[data-reveal]');
  if (!g || !ST || reduced || targets.length === 0) return; // content stays visible
  g.registerPlugin(ST);
  document.documentElement.classList.add('js-motion');
  ST.batch(targets, {
    start: 'top 88%',
    once: true,
    onEnter: (batch) => g.to(batch, { opacity: 1, y: 0, duration: 0.9, ease: 'expo.out', stagger: 0.08 }),
  });
  // Anything already on screen (e.g. after a #plans jump) is revealed straight away.
  ST.refresh();
}

initHeader();
initNav();
initCrowd();
initScrollReveals();
initHero(document.querySelector('[data-hero]'));
initSceneMedia({ reduced });
registerServiceWorker();
