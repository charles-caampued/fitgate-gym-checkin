import * as publicService from '../services/publicService.js';
import * as mediaService from '../services/mediaService.js';

function home(req, res) {
  const vm = publicService.getLandingViewModel();
  res.render('public/home', {
    ...vm,
    hero: mediaService.getHeroMedia(),
    pageTitle: `${res.locals.brand.name} — ${vm.gym.tagline}`,
    bodyClass: 'page-home',
  });
}

export { home };
