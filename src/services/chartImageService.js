/**
 * Peak-hour attendance chart as a PNG image through QuickChart (https://quickchart.io/, free
 * Community tier, no API key, rate limited). Used for the downloadable chart on Reports, which
 * can be pasted into slides or a printed report; the interactive Analytics page keeps Chart.js.
 *
 * - Only aggregated counts (visits per Manila hour) are sent; no names or member data.
 * - Timeout, status and content-type checks. Failures become a 503 with a friendly message
 *   (HttpError), so the Reports page shows an error state instead of crashing.
 * - Cache: identical chart configs are reused for 10 minutes (keyed by a SHA-256 of the config).
 */
import crypto from 'node:crypto';
import config from '../config/index.js';
import { HttpError } from '../utils/errors.js';

const TTL_MS = 10 * 60 * 1000;
const MAX_CACHE = 50;
const cache = new Map();

const unavailable = (detail) =>
  new HttpError(503, 'The chart image service (QuickChart) is not available right now. Try again in a minute, or download the CSV.', {
    code: 'chart_service_unavailable',
    details: { reason: detail },
  });

/** Chart.js v4 bar-chart config for check-ins per Manila hour (24 bars, 12 AM to 11 PM). */
function peakHourChartConfig(byHour, { title }) {
  if (!Array.isArray(byHour) || byHour.length !== 24) throw new TypeError('byHour must have 24 hourly rows.');
  const max = Math.max(...byHour.map((h) => h.visits));
  return {
    type: 'bar',
    data: {
      labels: byHour.map((h) => h.label),
      datasets: [
        {
          label: 'Check-ins',
          data: byHour.map((h) => h.visits),
          backgroundColor: byHour.map((h) => (max > 0 && h.visits === max ? '#c8f400' : '#5b5f66')),
        },
      ],
    },
    options: {
      plugins: { title: { display: true, text: title }, legend: { display: false } },
      scales: { y: { beginAtZero: true, ticks: { precision: 0 }, title: { display: true, text: 'Check-ins' } }, x: { title: { display: true, text: 'Hour (Manila time)' } } },
    },
  };
}

/** Render `chart` with QuickChart. Resolves with a PNG Buffer; rejects with a 503 HttpError. */
async function renderPng(chart, { width = 900, height = 420 } = {}) {
  const payload = { version: '4', width, height, devicePixelRatio: 2, backgroundColor: 'white', format: 'png', chart };
  const key = crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.png;

  let res;
  try {
    res = await fetch(config.externalApis.quickchartUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(config.externalApis.timeoutMs * 2),
    });
  } catch (err) {
    throw unavailable(err.name === 'TimeoutError' ? 'timeout' : 'network');
  }
  if (res.status === 429) throw unavailable('rate_limited');
  if (!res.ok) throw unavailable(`status_${res.status}`);
  if (!(res.headers.get('content-type') || '').startsWith('image/png')) throw unavailable('not_png');
  const png = Buffer.from(await res.arrayBuffer());
  if (png.length === 0) throw unavailable('empty');
  if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value);
  cache.set(key, { png, at: Date.now() });
  return png;
}

/** PNG of the peak-hour chart for an analytics report (analyticsService.report()). */
function peakHourPng(report) {
  const title = `Check-ins by hour, ${report.range.fromDate} to ${report.range.toDate} (Manila time)`;
  return renderPng(peakHourChartConfig(report.attendance.byHour, { title }));
}

function clearCache() {
  cache.clear();
}

export { peakHourChartConfig, renderPng, peakHourPng, clearCache };
