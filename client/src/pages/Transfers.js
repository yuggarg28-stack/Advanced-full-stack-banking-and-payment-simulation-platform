import React, { useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import { sendTransfer, fetchTransfers, fetchUserData, deposit, withdraw } from '../services/loanServices';
import '../styles/Transfers.css';

const Transfers = () => {
  const [balance, setBalance] = useState(null);
  const [myId, setMyId] = useState(null);
  const [transfers, setTransfers] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [depositing, setDepositing] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);
  const [form, setForm] = useState({ receiverEmail: '', amount: '', note: '' });
  const [depositAmount, setDepositAmount] = useState('');
  const [withdrawAmount, setWithdrawAmount] = useState('');

  const load = async (p) => {
    const [user, res] = await Promise.all([fetchUserData(), fetchTransfers(p)]);
    setBalance(user ? user.balance : null);
    setMyId(user ? String(user._id) : null);
    setTransfers(res.transfers || []);
    setPagination(res.pagination || null);
    setLoading(false);
  };

  useEffect(() => {
    load(page);
  }, [page]);

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSending(true);
    try {
      const res = await sendTransfer({ ...form, amount: Number(form.amount) });
      toast.success(res.message || 'Transfer sent');
      setForm({ receiverEmail: '', amount: '', note: '' });
      setPage(1);
      await load(1);
    } catch (error) {
      toast.error(error.response?.data?.msg || 'Transfer failed');
    } finally {
      setSending(false);
    }
  };

  const handleDeposit = async (e) => {
    e.preventDefault();
    setDepositing(true);
    try {
      const res = await deposit(Number(depositAmount));
      toast.success(res.message || 'Deposit successful');
      setDepositAmount('');
      setPage(1);
      await load(1);
    } catch (error) {
      toast.error(error.response?.data?.msg || 'Deposit failed');
    } finally {
      setDepositing(false);
    }
  };

  const handleWithdraw = async (e) => {
    e.preventDefault();
    setWithdrawing(true);
    try {
      const res = await withdraw(Number(withdrawAmount));
      toast.success(res.message || 'Withdrawal successful');
      setWithdrawAmount('');
      setPage(1);
      await load(1);
    } catch (error) {
      toast.error(error.response?.data?.msg || 'Withdrawal failed');
    } finally {
      setWithdrawing(false);
    }
  };

  if (loading) {
    return (
      <center><span className="loader"></span></center>
    );
  }

  return (
    <div className="transfers-page">
      <center><h2 className="mt-3">Transfers</h2></center>

      <div className="row mt-4">
        <div className="col-md-5">
          <div className="card transfer-card">
            <div className="card-body">
              <h5 className="card-title">Send money</h5>
              <div className="balance-box mb-3">
                <span className="balance-label">Your balance</span>
                <span className="balance-value">₹ {Number(balance || 0).toLocaleString('en-IN')}</span>
              </div>
              <form onSubmit={handleSubmit}>
                <div className="mb-3">
                  <label htmlFor="receiverEmail"><strong>Receiver email</strong></label>
                  <input
                    type="email"
                    id="receiverEmail"
                    name="receiverEmail"
                    className="form-control rounded-0"
                    placeholder="friend@example.com"
                    value={form.receiverEmail}
                    onChange={handleChange}
                    required
                  />
                </div>
                <div className="mb-3">
                  <label htmlFor="amount"><strong>Amount</strong></label>
                  <input
                    type="number"
                    id="amount"
                    name="amount"
                    className="form-control rounded-0"
                    placeholder="0"
                    min="1"
                    step="any"
                    value={form.amount}
                    onChange={handleChange}
                    required
                  />
                </div>
                <div className="mb-3">
                  <label htmlFor="note"><strong>Note (optional)</strong></label>
                  <input
                    type="text"
                    id="note"
                    name="note"
                    className="form-control rounded-0"
                    placeholder="What's it for?"
                    value={form.note}
                    onChange={handleChange}
                  />
                </div>
                <button type="submit" className="btn btn-primary w-100 rounded-0" disabled={sending}>
                  {sending ? 'Sending…' : 'Transfer'}
                </button>
              </form>
            </div>
          </div>

          <div className="card transfer-card mt-4">
            <div className="card-body">
              <h5 className="card-title">Deposit</h5>
              <form onSubmit={handleDeposit}>
                <div className="mb-3">
                  <label htmlFor="depositAmount"><strong>Amount</strong></label>
                  <input
                    type="number"
                    id="depositAmount"
                    className="form-control rounded-0"
                    placeholder="0"
                    min="1"
                    step="any"
                    value={depositAmount}
                    onChange={(e) => setDepositAmount(e.target.value)}
                    required
                  />
                </div>
                <button type="submit" className="btn btn-success w-100 rounded-0" disabled={depositing}>
                  {depositing ? 'Depositing…' : 'Add to wallet'}
                </button>
              </form>
            </div>
          </div>

          <div className="card transfer-card mt-4">
            <div className="card-body">
              <h5 className="card-title">Withdraw</h5>
              <form onSubmit={handleWithdraw}>
                <div className="mb-3">
                  <label htmlFor="withdrawAmount"><strong>Amount</strong></label>
                  <input
                    type="number"
                    id="withdrawAmount"
                    className="form-control rounded-0"
                    placeholder="0"
                    min="1"
                    step="any"
                    value={withdrawAmount}
                    onChange={(e) => setWithdrawAmount(e.target.value)}
                    required
                  />
                </div>
                <button type="submit" className="btn btn-warning w-100 rounded-0" disabled={withdrawing}>
                  {withdrawing ? 'Withdrawing…' : 'Withdraw'}
                </button>
              </form>
            </div>
          </div>
        </div>

        <div className="col-md-7">
          <div className="card transfer-card">
            <div className="card-body">
              <h5 className="card-title">Transfer history</h5>
              {transfers.length === 0 ? (
                <p className="text-muted mb-0">No transfers yet. Send your first one on the left.</p>
              ) : (
                <div className="table-responsive">
                  <table className="table table-striped mb-0">
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Type</th>
                        <th>With</th>
                        <th>Amount</th>
                        <th>Note</th>
                      </tr>
                    </thead>
                    <tbody>
                      {transfers.map((t) => {
                        const sent = myId && String(t.sender_id?._id) === myId;
                        const other = sent ? t.receiver_id : t.sender_id;
                        return (
                          <tr key={t._id}>
                            <td>{new Date(t.created_at).toLocaleString()}</td>
                            <td>
                              <span className={`badge ${sent ? 'text-bg-danger' : 'text-bg-success'}`}>
                                {sent ? 'Sent' : 'Received'}
                              </span>
                            </td>
                            <td>{other?.name} <small className="text-muted">&lt;{other?.email}&gt;</small></td>
                            <td className={sent ? 'amount-out' : 'amount-in'}>
                              {sent ? '−' : '+'} ₹ {Number(t.amount).toLocaleString('en-IN')}
                            </td>
                            <td>{t.note || '—'}</td>
                          </tr>
                        );
                      })}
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
                    Page {page} of {pagination.totalPages} · {pagination.total} transfers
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
          </div>
        </div>
      </div>
    </div>
  );
};

export default Transfers;
