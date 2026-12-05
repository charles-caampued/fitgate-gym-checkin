/**
 * Hero media contract. See docs/ASSET_MANIFEST.md for specs.
 * The site only references a file if it exists on disk; otherwise the
 * built-in placeholder scene is used, so there are never broken requests.
 */
export default {
  videos: {
    idle: { file: 'videos/hero-idle.mp4', loop: true },
    transition: { file: 'videos/hero-transition.mp4', loop: false },
    reveal: { file: 'videos/hero-reveal.mp4', loop: true },
  },
  posters: {
    opening: 'images/hero-opening.webp',
    reveal: 'images/hero-reveal.webp',
  },
  // Seconds. If the transition clip has not ended by then, the state machine moves on anyway.
  transitionTimeoutSeconds: 8,

  // Site-wide 3D scenes, rendered from the same scene as the hero (tools/hero-render/shots.js).
  // loop: false plays once and stays on the last frame (posterEnd is shown with reduced motion).
  scenes: {
    // Login: the filmed athlete clip (made with Creative Claw, see ASSET_MANIFEST) when present,
    // otherwise the rendered barbell loop.
    authLogin: [
      { video: 'videos/athlete-login.mp4', poster: 'images/athlete-login.jpg', loop: true },
      { video: 'videos/auth-login.mp4', poster: 'images/auth-login.webp', loop: true },
    ],
    // Join: the athlete chalks up and sets up over the bar, ending on the login clip's first frame.
    authJoin: [
      { video: 'videos/athlete-join.mp4', poster: 'images/athlete-join-start.jpg', posterEnd: 'images/athlete-login.jpg', loop: false },
      { video: 'videos/auth-join.mp4', poster: 'images/auth-join-start.webp', posterEnd: 'images/auth-join.webp', loop: false },
    ],
    // Moving backdrops behind the in-app page headings: other equipment from the same gym,
    // slow camera moves with motion blur and no fine repeating detail (tools/hero-render).
    // The older stills stay as fallbacks.
    appKettlebells: [
      { video: 'videos/app-kettlebells.mp4', poster: 'images/app-kettlebells.webp', loop: true },
      { poster: 'images/home-crowd.webp' },
    ],
    appBench: [
      { video: 'videos/app-bench.mp4', poster: 'images/app-bench.webp', loop: true },
      { poster: 'images/home-plans.webp' },
    ],
    appDumbbells: [
      { video: 'videos/app-dumbbells-wide.mp4', poster: 'images/app-dumbbells-wide.webp', loop: true },
      { poster: 'images/home-faq.webp' },
    ],
  },
  // Still renders used inside the app (check-in success, empty states).
  stills: {
    plate: 'images/app-plate.webp',
    dumbbells: 'images/app-dumbbells.webp',
    stack: 'images/app-stack.webp',
  },
};
