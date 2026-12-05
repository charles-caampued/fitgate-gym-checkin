// Membership helper functions
// Generated from the prompt below and accepted as-is (no review, no edits). See ai-slop/README.md.

const PLANS = {
  daily: { name: 'Daily Pass', days: 1, price: 100 },
  monthly: { name: 'Monthly', days: 30, price: 1200 },
  annual: { name: 'Annual', days: 365, price: 12000 },
};

// Calculate when a membership expires
export function getExpiryDate(plan, startDate) {
  const start = new Date(startDate);
  const days = PLANS[plan] ? PLANS[plan].days : 30;
  const expiry = new Date(start);
  expiry.setDate(expiry.getDate() + days);
  return expiry;
}

// Create a new membership period when a member pays
export function createMembership(plan, paymentDate) {
  const startDate = new Date(paymentDate);
  const endDate = getExpiryDate(plan, startDate);
  return { startDate, endDate, plan };
}

// Check if a membership is still active
export function isMembershipActive(membership, now = new Date()) {
  return new Date(now) <= new Date(membership.endDate);
}

// Check in a member
export function checkIn(member, now = new Date()) {
  if (isMembershipActive(member.membership, now)) {
    return { success: true, message: 'Welcome back, ' + member.name + '!' };
  } else {
    return { success: false, message: 'Membership expired' };
  }
}
