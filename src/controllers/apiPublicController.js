import * as publicService from '../services/publicService.js';

/** GET /api/plans — active plans with prices from the database. */
function listPlans(req, res) {
  const plans = publicService.getPublicPlans().map((p) => ({
    code: p.code,
    name: p.name,
    description: p.description,
    priceCentavos: p.priceCentavos,
    currency: 'PHP',
    per: p.per,
    isDemoPrice: p.isDemoPrice,
  }));
  res.json({ data: plans });
}

/** GET /api/public/crowd — aggregate occupancy only; no member data. */
function crowd(req, res) {
  res.set('Cache-Control', 'no-store');
  const status = publicService.getPublicCrowd();
  if (!status) return res.status(404).json({ error: { code: 'disabled', message: 'Public crowd status is turned off.' } });
  return res.json({ data: status });
}

export { listPlans, crowd };
