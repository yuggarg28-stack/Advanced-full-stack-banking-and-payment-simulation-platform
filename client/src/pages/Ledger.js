import React, { useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import { fetchLedger, verifyLedger } from '../services/loanServices';
import '../styles/Ledger.css';

const TYPE_LABELS = {
  loan: 'Loan created',
  emi: 'EMI payment',
  lumpsum: 'Lump sum',
  deposit: 'Deposit',
  withdraw: 'Withdrawal',
  transfer_out: 'Transfer out',
  transfer_in: 'Transfer in',
};

const Ledger = () => {
  const [transactions, setTransactions] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [checking, setChecking] = useState(false);
  const [check, setCheck] = useState(null);

  const load = async (p) => {
    const res = await fetchLedger(p);
    setTransactions(res.transactions || []);
    setPagination(res.pagination || null);
    setLoading(false);
  };

  useEffect(() => {
    load(page);
  }, [page]);

  const handleVerify = async () => {
    setChecking(true);
    try {
      setCheck(await verifyLedger());
    } catch (error) {
      toast.error(error.response?.data?.msg || 'Verification failed');
    } finally {
      setChecking(false);
    }
  };

  if (loading) {
    return (
      <center><span className="loader"></span></center>
    );
  }

  return (
    <div className="ledger-page">
      <center><h2 className="mt-3">Ledger</h2></center>

      <div className="d-flex justify-content-between align-items-center mt-3 ledger-header">
        <p className="text-muted mb-0">
          Every money movement is SHA-256 chained to the previous one. Edit, delete or insert any
          entry and the verification below will flag it.
        </p>
        <button
          type="button"
          className="btn btn-outline-primary rounded-0 ledger-verify-btn"
          onClick={handleVerify}
          disabled={checking || transactions.length === 0}
        >
          {checking ? 'Checking…' : 'Verify integrity'}
        </button>
      </div>

      {check && (
        <div className={`alert mt-3 ${check.valid ? 'alert-success' : 'alert-danger'}`} role="alert">
          {check.valid ? `✓ ${check.message}` : `✗ ${check.message}`}
        </div>
      )}

      {transactions.length === 0 ? (
        <p className="text-muted mt-4">
          No ledger entries yet. Submit a loan, make a payment or send a transfer and it will appear here.
        </p>
      ) : (
        <div className="table-responsive mt-3">
          <table className="table table-striped mb-0">
            <thead>
              <tr>
                <th>#</th>
                <th>Date</th>
                <th>Type</th>
                <th>Amount</th>
                <th>Hash</th>
              </tr>
            </thead>
            <tbody>
              {transactions.map((t) => (
                <tr key={t._id}>
                  <td>{t.index}</td>
                  <td>{new Date(t.payment_date).toLocaleString()}</td>
                  <td>
                    <span className={`badge ledger-badge ${t.type === 'transfer_in' || t.type === 'deposit' ? 'text-bg-success' : t.type === 'transfer_out' || t.type === 'lumpsum' || t.type === 'withdraw' ? 'text-bg-warning' : 'text-bg-primary'}`}>
                      {TYPE_LABELS[t.type] || t.type}
                    </span>
                  </td>
                  <td>
                    {t.payment_amount != null ? `₹ ${Number(t.payment_amount).toLocaleString('en-IN')}` : '—'}
                  </td>
                  <td><code className="ledger-hash">{String(t.hash).slice(0, 12)}…</code></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {pagination && pagination.totalPages > 1 && (
        <div className="d-flex justify-content-between align-items-center mt-3">
          <button
            type="button"
            className="btn btn-outline-secondary btn-sm rounded-0"
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
          >
            Prev
          </button>
          <span className="text-muted small">
            Page {page} of {pagination.totalPages} · {pagination.total} entries
          </span>
          <button
            type="button"
            className="btn btn-outline-secondary btn-sm rounded-0"
            disabled={page >= pagination.totalPages}
            onClick={() => setPage(page + 1)}
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
};

export default Ledger;
