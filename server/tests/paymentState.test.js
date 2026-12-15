const test = require('node:test');
const assert = require('node:assert/strict');
const { PAYMENT_STATES, canTransition, assertTransition } = require('../utils/paymentState');

test('allows the payment lifecycle in order', () => {
  assert.equal(canTransition(PAYMENT_STATES.PENDING, PAYMENT_STATES.AUTHORIZED), true);
  assert.equal(canTransition(PAYMENT_STATES.AUTHORIZED, PAYMENT_STATES.CAPTURED), true);
  assert.equal(canTransition(PAYMENT_STATES.CAPTURED, PAYMENT_STATES.REFUNDED), true);
});

test('rejects skipping or reversing payment states', () => {
  assert.equal(canTransition(PAYMENT_STATES.PENDING, PAYMENT_STATES.CAPTURED), false);
  assert.throws(() => assertTransition(PAYMENT_STATES.REFUNDED, PAYMENT_STATES.CAPTURED), /Invalid payment transition/);
});
