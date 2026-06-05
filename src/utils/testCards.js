// Mirrors PayPal sandbox test card behaviour keyed on card number suffix or full number.
// https://developer.paypal.com/tools/sandbox/card-testing/
const TEST_CARD_RULES = [
  { match: /^4111111111111111$/, scenario: 'success' },
  { match: /^4000000000000002$/, scenario: 'instrument_declined' },
  { match: /^4000000000009995$/, scenario: 'insufficient_funds' },
  { match: /^4000000000000069$/, scenario: 'expired_card' },
  { match: /^4000000000000127$/, scenario: 'cvv_failure' },
  { match: /^4000000000003220$/, scenario: 'three_d_secure_required' },
  // Any unrecognised card → success (permissive default for dev convenience)
];

function resolveCardScenario(cardNumber) {
  if (!cardNumber) return 'success';
  const stripped = cardNumber.replace(/\s+/g, '');
  for (const rule of TEST_CARD_RULES) {
    if (rule.match.test(stripped)) return rule.scenario;
  }
  return 'success';
}

module.exports = { resolveCardScenario };
