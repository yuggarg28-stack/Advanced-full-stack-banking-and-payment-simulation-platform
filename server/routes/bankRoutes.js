const express = require('express');
const router = express.Router();
const { submitLoan, loanData, payLump, payEmi } = require('../controllers/bankController');
const { getLedger, verifyLedger } = require('../controllers/ledgerController');
const { loanInsight, loanPlan } = require('../controllers/dsaController');
const { transfer, listTransfers, deposit, withdraw } = require('../controllers/transferController');
const { createPayment, transitionPayment, listPayments } = require('../controllers/paymentController');
const validateToken = require('../middleware/auth');
const rateLimit = require('../middleware/rateLimit');
const { validate, loanSubmitRules, payEmiRules, payLumpRules, loanPlanRules, transferRules, depositRules, withdrawRules } = require('../middleware/validators');

// Payment endpoints are rate-limited per authenticated user (sliding window
// log, dsa/slidingWindowRateLimiter.js) to blunt abuse/automation.
const userKey = (req) => String(req.user.user.id);
const payLimit = rateLimit({ limit: 60, windowMs: 60 * 1000, keyFn: userKey });

router.post('/submit-loan', validateToken, validate(loanSubmitRules), submitLoan);
router.get('/loan-data', validateToken, loanData);
router.post('/pay-loan', validateToken, payLimit, validate(payEmiRules), payEmi);
router.post('/pay-lumpsum', validateToken, payLimit, validate(payLumpRules), payLump);
router.post('/transfer', validateToken, payLimit, validate(transferRules), transfer);
router.post('/deposit', validateToken, payLimit, validate(depositRules), deposit);
router.post('/withdraw', validateToken, payLimit, validate(withdrawRules), withdraw);
router.get('/transfers', validateToken, listTransfers);
router.post('/payments', validateToken, payLimit, createPayment);
router.patch('/payments/:paymentId', validateToken, payLimit, transitionPayment);
router.get('/payments', validateToken, listPayments);

// Hash-chained transaction ledger (dsa/hashChain.js) — audit trail + integrity check.
router.get('/ledger', validateToken, getLedger);
router.get('/ledger/verify', validateToken, verifyLedger);

// DSA-powered endpoints
router.get('/loan/:loanId/insight', validateToken, loanInsight);
router.post('/loan/plan', validateToken, validate(loanPlanRules), loanPlan);

module.exports = router;
