/** Report which hero media files exist and which mode the landing page will use. */
import { getHeroMedia } from '../src/services/mediaService.js';
import media from '../src/config/media.js';

const hero = getHeroMedia();
console.log(`Hero mode: ${hero.mode.toUpperCase()}`);
for (const [key, v] of Object.entries(media.videos)) {
  console.log(`  ${hero.videos[key] ? 'found  ' : 'missing'}  public/${v.file}`);
}
for (const [key, file] of Object.entries(media.posters)) {
  console.log(`  ${hero.posters[key] ? 'found  ' : 'missing'}  public/${file}`);
}
if (hero.mode !== 'video') {
  console.log('\nAll three videos are needed for video mode. Until then the built-in placeholder scene is shown.');
  console.log('See docs/ASSET_MANIFEST.md for sizes, durations and compression settings.');
}
