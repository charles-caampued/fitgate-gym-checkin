/**
 * Dashboard enhancements (progressive; every page works without this file).
 */
import { initSceneMedia } from './scenes.js';
import { initAppMotion } from './app-motion.js';
import { initMemberSearch } from './member-search.js';
import { registerServiceWorker } from './pwa.js';

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
initSceneMedia({ reduced: reducedMotion });
initAppMotion({ reduced: reducedMotion });
initMemberSearch();

// Focus the first invalid field after a failed form submit.
const invalid = document.querySelector('[aria-invalid="true"]');
if (invalid) invalid.focus();

// Receipt print button (no inline onclick, CSP-friendly).
document.querySelectorAll('[data-print]').forEach((b) => b.addEventListener('click', () => window.print()));

// Confirmation for irreversible forms (delete member, cancel payment). Without JS the
// server-side rules still apply; this only adds a second chance to back out.
document.querySelectorAll('form[data-confirm]').forEach((form) => {
  form.addEventListener('submit', (event) => {
    if (!window.confirm(form.dataset.confirm)) event.preventDefault();
  });
});

// Chart image from QuickChart (Reports): show a loading line, then the image or a friendly error.
document.querySelectorAll('[data-chart-image]').forEach((figure) => {
  const img = figure.querySelector('img');
  const status = figure.querySelector('[data-chart-status]');
  const show = (text) => {
    status.textContent = text;
    status.hidden = !text;
  };
  const load = () => {
    show('Loading the chart image…');
    img.hidden = true;
    img.src = `${figure.dataset.src}&t=${Date.now()}`;
  };
  img.addEventListener('load', () => {
    img.hidden = false;
    show('');
  });
  img.addEventListener('error', () => {
    show('The chart image service (QuickChart) is not available right now. The CSV downloads above still work; try again in a minute.');
  });
  figure.querySelector('[data-chart-load]')?.addEventListener('click', load);
});

// Member card: tilts in 3D toward the pointer, with a moving highlight (pointer devices only).
document.querySelectorAll('[data-tilt]').forEach((card) => {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  const MAX = 9; // degrees
  let frame = 0;
  const reset = () => {
    card.style.transform = '';
    card.style.setProperty('--glare-x', '50%');
    card.style.setProperty('--glare-y', '0%');
    card.classList.remove('is-tilting');
  };
  card.addEventListener('pointermove', (e) => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const r = card.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width; // 0..1
      const y = (e.clientY - r.top) / r.height;
      card.classList.add('is-tilting');
      card.style.transform = `perspective(900px) rotateX(${((0.5 - y) * MAX * 2).toFixed(2)}deg) rotateY(${((x - 0.5) * MAX * 2).toFixed(2)}deg)`;
      card.style.setProperty('--glare-x', `${(x * 100).toFixed(1)}%`);
      card.style.setProperty('--glare-y', `${(y * 100).toFixed(1)}%`);
    });
  });
  card.addEventListener('pointerleave', reset);
});

// Page-specific modules, loaded only where needed. Wait for deferred vendor scripts first.
window.addEventListener('DOMContentLoaded', async () => {
  if (document.querySelector('[data-scanner]')) (await import('./scanner.js')).initScanner();
  if (document.getElementById('chart-data')) (await import('./charts.js')).initCharts();
});
registerServiceWorker();
