import config from '../../config/index.js';
import xendit from './xenditProvider.js';
import mock from './mockProvider.js';

let override = null;

/** Which online payment provider is active, or null when GCash is switched off. */
function getProvider() {
  if (override) return override;
  const { provider, xenditSecretKey, allowLivePayments } = config.payments;
  if (provider === 'xendit') {
    if (!xenditSecretKey) return null;
    if (!xendit.isTestKey() && !allowLivePayments) return null; // live key without explicit opt-in
    return xendit;
  }
  if (provider === 'mock' && (!config.isProduction || (config.demoMode && config.payments.allowSimulatorInDemo))) return mock;
  return null;
}

function describe() {
  const p = getProvider();
  if (!p) {
    const { provider, xenditSecretKey } = config.payments;
    if (provider === 'xendit' && xenditSecretKey && !xendit.isTestKey()) return 'GCash is off: a live Xendit key needs ALLOW_LIVE_PAYMENTS=true.';
    return 'GCash is off: no payment provider configured.';
  }
  if (p.name === 'mock') return 'GCash simulator (no real money).';
  return xendit.isTestKey() ? 'GCash via Xendit (test mode).' : 'GCash via Xendit (LIVE).';
}

/** Tests can force a provider. */
function setProvider(p) {
  override = p;
}

export { getProvider, describe, setProvider };
