/**
 * Copy browser libraries and fonts from node_modules into public/vendor so the
 * site serves everything from its own origin (strict CSP, works offline, no CDN).
 * Runs as part of scripts/build.js (postinstall / npm run build).
 */
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const nm = (...p) => path.join(root, 'node_modules', ...p);
const out = (...p) => path.join(root, 'public', 'vendor', ...p);

function copy(from, to, { required = true } = {}) {
  if (!fs.existsSync(from)) {
    const msg = `missing ${path.relative(root, from)}`;
    if (required) throw new Error(`${msg} — run "npm install" first.`);
    console.warn(`  ! ${msg} (skipped, a fallback will be used)`);
    return false;
  }
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
  console.log(`  ${path.relative(root, to)}`);
  return true;
}

/** Fontsource file names include the subset; find the latin variable file. */
function findFont(pkg, pattern) {
  const dir = nm('@fontsource-variable', pkg, 'files');
  if (!fs.existsSync(dir)) return null;
  const hit = fs.readdirSync(dir).find((f) => pattern.test(f));
  return hit ? path.join(dir, hit) : null;
}

console.log('Copying vendor assets:');
copy(nm('gsap', 'dist', 'gsap.min.js'), out('gsap', 'gsap.min.js'));
copy(nm('gsap', 'dist', 'ScrollTrigger.min.js'), out('gsap', 'ScrollTrigger.min.js'));

// Charts (Chart.js v4 UMD build) and the QR camera scanner. Optional: pages fall back
// to data tables / typed member IDs when these are missing.
const firstExisting = (paths) => paths.map((p) => nm(...p)).find((p) => fs.existsSync(p));
const chartFile = firstExisting([['chart.js', 'dist', 'chart.umd.js'], ['chart.js', 'dist', 'chart.umd.min.js']]);
if (chartFile) copy(chartFile, out('chart', 'chart.umd.js'));
else console.warn('  ! chart.js UMD build not found (charts will show as tables)');
const scannerFile = firstExisting([['html5-qrcode', 'html5-qrcode.min.js'], ['html5-qrcode', 'dist', 'html5-qrcode.min.js']]);
if (scannerFile) copy(scannerFile, out('html5-qrcode', 'html5-qrcode.min.js'));
else console.warn('  ! html5-qrcode not found (desk can still type member IDs)');

const fonts = [
  ['archivo', /^archivo-latin-wght-normal\.woff2$/, 'archivo-latin-wght.woff2'],
  ['archivo', /^archivo-latin-wght-italic\.woff2$/, 'archivo-latin-wght-italic.woff2'],
  ['big-shoulders-display', /^big-shoulders-display-latin-wght-normal\.woff2$/, 'big-shoulders-display-latin-wght.woff2'],
];
for (const [pkg, pattern, name] of fonts) {
  const file = findFont(pkg, pattern);
  if (file) copy(file, out('fonts', name));
  else console.warn(`  ! font ${name} not found in @fontsource-variable/${pkg} (system font fallback will be used)`);
}
console.log('Done.');
