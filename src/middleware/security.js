import helmet from 'helmet';
import config from '../config/index.js';

/**
 * Security headers. The CSP allows only same-origin scripts, styles, fonts and media:
 * every library (GSAP, fonts) is served locally from /vendor, and templates contain
 * no inline <script> or style="" attributes. Animation libraries set styles through the
 * CSSOM (element.style), which CSP does not block, so no 'unsafe-inline' is needed.
 *
 * Stage 3 note: Xendit's GCash checkout is reached by a server redirect after a POST.
 * Chrome applies form-action to such redirects, so the provider origin will be added
 * to formAction then (from official docs), not guessed now.
 */
const PERMISSIONS = 'camera=(self), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()';

function securityHeaders() {
  const h = helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'"],
        imgSrc: ["'self'", 'data:'],
        mediaSrc: ["'self'"],
        fontSrc: ["'self'"],
        connectSrc: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        ...(config.isProduction ? { upgradeInsecureRequests: [] } : {}),
      },
    },
    crossOriginEmbedderPolicy: false,
    // HSTS only makes sense behind HTTPS (Render). Never send it from localhost.
    strictTransportSecurity: config.isProduction ? undefined : false,
  });
  // Camera only for this site (desk QR scanner); everything else off.
  return (req, res, next) => {
    res.setHeader('Permissions-Policy', PERMISSIONS);
    h(req, res, next);
  };
}

export { securityHeaders };
