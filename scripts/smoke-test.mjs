#!/usr/bin/env node
// API smoke test for the Bank System backend.
// Exercises the full flow: register -> login -> submit loan -> loan data ->
// pay EMI -> pay lump sum -> P2P transfer -> user data -> contact us, plus
// common error paths.
//
// Usage:
//   node scripts/smoke-test.mjs                      # uses http://localhost:5000/api
//   BASE_URL=http://myhost:5000/api node scripts/smoke-test.mjs
//
// The test is repeatable: it uses a unique loan name per run and deletes its
// test user + loans when finished (best-effort, via MongoDB). Set DB_URL when
// it differs from the default below. If cleanup can't connect, the test still
// passes/fails on its API checks and prints a warning.
//
// Uses Node's built-in fetch (Node 18+) and mongoose (root devDependency).

import mongoose from 'mongoose';

const BASE_URL = process.env.BASE_URL || 'http://localhost:5000/api';
const DB_URL = process.env.DB_URL || 'mongodb://127.0.0.1:27017/bank-system';
const EMAIL = `smoke-test-${Date.now()}@bank.com`;
const PASSWORD = 'Smoke@123';
const LOAN_NAME = `Smoke Loan ${Date.now()}`;
let USER_ID = null;

let passed = 0;
let failed = 0;

function ok(name, cond, detail = '') {
  if (cond) {
    passed++;
    console.log(`  PASS  ${name}`);
  } else {
    failed++;
    console.log(`  FAIL  ${name} ${detail}`);
  }
}

async function req(path, { method = 'GET', body, token } = {}) {
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined
  });
  let data = null;
  try { data = await res.json(); } catch { /* non-JSON */ }
  return { status: res.status, data };
}

console.log(`Smoke test against ${BASE_URL}\n`);

// 1. Register a fresh user
console.log('Register / login:');
let r = await req('/register', {
  method: 'POST',
  body: { name: 'Smoke Test', email: EMAIL, password: PASSWORD, phone: '9876543210' }
});
ok('register returns 200', r.status === 200, `got ${r.status}`);
const token = r.data?.token;
ok('register returns a token', typeof token === 'string' && token.length > 0);

r = await req('/register', {
  method: 'POST',
  body: { name: 'Smoke Test', email: EMAIL, password: PASSWORD, phone: '9876543210' }
});
ok('duplicate register returns 409', r.status === 409, `got ${r.status}`);

r = await req('/login', { method: 'POST', body: { email: EMAIL, password: PASSWORD } });
ok('login returns 200 + token', r.status === 200 && r.data?.token, `got ${r.status}`);

r = await req('/login', { method: 'POST', body: { email: EMAIL, password: 'WrongPass1!' } });
ok('login with wrong password returns 400', r.status === 400, `got ${r.status}`);

r = await req('/login', { method: 'POST', body: { email: 'nobody@bank.com', password: 'WrongPass1!' } });
ok('login with unknown email returns 404', r.status === 404, `got ${r.status}`);

// 2. Auth guards
console.log('\nAuth guards:');
r = await req('/loan-data');
ok('loan-data without token returns 403', r.status === 403, `got ${r.status}`);
r = await req('/user-data', { token: 'not-a-real-token' });
ok('user-data with bad token returns 403', r.status === 403, `got ${r.status}`);

// 3. Loans
console.log('\nLoan flow:');
r = await req('/submit-loan', {
  method: 'POST',
  token,
  body: { loan_name: LOAN_NAME, loan_amount: 100000, loan_period: 2, rate_of_interest: 10 }
});
ok('submit-loan returns 200', r.status === 200, `got ${r.status}`);
const { total_amount, monthly_emi } = r.data?.loan || {};
ok('submit-loan returns monthly_emi', typeof monthly_emi === 'number' && monthly_emi > 0, JSON.stringify(r.data));

r = await req('/submit-loan', {
  method: 'POST',
  token,
  body: { loan_name: LOAN_NAME, loan_amount: 100000, loan_period: 2, rate_of_interest: 10 }
});
ok('duplicate loan name returns 409', r.status === 409, `got ${r.status}`);

r = await req('/loan-data', { token });
ok('loan-data returns the new loan', r.status === 200 && r.data?.loans?.some(l => l.loan_name === LOAN_NAME), `got ${r.status}`);
const loanId = r.data?.loans?.find(l => l.loan_name === LOAN_NAME)?._id;

r = await req('/pay-loan', { method: 'POST', token, body: { loanId, numEMIs: 1 } });
ok('pay-loan (1 EMI) returns 200', r.status === 200, `got ${r.status}`);
ok('pay-loan decrements emi_left', r.data?.loan && r.data.loan.emi_left === 23, JSON.stringify(r.data?.loan && { emi_left: r.data.loan.emi_left }));
ok('monthly EMI matches modal value', Math.abs((r.data?.loan?.monthly_emi ?? monthly_emi) - monthly_emi) < 1);

r = await req('/pay-lumpsum', { method: 'POST', token, body: { loanId, amount: 5000 } });
ok('pay-lumpsum returns 200', r.status === 200, `got ${r.status}`);
ok('pay-lumpsum reduces balance', r.data?.loan && r.data.loan.balance_amount === total_amount - monthly_emi - 5000, JSON.stringify(r.data));

// 4. User data + contact
console.log('\nProfile & contact:');
r = await req('/user-data', { token });
USER_ID = r.data?._id ?? null;
ok('user-data returns profile', r.status === 200 && r.data?.email === EMAIL, `got ${r.status}`);
ok('user-data includes the loan', Array.isArray(r.data?.loans) && r.data.loans.length === 1);

