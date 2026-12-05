import * as authService from '../services/authService.js';
import * as memberService from '../services/memberService.js';
import { signIn } from './authController.js';

function publicUser(u) {
  return { id: u.id, role: u.role, email: u.email, fullName: u.full_name, mustChangePassword: Boolean(u.must_change_password) };
}

/** GET /api/auth/csrf — token for API clients (send it back as X-CSRF-Token). */
function csrf(req, res) {
  res.set('Cache-Control', 'no-store').json({ data: { csrfToken: req.csrfToken() } });
}

async function register(req, res) {
  const { userId, claimed } = await authService.registerMember(req.body);
  await signIn(req, userId);
  const { member } = memberService.detail(userId);
  res.status(claimed ? 200 : 201).json({ data: { member, claimed } });
}

async function login(req, res) {
  const user = await authService.login(req.body);
  await signIn(req, user.id);
  res.json({ data: { user: publicUser(user) } });
}

function logout(req, res, next) {
  req.session.destroy((err) => {
    if (err) return next(err);
    res.clearCookie('fitgate.sid');
    return res.status(204).end();
  });
}

function me(req, res) {
  res.json({ data: { user: publicUser(req.user) } });
}

async function changePassword(req, res) {
  await authService.changePassword(req.user.id, req.body);
  res.status(204).end();
}

export { csrf, register, login, logout, me, changePassword };
