import * as planService from '../services/planService.js';

/** PATCH /api/plans/:id (owner). Body: { name, description, price: "1,200", is_active: true } */
function update(req, res) {
  const body = { ...req.body, is_active: req.body.is_active === true ? 'true' : String(req.body.is_active ?? '') };
  const p = planService.updatePlan(Number(req.params.id), body, req.user);
  res.json({
    data: {
      id: p.id,
      code: p.code,
      name: p.name,
      description: p.description,
      priceCentavos: p.price_centavos,
      currency: 'PHP',
      isActive: p.is_active === 1,
      isDemoPrice: p.is_demo_price === 1,
    },
  });
}

export { update };
