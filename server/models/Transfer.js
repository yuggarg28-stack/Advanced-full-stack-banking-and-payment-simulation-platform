const mongoose = require('mongoose');

/**
 * A P2P transfer between two customers. Money moves atomically between the
 * two `balance` fields; each transfer also appends one entry to both the
 * sender's and the receiver's hash-chained ledger (see ledgerController).
 */
const TransferSchema = new mongoose.Schema({
  sender_id: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Customer',
    required: true,
    index: true,
  },
  receiver_id: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Customer',
    required: true,
    index: true,
  },
  amount: {
    type: Number,
    required: true,
    min: 0,
  },
  note: {
    type: String,
    default: '',
  },
  created_at: {
    type: Date,
    default: Date.now,
  },
});

const Transfer = mongoose.model('Transfer', TransferSchema);

module.exports = Transfer;
