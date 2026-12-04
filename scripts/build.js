/**
 * Build the browser assets: copy vendor libraries/fonts into public/vendor, then compile
 * Tailwind into public/css/app.css. Runs automatically after `npm install` (postinstall),
 * so `npm start` (whose prestart is `npm install`) always serves built assets.
 *
 * Tailwind is a devDependency. On a production install (devDependencies omitted) the CSS
 * step is skipped when app.css already exists from the build step; if it does not exist,
 * the pages fall back to public/css/input.css (see views/partials/head.ejs).
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const root = path.resolve(import.meta.dirname, '..');
const run = (args) => spawnSync(process.execPath, args, { cwd: root, stdio: 'inherit' });

const vendor = run([path.join('scripts', 'copy-vendor.js')]);
if (vendor.status !== 0) process.exit(vendor.status ?? 1);

const tailwindCli = path.join(root, 'node_modules', 'tailwindcss', 'lib', 'cli.js');
const cssOut = path.join(root, 'public', 'css', 'app.css');
if (fs.existsSync(tailwindCli)) {
  const css = run([tailwindCli, '-i', './public/css/input.css', '-o', './public/css/app.css', '--minify']);
  if (css.status !== 0) process.exit(css.status ?? 1);
} else if (fs.existsSync(cssOut)) {
  console.log('Tailwind not installed (production install): keeping the existing public/css/app.css.');
} else {
  console.warn('Tailwind not installed and no app.css yet: pages will use public/css/input.css.');
}
