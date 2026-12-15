const mongoose = require('mongoose');

/**
 * A single entry in a customer's hash-chained ledger (dsa/hashChain.js).
 *
 * Each transaction stores the SHA-256 of (previous hash | canonical payload),
 * so any tampering with a stored transaction breaks the chain and is detected
 * by GET /api/ledger/verify. `payload` is a canonical JSON *string* captured
 * at write time — hashing the stored string (not a re-serialized object)
 * keeps verification deterministic regardless of field ordering.
 */
const TransactionSchema = new mongoose.Schema({
  customer_id: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Customer',
    required: true,
    index: true,
  },
  index: {
    // Position in the customer's chain; used to order and to find the last
    // hash when appending.
    type: Number,
    required: true,
  },
  prev_hash: {
    type: String,
    required: true,
  },
  hash: {
    type: String,
    required: true,
  },
  type: {
    // loan | emi | lumpsum | deposit | withdraw | transfer_out | transfer_in | payment_capture | payment_refund
    type: String,
    required: true,
  },
  loan_id: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Loan',
  },
  payment_date: {
    type: Date,
    default: Date.now,
  },
  payment_amount: {
    type: Number,
  },
  payload: {
    // Canonical JSON string that the chain hashes. Keeping it as a string
    // means verification is immune to object key-order differences.
    type: String,
    required: true,
  },
});

const Transaction = mongoose.model('Transaction', TransactionSchema);

module.exports = Transaction;
