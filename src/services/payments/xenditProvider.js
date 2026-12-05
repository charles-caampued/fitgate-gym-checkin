/**
 * Xendit Payments API v3 client for GCash one-off payments.
 * Verified against Xendit's official docs (see docs/PAYMENTS.md for links):
 *   POST /v3/payment_requests          create (type PAY, channel_code GCASH)
 *   GET  /v3/payment_requests/{id}     status
 *   POST /v3/payment_requests/{id}/simulate   test mode only
 *   Header  api-version: 2024-11-11
 *   Auth    HTTP Basic, secret key as username, empty password
 * The secret key never leaves the server and is never logged.
 */
import config from '../../config/index.js';
import { centavosToMajorUnits } from '../../utils/money.js';

class ProviderError extends Error {
  constructor(message, { status, code, retryable = false } = {}) {
    super(message);
    this.name = 'ProviderError';
    this.providerStatus = status;
    this.providerCode = code;
    this.retryable = retryable;
  }
}

function authHeader() {
  return `Basic ${Buffer.from(`${config.payments.xenditSecretKey}:`).toString('base64')}`;
}

/**
 * One HTTPS request to Xendit, written as a Promise chain (.then/.catch/.finally):
 * - .catch right after fetch turns network failures and the 15 s timeout into a ProviderError
 *   (placed before .then so it never swallows the error thrown for a non-2xx answer);
 * - .then reads the JSON and rejects on non-2xx answers;
 * - .finally always clears the timeout timer.
 * Tests replace the global fetch with mock.method(globalThis, 'fetch', ...) from node:test.
 */
function call(method, path, body) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  return fetch(`${config.payments.xenditApiBase}${path}`, {
    method,
    headers: {
      Authorization: authHeader(),
      'Content-Type': 'application/json',
      'api-version': config.payments.xenditApiVersion,
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: controller.signal,
  })
    .catch(() => {
      throw new ProviderError('Could not reach Xendit.', { code: 'network_error', retryable: true });
    })
    .then(async (res) => {
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new ProviderError(`Xendit refused the request (${res.status}).`, {
          status: res.status,
          code: data && data.error_code,
          retryable: res.status >= 500,
        });
      }
      return data;
    })
    .finally(() => clearTimeout(timer));
}

/** Map a Xendit payment-request status to our payment status. */
function mapStatus(xenditStatus) {
  switch (xenditStatus) {
    case 'SUCCEEDED':
      return 'paid';
    case 'FAILED':
      return 'failed';
    case 'EXPIRED':
      return 'expired';
    case 'CANCELED':
      return 'cancelled';
    default:
      return 'pending'; // REQUIRES_ACTION, PENDING, ACCEPTING_PAYMENTS, AUTHORIZED
  }
}

/**
 * Create a GCash payment request.
 * @returns {{ providerRequestId, checkoutUrl, status }}
 */
async function createGcashPayment({ reference, amountCentavos, description, successUrl, failureUrl, metadata }) {
  const data = await call('POST', '/v3/payment_requests', {
    reference_id: reference,
    type: 'PAY',
    country: 'PH',
    currency: 'PHP',
    request_amount: centavosToMajorUnits(amountCentavos), // pesos, exact from integer centavos
    capture_method: 'AUTOMATIC',
    channel_code: 'GCASH',
    channel_properties: { success_return_url: successUrl, failure_return_url: failureUrl },
    description,
    metadata,
  });
  const redirect = (data.actions || []).find((a) => a.type === 'REDIRECT_CUSTOMER' && a.value);
  if (!data.payment_request_id || !redirect) {
    throw new ProviderError('Xendit did not return a GCash redirect.', { code: 'no_redirect' });
  }
  return { providerRequestId: data.payment_request_id, checkoutUrl: redirect.value, status: mapStatus(data.status) };
}

/** Authoritative status straight from Xendit (server-to-server, authenticated). */
async function getPayment(providerRequestId) {
  const data = await call('GET', `/v3/payment_requests/${encodeURIComponent(providerRequestId)}`);
  return {
    providerRequestId: data.payment_request_id,
    reference: data.reference_id,
    status: mapStatus(data.status),
    rawStatus: data.status,
    amountMajor: data.request_amount,
    currency: data.currency,
  };
}

/** Test mode only: ask Xendit to simulate the customer paying. Result arrives by webhook. */
async function simulate(providerRequestId, amountCentavos) {
  return call('POST', `/v3/payment_requests/${encodeURIComponent(providerRequestId)}/simulate`, {
    amount: centavosToMajorUnits(amountCentavos),
  });
}

function isTestKey() {
  return config.payments.xenditSecretKey.startsWith('xnd_development_');
}

export default { name: 'xendit', createGcashPayment, getPayment, simulate, mapStatus, isTestKey, ProviderError };
