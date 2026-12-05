import '../helpers/setup-env.js';
import { describe, test, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import config from '../../src/config/index.js';
import { qrImageFor, fetchFromGoQr, clearCache as clearQrCache, ExternalApiError } from '../../src/services/qrCodeService.js';
import { peakHourChartConfig, renderPng, peakHourPng, clearCache as clearChartCache } from '../../src/services/chartImageService.js';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const pngResponse = () => new Response(PNG, { status: 200, headers: { 'content-type': 'image/png' } });
const hours = (fill = (h) => h) => Array.from({ length: 24 }, (_, h) => ({ hour: h, label: `${h}:00`, visits: fill(h) }));

describe('goQR member-card QR images (external API, mocked)', () => {
  beforeEach(() => {
    config.externalApis.qrProvider = 'goqr';
    clearQrCache();
  });
  afterEach(() => {
    mock.restoreAll();
    config.externalApis.qrProvider = 'local';
  });

  test('resolves with a PNG data URI from goQR, sent as a POST body (token not in the URL)', async () => {
    const fetchMock = mock.method(globalThis, 'fetch', async () => pngResponse());
    const qr = await qrImageFor('opaque-token-123');
    assert.equal(qr.source, 'goqr');
    assert.equal(qr.src, `data:image/png;base64,${PNG.toString('base64')}`);
    const [url, opts] = fetchMock.mock.calls[0].arguments;
    assert.equal(url, 'https://api.qrserver.com/v1/create-qr-code/');
    assert.equal(opts.method, 'POST');
    assert.ok(!url.includes('opaque-token-123'));
    assert.equal(new URLSearchParams(opts.body.toString()).get('data'), 'opaque-token-123');
    assert.ok(opts.signal instanceof AbortSignal, 'request has a timeout signal');
  });

  test('caches goQR images: the second request for the same token makes no HTTP call', async () => {
    const fetchMock = mock.method(globalThis, 'fetch', async () => pngResponse());
    await qrImageFor('same-token');
    const again = await qrImageFor('same-token');
    assert.equal(again.cached, true);
    assert.equal(fetchMock.mock.callCount(), 1);
  });

  test('falls back to the local generator when goQR answers 500 (the promise still resolves)', async () => {
    mock.method(globalThis, 'fetch', async () => new Response('down', { status: 500 }));
    mock.method(console, 'warn', () => {});
    const qr = await qrImageFor('token-x');
    assert.equal(qr.source, 'local');
    assert.match(qr.src, /^data:image\/png;base64,/);
  });

  test('falls back when goQR times out or is unreachable', async () => {
    mock.method(globalThis, 'fetch', async () => {
      throw Object.assign(new Error('timed out'), { name: 'TimeoutError' });
    });
    mock.method(console, 'warn', () => {});
    assert.equal((await qrImageFor('token-y')).source, 'local');
  });

  test('fetchFromGoQr rejects with ExternalApiError when the answer is not a PNG', async () => {
    mock.method(globalThis, 'fetch', async () => new Response('<html>', { status: 200, headers: { 'content-type': 'text/html' } }));
    await assert.rejects(fetchFromGoQr('t'), ExternalApiError);
  });

  test('QR_PROVIDER=local never calls the network', async () => {
    config.externalApis.qrProvider = 'local';
    const fetchMock = mock.method(globalThis, 'fetch', async () => pngResponse());
    assert.equal((await qrImageFor('t')).source, 'local');
    assert.equal(fetchMock.mock.callCount(), 0);
  });

  test('boundary: empty or over-long QR text is rejected before any request', async () => {
    const fetchMock = mock.method(globalThis, 'fetch', async () => pngResponse());
    await assert.rejects(qrImageFor(''), TypeError);
    await assert.rejects(qrImageFor('x'.repeat(901)), TypeError);
    assert.equal(fetchMock.mock.callCount(), 0);
  });
});

describe('QuickChart peak-hour chart image (external API, mocked)', () => {
  beforeEach(() => clearChartCache());
  afterEach(() => mock.restoreAll());

  test('builds a 24-bar Chart.js config and highlights the busiest hour', () => {
    const cfg = peakHourChartConfig(hours((h) => (h === 18 ? 9 : 1)), { title: 'T' });
    assert.equal(cfg.data.labels.length, 24);
    assert.equal(cfg.data.datasets[0].data[18], 9);
    assert.equal(cfg.data.datasets[0].backgroundColor[18], '#c8f400');
    assert.equal(cfg.data.datasets[0].backgroundColor[6], '#5b5f66');
  });

  test('boundary: a range with no visits still renders (no highlighted bar); wrong row count is rejected', () => {
    const cfg = peakHourChartConfig(hours(() => 0), { title: 'T' });
    assert.ok(cfg.data.datasets[0].backgroundColor.every((c) => c === '#5b5f66'));
    assert.throws(() => peakHourChartConfig(hours().slice(0, 23), { title: 'T' }), TypeError);
  });

  test('resolves with the PNG and sends Chart.js v4 config with only counts', async () => {
    const fetchMock = mock.method(globalThis, 'fetch', async () => pngResponse());
    const report = { range: { fromDate: '2026-11-01', toDate: '2026-11-30' }, attendance: { byHour: hours() } };
    const png = await peakHourPng(report);
    assert.deepEqual(png, PNG);
    const [url, opts] = fetchMock.mock.calls[0].arguments;
    assert.equal(url, 'https://quickchart.io/chart');
    const body = JSON.parse(opts.body);
    assert.equal(body.version, '4');
    assert.equal(body.format, 'png');
    assert.match(body.chart.options.plugins.title.text, /2026-11-01 to 2026-11-30/);
  });

  test('caches identical charts for 10 minutes', async () => {
    const fetchMock = mock.method(globalThis, 'fetch', async () => pngResponse());
    const chart = peakHourChartConfig(hours(), { title: 'same' });
    await renderPng(chart);
    await renderPng(chart);
    assert.equal(fetchMock.mock.callCount(), 1);
  });

  test('rejects with a friendly 503 when QuickChart rate-limits (429)', async () => {
    mock.method(globalThis, 'fetch', async () => new Response('slow down', { status: 429 }));
    await assert.rejects(renderPng(peakHourChartConfig(hours(), { title: 'x' })), (err) => {
      assert.equal(err.status, 503);
      assert.equal(err.code, 'chart_service_unavailable');
      assert.match(err.message, /QuickChart/);
      return true;
    });
  });

  test('rejects with 503 on a network failure or timeout instead of crashing', async () => {
    mock.method(globalThis, 'fetch', async () => {
      throw new TypeError('fetch failed');
    });
    await assert.rejects(renderPng(peakHourChartConfig(hours(), { title: 'y' })), { status: 503 });
  });
});
