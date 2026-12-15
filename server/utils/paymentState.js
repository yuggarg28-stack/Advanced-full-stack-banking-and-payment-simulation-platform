const PAYMENT_STATES = Object.freeze({
  PENDING: 'PENDING',
  AUTHORIZED: 'AUTHORIZED',
  CAPTURED: 'CAPTURED',
  REFUNDED: 'REFUNDED',
});

const TRANSITIONS = Object.freeze({
  [PAYMENT_STATES.PENDING]: [PAYMENT_STATES.AUTHORIZED],
  [PAYMENT_STATES.AUTHORIZED]: [PAYMENT_STATES.CAPTURED],
  [PAYMENT_STATES.CAPTURED]: [PAYMENT_STATES.REFUNDED],
  [PAYMENT_STATES.REFUNDED]: [],
});

function canTransition(from, to) {
  return TRANSITIONS[from]?.includes(to) || false;
}

function assertTransition(from, to) {
  if (!canTransition(from, to)) {
    const error = new Error(`Invalid payment transition: ${from} -> ${to}`);
    error.code = 'INVALID_PAYMENT_TRANSITION';
    throw error;
  }
}

module.exports = { PAYMENT_STATES, TRANSITIONS, canTransition, assertTransition };
