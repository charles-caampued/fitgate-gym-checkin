/** One-time messages that survive a redirect (Post/Redirect/Get). */
function flash(req, res, next) {
  req.flash = (type, message) => {
    if (!req.session) return;
    req.session.flash = req.session.flash || [];
    req.session.flash.push({ type, message });
  };
  res.locals.flashes = (req.session && req.session.flash) || [];
  if (req.session && req.session.flash) delete req.session.flash;
  next();
}

export { flash };
