const Transaction = require('../models/Transaction');
const { HashChain } = require('../dsa/hashChain');
const { asyncHandler, AppError } = require('../middleware/errorHandler');

/**
 * Canonical payload for one ledger entry. Field order is fixed so the string
 * is deterministic — the chain hashes this exact string, and verification
 * hashes the stored string, never a re-serialized object.
 */
function makePayload({ type, loanId, amount, date }) {
  return JSON.stringify({
    type,
    loanId: String(loanId || ''),
    amount: amount ?? 0,
    date: (date || new Date()).toISOString(),
  });
}

/**
 * Append a transaction to a customer's hash chain (O(1): one read of the last
 * entry, one SHA-256). Called by the loan/payment controllers after a
 * successful write. Single-writer per customer — concurrent appends to the
 * same customer are serialized by the request flow (see dsa/HASH_CHAIN.md).
 */
exports.recordTransaction = async ({ customerId, type, loanId, amount, date = new Date() }) => {
  const last = await Transaction.findOne({ customer_id: customerId })
    .sort({ index: -1 })
    .limit(1);
  const index = last ? last.index + 1 : 0;
  const payload = makePayload({ type, loanId, amount, date });
  const { hash, prevHash } = HashChain.append(last ? last.hash : null, payload);

  const doc = await Transaction.create({
    customer_id: customerId,
    index,
    prev_hash: prevHash,
    hash,
    type,
    loan_id: loanId,
    payment_date: date,
    payment_amount: amount ?? undefined,
    payload,
  });
  return doc;
};

/**
 * GET /api/ledger?page=&limit= — the customer's ledger in chain order,
 * paginated. Defaults to page 1, 50 entries; the response carries the
 * page metadata so the client can render Prev/Next controls.
 */
exports.getLedger = asyncHandler(async (req, res) => {
  const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 100);
  const filter = { customer_id: req.user.user.id };

  const [transactions, total] = await Promise.all([
    Transaction.find(filter)
      .sort({ index: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .select('-payload -__v'),
    Transaction.countDocuments(filter),
  ]);

  res.json({
    success: true,
    transactions,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  });
});

/**
 * GET /api/ledger/verify — recompute the chain and report integrity.
 * 200 with { valid: true } when the chain is intact; { valid: false,
 * tamperedIndex } naming the first corrupted entry otherwise.
 */
exports.verifyLedger = asyncHandler(async (req, res) => {
  const transactions = await Transaction.find({ customer_id: req.user.user.id })
    .sort({ index: 1 });
  // Adapt the persisted shape (snake_case prev_hash) to the structure's
  // contract ({ hash, prevHash, payload }).
  const entries = transactions.map((t) => ({
    hash: t.hash,
    prevHash: t.prev_hash,
    payload: t.payload,
  }));
  const result = HashChain.verify(entries);

  if (!result.valid) {
    return res.json({
      success: true,
      valid: false,
      checked: result.checked,
      tamperedIndex: result.tamperedIndex,
      message: `Ledger integrity check FAILED — entry #${result.tamperedIndex} does not match its hash chain.`,
    });
  }
  res.json({
    success: true,
    valid: true,
    checked: result.checked,
    message: `Ledger integrity check passed — all ${result.checked} entries verified.`,
  });
});
