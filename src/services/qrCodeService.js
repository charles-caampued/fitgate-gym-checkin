/**
 * Member-card QR images through goQR (https://goqr.me/api/, free, no API key).
 *
 * - Called from the server only. The QR content is the member's opaque check-in token, so it is
 *   sent in a POST body (not in the URL, which proxies and logs could keep). goQR states it logs
 *   IP and referrer but not QR contents.
 * - We ask for a PNG and embed it as a data: URI, so no third-party markup ever reaches our pages.
 * - Timeout (AbortSignal.timeout), status and content-type checks; on any failure the local
 *   `qrcode` package draws the same code, so a goQR outage never breaks the member card.
 * - Easy to scan: error correction M (about 15% of the code can be damaged and still read), which
 *   copes with glare and blur when a phone screen is held up to a webcam. L was tried in PR #5 and
 *   failed with a laptop webcam at the defense, so M stays. The quiet zone is the 4 modules the
 *   QR standard asks for.
 * - Cache: a token's image never changes (rotating the QR creates a new token), so successful
 *   goQR images are kept in memory to stay well inside the free service's fair use.
 */
import QRCode from 'qrcode';
import config from '../config/index.js';

const MAX_CACHE = 500;
const cache = new Map();

class ExternalApiError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ExternalApiError';
  }
}

/** Ask goQR for a PNG of `text`. Resolves with a data: URI; rejects with ExternalApiError. */
async function fetchFromGoQr(text) {
  const body = new URLSearchParams({
    data: text,
    size: '320x320',
    format: 'png',
    ecc: 'M',
    qzone: '4',
    color: '9-9-9',
    bgcolor: '255-255-255',
  });
  let res;
  try {
    res = await fetch(config.externalApis.goqrUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'FitGate/1.0 (ELEC3 student project)' },
      body,
      signal: AbortSignal.timeout(config.externalApis.timeoutMs),
    });
  } catch (err) {
    throw new ExternalApiError(err.name === 'TimeoutError' ? 'goQR timed out' : 'goQR could not be reached');
  }
  if (!res.ok) throw new ExternalApiError(`goQR returned ${res.status}`);
  const type = res.headers.get('content-type') || '';
  if (!type.startsWith('image/png')) throw new ExternalApiError(`goQR returned ${type || 'no content type'}, not a PNG`);
  const bytes = Buffer.from(await res.arrayBuffer());
  if (bytes.length === 0 || bytes.length > 300_000) throw new ExternalApiError('goQR returned an unexpected image size');
  return `data:image/png;base64,${bytes.toString('base64')}`;
}

/** Draw the code locally with the qrcode package (no network). */
function drawLocally(text) {
  return QRCode.toDataURL(text, { errorCorrectionLevel: 'M', margin: 4, width: 320, color: { dark: '#090909', light: '#ffffff' } });
}

/**
 * QR image for `text`: { src: data URI, source: 'goqr' | 'local', cached: boolean }.
 * Never rejects because of goQR: failures fall back to the local generator.
 */
async function qrImageFor(text) {
  if (typeof text !== 'string' || text.length === 0 || text.length > 900) throw new TypeError('QR text must be 1 to 900 characters.');
  if (config.externalApis.qrProvider === 'goqr') {
    if (cache.has(text)) return { src: cache.get(text), source: 'goqr', cached: true };
    try {
      const src = await fetchFromGoQr(text);
      if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value);
      cache.set(text, src);
      return { src, source: 'goqr', cached: false };
    } catch (err) {
      console.warn(`[fitgate] ${err.message}; drawing the QR code locally instead.`);
    }
  }
  return { src: await drawLocally(text), source: 'local', cached: false };
}

function clearCache() {
  cache.clear();
}

export { qrImageFor, fetchFromGoQr, clearCache, ExternalApiError };
