const Customer = require('../models/Customer');
const Transfer = require('../models/Transfer');
const { AppError, asyncHandler } = require('../middleware/errorHandler');
const { recordTransaction } = require('./ledgerController');
const { SerialQueue } = require('../dsa/serialQueue');

// Serializes ledger appends per customer (dsa/serialQueue.js). The hash
// chain (dsa/hashChain.js) needs a single writer per chain — two concurrent
// transfers into the same account must not both read "last index = 5" and
// write index 6. Each transfer enqueues one append for the sender and one
// for the receiver, and awaits them independently (never nested), so
// A->B and B->A running at the same time can't deadlock.
const ledgerQueue = new SerialQueue();

/**
 * POST /api/transfer
 * Move money between two accounts. The debit uses a conditional atomic
 * update — MongoDB checks `balance >= amount` and applies the $inc in one
 * step — so concurrent transfers can never overspend, and the credit is a
 * plain atomic $inc. Both sides then append to their hash-chained ledgers.
 */
exports.transfer = asyncHandler(async (req, res) => {
  const senderId = req.user.user.id;
  const receiverEmail = String(req.body.receiverEmail || '').trim().toLowerCase();
  const amount = Number(req.body.amount);
  const note = req.body.note || '';

  const receiver = await Customer.findOne({ email: receiverEmail });
  if (!receiver) throw new AppError('Receiver not found', 404);
  if (String(receiver._id) === String(senderId)) {
    throw new AppError('Cannot transfer to yourself', 400);
  }

  const sender = await Customer.findOneAndUpdate(
    { _id: senderId, balance: { $gte: amount } },
    { $inc: { balance: -amount } },
    { new: true }
  );
  if (!sender) throw new AppError('Insufficient balance', 400);

  await Customer.findByIdAndUpdate(receiver._id, { $inc: { balance: amount } });

  const transfer = await Transfer.create({
    sender_id: senderId,
    receiver_id: receiver._id,
    amount,
    note,
  });

  await Promise.all([
    ledgerQueue.enqueue(String(senderId), () =>
      recordTransaction({ customerId: senderId, type: 'transfer_out', amount })
    ),
    ledgerQueue.enqueue(String(receiver._id), () =>
      recordTransaction({ customerId: receiver._id, type: 'transfer_in', amount })
    ),
  ]);

  res.status(200).json({
    success: true,
    message: `Transferred ${amount} to ${receiver.email}`,
    transfer: { ...transfer.toObject(), sender_balance: sender.balance },
  });
});

/**
 * POST /api/withdraw
 * Take money out of the caller's wallet. The debit is a conditional atomic
 * update (`balance >= amount` + `$inc` in one step), so concurrent
 * withdrawals can never overspend — same pattern as the transfer debit.
 * The ledger append is serialized per customer like every other entry.
 */
exports.withdraw = asyncHandler(async (req, res) => {
  const customerId = req.user.user.id;
  const amount = Number(req.body.amount);

  const customer = await Customer.findOneAndUpdate(
    { _id: customerId, balance: { $gte: amount } },
    { $inc: { balance: -amount } },
    { new: true }
  );
  if (!customer) throw new AppError('Insufficient balance', 400);

  await ledgerQueue.enqueue(String(customerId), () =>
    recordTransaction({ customerId, type: 'withdraw', amount })
  );

  res.status(200).json({
    success: true,
    message: `Withdrawn ${amount} from your wallet`,
    balance: customer.balance,
  });
});

/**
 * POST /api/deposit
 * Add money to the caller's own wallet. The credit is a single atomic $inc,
 * and the ledger append is serialized per customer like transfer entries,
 * so the hash chain keeps a single writer.
 */
exports.deposit = asyncHandler(async (req, res) => {
  const customerId = req.user.user.id;
  const amount = Number(req.body.amount);

  const customer = await Customer.findByIdAndUpdate(
    customerId,
    { $inc: { balance: amount } },
    { new: true }
  );
  if (!customer) throw new AppError('Customer not found', 404);

  await ledgerQueue.enqueue(String(customerId), () =>
    recordTransaction({ customerId, type: 'deposit', amount })
  );

  res.status(200).json({
    success: true,
    message: `Deposited ${amount} to your wallet`,
    balance: customer.balance,
  });
});

/**
 * GET /api/transfers?page=&limit= — the customer's sent and received
 * transfers, newest first, paginated (defaults: page 1, 50 per page).
 */
exports.listTransfers = asyncHandler(async (req, res) => {
  const id = req.user.user.id;
  const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 100);
  const filter = { $or: [{ sender_id: id }, { receiver_id: id }] };

  const [transfers, total] = await Promise.all([
    Transfer.find(filter)
      .sort({ created_at: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate('sender_id', 'name email')
      .populate('receiver_id', 'name email'),
    Transfer.countDocuments(filter),
  ]);

  res.json({
    success: true,
    transfers,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  });
});
