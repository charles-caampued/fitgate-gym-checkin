import fs from 'node:fs';
import path from 'node:path';
import config from '../config/index.js';
import media from '../config/media.js';

let cached = null;

function exists(relative, publicDir) {
  return fs.existsSync(path.join(publicDir, relative));
}

/** Versioned by file time, so a re-rendered clip is never served from a week-old cache. */
function url(relative, publicDir = config.paths.public) {
  try {
    const v = Math.round(fs.statSync(path.join(publicDir, relative)).mtimeMs).toString(36);
    return `/${relative}?v=${v}`;
  } catch (_) {
    return `/${relative}`;
  }
}

/**
 * Describe which hero assets are actually available.
 * mode 'video'       : all three clips present
 * mode 'placeholder' : built-in CSS/SVG scene (clearly labelled in the UI handoff)
 */
function getHeroMedia({ publicDir = config.paths.public } = {}) {
  const useCache = config.isProduction && publicDir === config.paths.public;
  if (cached && useCache) return cached;

  const videos = Object.fromEntries(
    Object.entries(media.videos).map(([key, v]) => [key, exists(v.file, publicDir) ? { src: url(v.file, publicDir), loop: v.loop } : null]),
  );
  const posters = Object.fromEntries(
    Object.entries(media.posters).map(([key, file]) => [key, exists(file, publicDir) ? url(file, publicDir) : null]),
  );
  const hasAllVideos = Boolean(videos.idle && videos.transition && videos.reveal);

  const result = {
    mode: hasAllVideos ? 'video' : 'placeholder',
    videos,
    posters,
    transitionTimeoutMs: media.transitionTimeoutSeconds * 1000,
  };
  if (useCache) cached = result;
  return result;
}

let cachedScenes = null;

/**
 * Site-wide scenes and stills that exist on disk, with versioned URLs:
 * { scenes: { authLogin: { video, poster, posterEnd, loop } | null, ... }, stills: { plate: url | null, ... } }.
 * A scene needs at least its poster; without the video it is shown as a still image.
 */
function getSceneMedia({ publicDir = config.paths.public } = {}) {
  const useCache = config.isProduction && publicDir === config.paths.public;
  if (cachedScenes && useCache) return cachedScenes;
  const has = (f) => Boolean(f) && exists(f, publicDir);
  // A scene may list several versions, best first: the first whose poster exists is used
  // (for example a filmed clip, falling back to the rendered one).
  const pick = (entry) => (Array.isArray(entry) ? entry : [entry]).find((sc) => has(sc.poster)) || null;
  const scenes = Object.fromEntries(
    Object.entries(media.scenes).map(([key, entry]) => {
      const sc = pick(entry);
      return [
        key,
        sc
          ? {
              video: has(sc.video) ? url(sc.video, publicDir) : null,
              poster: url(sc.poster, publicDir),
              posterEnd: has(sc.posterEnd) ? url(sc.posterEnd, publicDir) : null,
              loop: sc.loop !== false,
            }
          : null,
      ];
    }),
  );
  const stills = Object.fromEntries(Object.entries(media.stills).map(([key, f]) => [key, has(f) ? url(f, publicDir) : null]));
  const result = { scenes, stills };
  if (useCache) cachedScenes = result;
  return result;
}

function resetCache() {
  cached = null;
  cachedScenes = null;
}

export { getHeroMedia, getSceneMedia, resetCache };
