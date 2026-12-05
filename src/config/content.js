/**
 * Public-site copy in one place. Gym facts (hours, address, capacity, prices)
 * are NOT here — they come from the database so the owner can change them.
 * Facilities below are sample copy for the demo gym; edit to match the real one.
 */
export default {
  intro: {
    heading: 'A strength gym that knows who is on the floor.',
    body: [
      'Racks, platforms, free weights and a conditioning floor, staffed from open to close.',
      'Your membership lives on your phone. Show your member QR at the front desk to check in, scan again on the way out, and always know how many days you have left.',
    ],
  },

  facilities: [
    { name: 'Free-weight floor', text: 'Dumbbells to 50 kg, benches, and plenty of room between stations.' },
    { name: 'Racks and platforms', text: 'Power racks with safeties, bumper plates and lifting platforms for the big three.' },
    { name: 'Conditioning zone', text: 'Bikes, rowers, sleds and turf for intervals and warm-ups.' },
    { name: 'Lockers and showers', text: 'Day-use lockers. Bring a lock or borrow one from the front desk.' },
  ],

  steps: [
    {
      title: 'Register',
      short: 'Online or at the front desk.',
      text: 'Create your account online, or ask the front desk to sign you up in person.',
    },
    {
      title: 'Pay for a plan',
      short: 'GCash online or cash at the desk.',
      text: 'Pay with GCash online, or in cash at the front desk. Your plan starts once the payment is confirmed.',
    },
    {
      title: 'Get your member card',
      short: 'Your QR, member ID and end date.',
      text: 'Your digital card shows your member ID, a QR code and the exact date your plan ends.',
    },
    {
      title: 'Scan in, scan out',
      short: 'At the desk, every visit.',
      text: 'The desk scans your QR (or types your ID) when you arrive and when you leave.',
    },
  ],

  faq: [
    {
      q: 'How do I pay?',
      a: 'Online with GCash, or in cash at the front desk. We do not take card payments.',
    },
    {
      q: 'When does my plan end?',
      a: 'A day pass covers one calendar day. Monthly and annual plans run to the same date in the next month or year, ending at midnight Manila time. If that date does not exist (for example 31 February), the plan ends on the last day of that month.',
    },
    {
      q: 'Can I renew before my plan ends?',
      a: 'Yes. An early renewal starts when your current plan ends, so you never lose days. If your plan has already ended, the new one starts the moment your payment is confirmed.',
    },
    {
      q: 'What if my plan ends while I am training?',
      a: 'Finish your session. You can always check out; you just cannot check in again until you renew.',
    },
    {
      q: 'I forgot to check out. What happens?',
      a: 'Front desk staff close visits left open and record why. It does not affect your membership.',
    },
    {
      q: 'What can other people see about me?',
      a: 'Nothing. The crowd counter on this page shows only how many people are inside. Your QR code holds a random code, not your name or number.',
    },
  ],
};