r = await req('/contact-us', {
  method: 'POST',
  token,
  body: { name: 'Smoke Test', email: EMAIL, subject: 'Test', message: 'Hello from smoke test' }
});
ok('contact-us returns 200', r.status === 200, `got ${r.status}`);

// 5. P2P transfers — against a second smoke account so real users stay untouched
console.log('\nTransfers:');
const RECEIVER_EMAIL = `smoke-receiver-${Date.now()}@bank.com`;
let RECEIVER_ID = null;

r = await req('/register', {
  method: 'POST',
  body: { name: 'Smoke Receiver', email: RECEIVER_EMAIL, password: PASSWORD, phone: '9876543211' }
});
ok('receiver registers', r.status === 200, `got ${r.status}`);
const receiverToken = r.data?.token;

r = await req('/transfer', {
  method: 'POST',
  token,
  body: { receiverEmail: RECEIVER_EMAIL, amount: 2500, note: 'smoke' }
});
ok('transfer returns 200', r.status === 200, `got ${r.status}`);
ok('sender balance debited (10000 -> 7500)', r.data?.transfer?.sender_balance === 7500, JSON.stringify(r.data?.transfer));

r = await req('/transfer', { method: 'POST', token, body: { receiverEmail: RECEIVER_EMAIL, amount: 99999 } });
ok('transfer over balance returns 400', r.status === 400, `got ${r.status}`);

r = await req('/transfer', { method: 'POST', token, body: { receiverEmail: EMAIL, amount: 100 } });
ok('self-transfer returns 400', r.status === 400, `got ${r.status}`);

r = await req('/transfer', { method: 'POST', token, body: { receiverEmail: 'nobody@bank.com', amount: 100 } });
ok('transfer to unknown email returns 404', r.status === 404, `got ${r.status}`);

r = await req('/transfers', { token });
ok('sender sees the transfer', r.status === 200 && r.data?.transfers?.length === 1, `got ${r.status}`);

r = await req('/transfers', { token: receiverToken });
ok('receiver sees the transfer', r.status === 200 && r.data?.transfers?.length === 1, `got ${r.status}`);

// Deposit into the sender's wallet (7500 after the transfer + 5000 deposit = 12500)
r = await req('/deposit', { method: 'POST', token, body: { amount: 5000 } });
ok('deposit returns 200', r.status === 200, `got ${r.status}`);
ok('deposit credits the balance (7500 -> 12500)', r.data?.balance === 12500, JSON.stringify(r.data));

r = await req('/deposit', { method: 'POST', token, body: { amount: -5 } });
ok('negative deposit returns 400', r.status === 400, `got ${r.status}`);

// Withdraw from the sender's wallet (12500 after the deposit - 2000 = 10500)
r = await req('/withdraw', { method: 'POST', token, body: { amount: 2000 } });
ok('withdraw returns 200', r.status === 200, `got ${r.status}`);
ok('withdraw debits the balance (12500 -> 10500)', r.data?.balance === 10500, JSON.stringify(r.data));

r = await req('/withdraw', { method: 'POST', token, body: { amount: 99999 } });
ok('withdraw over balance returns 400', r.status === 400, `got ${r.status}`);

r = await req('/withdraw', { method: 'POST', token, body: { amount: -5 } });
ok('negative withdraw returns 400', r.status === 400, `got ${r.status}`);

r = await req('/ledger', { token });
ok('ledger lists the transfer_out entry', r.status === 200 && r.data?.transactions?.some((t) => t.type === 'transfer_out'), `got ${r.status}`);
ok('ledger lists the deposit entry', r.status === 200 && r.data?.transactions?.some((t) => t.type === 'deposit'), `got ${r.status}`);
ok('ledger lists the withdraw entry', r.status === 200 && r.data?.transactions?.some((t) => t.type === 'withdraw'), `got ${r.status}`);

r = await req('/ledger/verify', { token });
ok('ledger chain verifies after the transfer + deposit + withdrawal', r.status === 200 && r.data?.valid === true, JSON.stringify(r.data));

r = await req('/ledger?limit=1', { token });
ok('ledger respects limit + reports pagination', r.status === 200 && r.data?.transactions?.length === 1 && r.data?.pagination?.limit === 1 && r.data?.pagination?.total > 1, JSON.stringify(r.data?.pagination));

r = await req('/transfers?limit=1', { token });
ok('transfers respects limit + reports pagination', r.status === 200 && r.data?.transfers?.length === 1 && r.data?.pagination?.total === 1, JSON.stringify(r.data?.pagination));

r = await req('/user-data', { token: receiverToken });
RECEIVER_ID = r.data?._id ?? null;

// Best-effort cleanup: remove the test user and their loans so the next run
// starts from a clean database (and works even if this run failed).
async function cleanup() {
  try {
    await mongoose.connect(DB_URL, { serverSelectionTimeoutMS: 3000 });
    const db = mongoose.connection.db;
    const ids = [USER_ID, RECEIVER_ID].filter(Boolean).map((id) => new mongoose.Types.ObjectId(id));
    if (ids.length) {
      await db.collection('loans').deleteMany({ customer_id: { $in: ids } });
      await db.collection('transactions').deleteMany({ customer_id: { $in: ids } });
      await db.collection('transfers').deleteMany({ $or: [{ sender_id: { $in: ids } }, { receiver_id: { $in: ids } }] });
    }
    await db.collection('customers').deleteMany({ email: { $in: [EMAIL, RECEIVER_EMAIL] } });
    await mongoose.disconnect();
    console.log(`Cleaned up test data (${EMAIL}, ${RECEIVER_EMAIL})`);
  } catch (e) {
    console.warn(`WARN: could not clean up test data (${e.message}). Set DB_URL if it differs from ${DB_URL}.`);
  }
}

await cleanup();

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
