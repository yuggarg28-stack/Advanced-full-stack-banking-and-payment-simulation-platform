const Payment = require('../models/Payment');
const Customer = require('../models/Customer');
const { AppError, asyncHandler } = require('../middleware/errorHandler');
const { recordTransaction } = require('./ledgerController');
const { SerialQueue } = require('../dsa/serialQueue');
const { PAYMENT_STATES, assertTransition } = require('../utils/paymentState');

const paymentQueue = new SerialQueue();

function transition(payment, nextStatus) {
  assertTransition(payment.status, nextStatus);
  payment.events.push({ from: payment.status, to: nextStatus });
  payment.status = nextStatus;
  if (nextStatus === PAYMENT_STATES.CAPTURED) payment.captured_at = new Date();
  if (nextStatus === PAYMENT_STATES.REFUNDED) payment.refunded_at = new Date();
}

exports.createPayment = asyncHandler(async (req, res) => {
  const customerId = req.user.user.id;
  const idempotencyKey = String(req.get('Idempotency-Key') || '').trim();
  const amount = Number(req.body.amount);
  if (!idempotencyKey) throw new AppError('Idempotency-Key header is required', 400);
  if (!Number.isFinite(amount) || amount <= 0) throw new AppError('Amount must be a positive number', 400);

  const existing = await Payment.findOne({ customer_id: customerId, idempotency_key: idempotencyKey });
  if (existing) return res.status(200).json({ success: true, replayed: true, payment: existing });

  const payment = await Payment.create({
    customer_id: customerId,
    amount,
    currency: req.body.currency || 'INR',
    reference: req.body.reference || '',
    idempotency_key: idempotencyKey,
  });
  res.status(201).json({ success: true, replayed: false, payment });
});

exports.transitionPayment = asyncHandler(async (req, res) => {
  const customerId = req.user.user.id;
  const paymentId = req.params.paymentId;
  const nextStatus = String(req.body.status || '').toUpperCase();

  const payment = await paymentQueue.enqueue(String(paymentId), async () => {
    const current = await Payment.findOne({ _id: paymentId, customer_id: customerId });
    if (!current) throw new AppError('Payment not found', 404);
    if (![PAYMENT_STATES.AUTHORIZED, PAYMENT_STATES.CAPTURED, PAYMENT_STATES.REFUNDED].includes(nextStatus)) {
      throw new AppError('Unsupported payment status', 400);
    }

    transition(current, nextStatus);
    if (nextStatus === PAYMENT_STATES.CAPTURED) {
      const customer = await Customer.findOneAndUpdate(
        { _id: customerId, balance: { $gte: current.amount } },
        { $inc: { balance: -current.amount } },
        { new: true }
      );
      if (!customer) throw new AppError('Insufficient balance to capture payment', 400);
      await recordTransaction({ customerId, type: 'payment_capture', amount: current.amount });
    }
    if (nextStatus === PAYMENT_STATES.REFUNDED) {
      await Customer.findByIdAndUpdate(customerId, { $inc: { balance: current.amount } });
      await recordTransaction({ customerId, type: 'payment_refund', amount: current.amount });
    }
    return current.save();
  });

  res.json({ success: true, payment });
});

exports.listPayments = asyncHandler(async (req, res) => {
  const payments = await Payment.find({ customer_id: req.user.user.id }).sort({ createdAt: -1 }).limit(100);
  res.json({ success: true, payments });
});
