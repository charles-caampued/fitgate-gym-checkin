/**
 * Rendered 3D scenes outside the hero (login, join, home sections).
 *
 * - Videos have preload="none" and no src in the HTML: the real file is attached only when the
 *   scene comes within 200 px of the viewport, so the page does not download clips nobody sees.
 * - Plays while visible, pauses when scrolled away (saves battery and CPU).
 * - data-play-once clips (Join) play a single time and stay on their last frame.
 * - Reduced motion: no video at all; the poster (or the end frame) stays as a still image.
 * - Home sections get a gentle scroll parallax with GSAP ScrollTrigger when it is available.
 */
export function initSceneMedia({ reduced = false } = {}) {
  const items = [...document.querySelectorAll('[data-scene-media]')];
  if (items.length === 0) return;

  const videoOf = (el) => el.querySelector('video');

  if (reduced) {
    items.forEach((el) => {
      const v = videoOf(el);
      if (v && v.dataset.posterEnd) v.poster = v.dataset.posterEnd;
    });
    return;
  }

  const play = (v) => {
    const p = v.play();
    if (p && typeof p.catch === 'function') p.catch(() => {}); // autoplay refused: the poster stays
  };

  const observer =
    'IntersectionObserver' in window
      ? new IntersectionObserver(
          (entries) => {
            entries.forEach((entry) => {
              const el = entry.target;
              const v = videoOf(el);
              if (!v) return;
              if (entry.isIntersecting) {
                if (!v.getAttribute('src') && v.dataset.src) v.src = v.dataset.src;
                if (!(el.hasAttribute('data-play-once') && v.dataset.played)) play(v);
              } else if (!v.paused) {
                v.pause();
              }
            });
          },
          { rootMargin: '200px 0px', threshold: 0.1 },
        )
      : null;

  items.forEach((el) => {
    const v = videoOf(el);
    if (!v) return;
    v.muted = true; // required for autoplay on phones
    if (el.hasAttribute('data-play-once')) {
      v.addEventListener('ended', () => {
        v.dataset.played = '1';
      });
    }
    if (observer) observer.observe(el);
    else {
      v.src = v.dataset.src;
      play(v);
    }
  });

  // Scroll parallax for the home-page bands (not the login/join panels, which fill the screen).
  const g = window.gsap;
  const ST = window.ScrollTrigger;
  if (!g || !ST) return;
  g.registerPlugin(ST);
  items
    .filter((el) => !el.closest('.auth'))
    .forEach((el) => {
      const media = el.querySelector('.scene-media__video');
      if (!media) return;
      g.fromTo(
        media,
        { yPercent: -5, scale: 1.12 },
        { yPercent: 5, scale: 1.02, ease: 'none', scrollTrigger: { trigger: el, start: 'top bottom', end: 'bottom top', scrub: true } },
      );
    });
}
