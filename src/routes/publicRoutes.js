import express from 'express';
import * as controller from '../controllers/publicController.js';
import * as auth from '../controllers/authController.js';
import { requireAuth } from '../middleware/auth.js';
import asyncHandler from '../utils/asyncHandler.js';

/** Public pages plus log in / register / log out. `limiter` guards credential posts. */
function publicRoutes({ limiter }) {
  const router = express.Router();
  router.get('/', controller.home);
  router.get('/plans', (req, res) => res.redirect(302, '/#plans'));

  router.get('/login', auth.showLogin);
  router.post('/login', limiter, asyncHandler(auth.login));
  router.get('/register', auth.showRegister);
  router.post('/register', limiter, asyncHandler(auth.register));
  router.post('/logout', auth.logout);

  router.get('/dashboard', requireAuth, auth.dashboard);
  router.get('/account/password', requireAuth, auth.showPassword);
  router.post('/account/password', requireAuth, limiter, asyncHandler(auth.changePassword));
  return router;
}

export default publicRoutes;
