/**
 * Front-desk QR scanner. Progressive enhancement over the typed-ID form:
 * shown only when the html5-qrcode library and a camera API are available.
 * Camera access needs HTTPS (or localhost); the manual form always works.
 * Results are built with textContent (no HTML injection from API data).
 */
const REPEAT_MS = 4000; // ignore the same code held in front of the camera

// Scanning, tuned for a phone screen held up to a laptop webcam or a phone camera:
// - QR only, and the browser's own BarcodeDetector where it exists (Chrome, Android): faster and
//   more forgiving of blur and glare than the JavaScript decoder.
// - A sharper picture (up to 1280x720) with continuous focus where the camera supports it.
// - A scan square that grows with the video (70% of its short side) instead of a fixed 240px,
//   so the code does not have to be lined up exactly.
const SCANNER_OPTIONS = {
  verbose: false,
  formatsToSupport: window.Html5QrcodeSupportedFormats ? [window.Html5QrcodeSupportedFormats.QR_CODE] : undefined,
  experimentalFeatures: { useBarCodeDetectorIfSupported: true },
};

function scanConfig() {
  return {
    fps: 15,
    qrbox: (w, h) => {
      const side = Math.max(160, Math.floor(Math.min(w, h) * 0.7));
      return { width: side, height: side };
    },
    videoConstraints: {
      facingMode: 'environment',
      width: { ideal: 1280 },
      height: { ideal: 720 },
      advanced: [{ focusMode: 'continuous' }],
    },
  };
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function showResult(box, { ok, title, lines = [], member, action }) {
  box.replaceChildren();
  const card = el('div', `result__card ${ok ? 'result__card--ok' : 'result__card--bad'}`);
  card.setAttribute('role', ok ? 'status' : 'alert');
  // a rendered plate drops in on a successful check-in (decorative)
  if (ok && box.dataset.plateSrc && /^Checked in/.test(title)) {
    const plate = el('img', 'result__plate');
    plate.src = box.dataset.plateSrc;
    plate.alt = '';
    plate.width = 160;
    plate.height = 120;
    card.append(plate);
  }
  if (member) card.append(el('span', 'result__avatar', member.initials));
  const body = el('div');
  body.append(el('p', 'result__title', title));
  lines.forEach((l) => body.append(el('p', 'result__meta', l)));
  if (action) body.append(action);
  card.append(body);
  box.append(card);
}

function updateOccupancy(o) {
  if (!o) return;
  const n = document.querySelector('[data-occ-inside]');
  const l = document.querySelector('[data-occ-label]');
  if (n) n.textContent = String(o.inside);
  if (l) l.textContent = o.label;
}

export function initScanner() {
  const root = document.querySelector('[data-scanner]');
  if (!root || !window.Html5Qrcode || !navigator.mediaDevices) return;
  root.hidden = false;

  const csrf = document.querySelector('[data-csrf]')?.dataset.csrf || '';
  const box = document.querySelector('[data-result]');
  const startBtn = root.querySelector('[data-scan-start]');
  const stopBtn = root.querySelector('[data-scan-stop]');
  const outToggle = root.querySelector('[data-scan-out]');
  const hint = root.querySelector('[data-scan-hint]');
  const codeInput = document.querySelector('[data-manual-form] input[name="code"]');

  // After a scan, put the member's ID in the typed form too, so Check in / Check out
  // there works on the same person without typing.
  function fillMemberId(member) {
    if (codeInput && member && member.memberCode) codeInput.value = member.memberCode;
  }
  let scanner = null;
  let busy = false;
  let last = { text: '', at: 0 };

  async function send(token, override = false) {
    const checkOut = outToggle.checked;
    const res = await fetch(`/api/attendance/${checkOut ? 'check-out' : 'check-in'}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf, Accept: 'application/json' },
      body: JSON.stringify({ token, override }),
      credentials: 'same-origin',
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok) {
      const d = body.data;
      updateOccupancy(d.occupancy);
      fillMemberId(d.member);
      showResult(box, {
        ok: true,
        member: d.member,
        title: `${checkOut ? 'Checked out' : 'Checked in'}: ${d.member.fullName}`,
        lines: [d.member.memberCode, checkOut ? '' : `${d.daysLeft} day${d.daysLeft === 1 ? '' : 's'} left`].filter(Boolean),
      });
      if (navigator.vibrate) navigator.vibrate(60);
      return;
    }
    const err = body.error || { message: 'Something went wrong. Type the member ID instead.' };
    const member = err.details && err.details.member;
    fillMemberId(member);
    let action;
    if (err.code === 'capacity_confirm') {
      action = el('button', 'btn btn--volt btn--small', 'Let them in over capacity');
      action.type = 'button';
      action.addEventListener('click', () => send(token, true), { once: true });
    }
    showResult(box, { ok: false, member, title: member ? member.fullName : 'Not accepted', lines: [err.message], action });
  }

  async function onScan(text) {
    const now = Date.now();
    if (busy || (text === last.text && now - last.at < REPEAT_MS)) return;
    busy = true;
    last = { text, at: now };
    try {
      await send(text);
    } catch (_) {
      showResult(box, { ok: false, title: 'No connection', lines: ['Check the network, or type the member ID below.'] });
    } finally {
      setTimeout(() => {
        busy = false;
      }, 1200);
    }
  }

  startBtn.addEventListener('click', async () => {
    try {
      scanner = scanner || new window.Html5Qrcode('qr-reader', SCANNER_OPTIONS);
      try {
        await scanner.start({ facingMode: 'environment' }, scanConfig(), onScan, () => {});
      } catch (_) {
        // Some webcams refuse the sharper settings; fall back to the camera's defaults.
        const { videoConstraints, ...basic } = scanConfig();
        await scanner.start({ facingMode: 'environment' }, basic, onScan, () => {});
      }
      startBtn.hidden = true;
      stopBtn.hidden = false;
      hint.textContent = 'Hold the QR inside the square, about 15–25 cm away. Phone brightness up helps.';
    } catch (e) {
      hint.textContent = 'The camera did not start (permission denied, no camera, or not on HTTPS). Type the member ID below.';
    }
  });
  stopBtn.addEventListener('click', async () => {
    if (scanner) await scanner.stop().catch(() => {});
    startBtn.hidden = false;
    stopBtn.hidden = true;
  });
}
