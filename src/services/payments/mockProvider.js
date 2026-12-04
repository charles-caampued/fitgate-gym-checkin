/**
 * LOCAL TEST SIMULATOR — not a payment gateway. Enabled only with
 * PAYMENT_PROVIDER=mock and never in production. It lets the demo and the
 * automated tests run the full GCash flow (pending -> verified -> active
 * membership) without Xendit keys. The "checkout" is a page on this site that
 * is clearly labelled as a simulator; no money moves.
 */
import crypto from 'node:crypto';

async function createGcashPayment({ reference }) {
  return {
    providerRequestId: `mock-pr-${crypto.randomBytes(8).toString('hex')}`,
    checkoutUrl: `/payments/mock/${encodeURIComponent(reference)}`,
    status: 'pending',
  };
}

async function getPayment() {
  return null; // the simulator only reports results through its own event path
}

export default { name: 'mock', createGcashPayment, getPayment };
