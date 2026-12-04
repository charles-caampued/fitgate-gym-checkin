import fs from 'node:fs';
import path from 'node:path';
import brand from '../config/brand.js';
import config from '../config/index.js';
import { formatPeso } from '../utils/money.js';
import { formatManilaDate, formatManilaDateTime } from '../utils/time.js';
import { getSceneMedia } from '../services/mediaService.js';

// Only reference vendor files that "npm run build" actually produced (scripts/build.js runs after every npm install).
const vendorExists = (rel) => fs.existsSync(path.join(config.paths.public, 'vendor', rel));
const VENDOR = {
  gsap: vendorExists('gsap/gsap.min.js'),
  scrollTrigger: vendorExists('gsap/ScrollTrigger.min.js'),
  css: fs.existsSync(path.join(config.paths.public, 'css', 'app.css')),
  fonts: vendorExists('fonts/archivo-latin-wght.woff2'),
  chart: vendorExists('chart/chart.umd.js'),
  scanner: vendorExists('html5-qrcode/html5-qrcode.min.js'),
};

// Changes on every deploy/restart so browsers fetch fresh CSS/JS.
const ASSET_VERSION = process.env.RENDER_GIT_COMMIT
  ? process.env.RENDER_GIT_COMMIT.slice(0, 8)
  : Date.now().toString(36);

/** Values every template can rely on. */
function templateLocals(req, res, next) {
  res.locals.brand = brand;
  res.locals.demoMode = config.demoMode;
  res.locals.currentPath = req.path;
  res.locals.assetVersion = ASSET_VERSION;
  res.locals.year = new Date().getFullYear();
  res.locals.pageTitle = brand.name;
  res.locals.bodyClass = '';
  res.locals.vendor = VENDOR;
  const { scenes, stills } = getSceneMedia();
  res.locals.scenes = scenes;
  res.locals.stills = stills;
  res.locals.currentUser = null;
  res.locals.flashes = [];
  res.locals.csrfToken = () => '';
  res.locals.fmt = {
    peso: (c) => (Number.isInteger(c) ? formatPeso(c) : '—'),
    date: (iso) => (iso ? formatManilaDate(iso) : '—'),
    dateTime: (iso) => (iso ? formatManilaDateTime(iso) : '—'),
    // +639171234567 -> 0917 123 4567
    phone: (p) => (p && /^\+639\d{9}$/.test(p) ? `0${p.slice(3, 6)} ${p.slice(6, 9)} ${p.slice(9)}` : p || '—'),
  };
  next();
}

export { templateLocals };
