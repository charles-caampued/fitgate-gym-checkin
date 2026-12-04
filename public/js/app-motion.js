/**
 * In-app motion (progressive: every number and bar is already correct in the HTML).
 * - Figures count up from zero once, when the page opens.
 * - Capacity meters fill to their value.
 * - The still 3D render behind the page heading fades as you scroll down to the work.
 * Reduced motion: figures and meters are set at once and the scene stays still.
 */
const COUNT_MS = 1100;
const easeOut = (t) => 1 - (1 - t) ** 4;

function countUp(el, delay) {
  const text = el.textContent.trim();
  const match = text.match(/^([^\d-]*)(-?[\d,]+(?:\.\d+)?)(.*)$/);
  if (!match) return;
  const [, prefix, numText, suffix] = match;
  const target = Number(numText.replace(/,/g, ''));
  if (!Number.isFinite(target) || target === 0) return;
  const decimals = (numText.split('.')[1] || '').length;
  const format = (n) =>
    prefix + n.toLocaleString('en-PH', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) + suffix;
  el.textContent = format(0);
  const start = performance.now() + delay;
  const tick = (now) => {
    const t = Math.min(1, Math.max(0, (now - start) / COUNT_MS));
    el.textContent = format(target * easeOut(t));
    if (t < 1) requestAnimationFrame(tick);
    else el.textContent = text; // exact server text at the end
  };
  requestAnimationFrame(tick);
}

export function initAppMotion({ reduced = false } = {}) {
  const meters = document.querySelectorAll('.meter__fill[data-fill]');
  if (reduced) {
    meters.forEach((m) => m.style.setProperty('--fill', `${m.dataset.fill}%`));
    return;
  }

  document.querySelectorAll('.stat__value, .summary__big, [data-count]').forEach((el, i) => countUp(el, 140 + i * 60));
  requestAnimationFrame(() =>
    requestAnimationFrame(() => meters.forEach((m) => m.style.setProperty('--fill', `${m.dataset.fill}%`))),
  );

  const scene = document.querySelector('.app-scene');
  if (scene) {
    let frame = 0;
    const update = () => {
      frame = 0;
      const y = Math.min(window.scrollY, 400);
      scene.style.setProperty('opacity', String(0.72 * (1 - y / 400)));
    };
    window.addEventListener('scroll', () => {
      if (!frame) frame = requestAnimationFrame(update);
    }, { passive: true });
  }
}
