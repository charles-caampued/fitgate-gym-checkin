import { getDb } from '../db/connection.js';
import * as plansRepository from '../repositories/plansRepository.js';
import audit from './auditService.js';
import { validate } from '../utils/validate.js';
import { parsePesoToCentavos, formatPeso } from '../utils/money.js';
import { notFound } from '../utils/errors.js';

function listForAdmin() {
  return plansRepository.listAll().map((p) => ({ ...p, price: formatPeso(p.price_centavos) }));
}

/**
 * Owner edits a plan. Price arrives as pesos text ("1,200" / "1200.50") and is
 * stored as integer centavos. Duration (day/month/year) is fixed per plan code.
 * Existing payments keep their own snapshot, so price changes never alter history.
 */
function updatePlan(planId, input, owner) {
  const plan = plansRepository.findById(planId);
  if (!plan) throw notFound('No such plan.');
  const v = validate(input).text('name', { label: 'a plan name', required: true, min: 2, max: 40 });
  v.text('description', { label: 'the description', max: 240 });
  const priceCentavos = parsePesoToCentavos(input.price);
  if (priceCentavos === null) v.fail('price', 'Enter a price in pesos, for example 1,200 or 1200.50.');
  else if (priceCentavos < 100) v.fail('price', 'The price must be at least ₱1.');
  else if (priceCentavos > 10_000_000) v.fail('price', 'The price must be at most ₱100,000.');
  const values = v.assert();
  const isActive = ['1', 'true', 'on'].includes(String(input.is_active || '').toLowerCase());

  getDb().transaction(() => {
    plansRepository.update(planId, {
      name: values.name,
      description: values.description || '',
      priceCentavos,
      isActive,
    });
    audit.record(owner.id, 'plan.updated', 'membership_plan', planId, {
      from: { name: plan.name, price_centavos: plan.price_centavos, is_active: plan.is_active },
      to: { name: values.name, price_centavos: priceCentavos, is_active: isActive ? 1 : 0 },
    });
  })();
  return plansRepository.findById(planId);
}

export { listForAdmin, updatePlan };
