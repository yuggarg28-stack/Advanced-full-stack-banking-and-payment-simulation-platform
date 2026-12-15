const mongoose = require('mongoose');
const { PAYMENT_STATES } = require('../utils/paymentState');

const PaymentEventSchema = new mongoose.Schema(
  {
    from: { type: String, required: true },
    to: { type: String, required: true },
    at: { type: Date, default: Date.now },
  },
  { _id: false }
);

const PaymentSchema = new mongoose.Schema(
  {
    customer_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', required: true, index: true },
    amount: { type: Number, required: true, min: 0.01 },
    currency: { type: String, default: 'INR', uppercase: true, trim: true },
    status: { type: String, enum: Object.values(PAYMENT_STATES), default: PAYMENT_STATES.PENDING, index: true },
    idempotency_key: { type: String, required: true },
    reference: { type: String, trim: true, default: '' },
    events: { type: [PaymentEventSchema], default: [] },
    captured_at: Date,
    refunded_at: Date,
  },
  { timestamps: true }
);

PaymentSchema.index({ customer_id: 1, idempotency_key: 1 }, { unique: true });

module.exports = mongoose.model('Payment', PaymentSchema);
