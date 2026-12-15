import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'react-toastify';
import { fetchUserData, fetchTransfers, deposit } from '../services/loanServices';
import '../styles/HomePage.css';

const HomePage = () => {
  const [user, setUser] = useState(null);
  const [recent, setRecent] = useState([]);
  const [loading, setLoading] = useState(true);
  const [depositAmount, setDepositAmount] = useState('');
  const [depositing, setDepositing] = useState(false);

  useEffect(() => {
    const load = async () => {
      const [u, res] = await Promise.all([fetchUserData(), fetchTransfers(1, 5)]);
      setUser(u);
      setRecent((res.transfers || []).slice(0, 5));
      setLoading(false);
    };
    load();
  }, []);

  if (loading) {
    return (
      <center><span className="loader"></span></center>
    );
  }

  const myId = user ? String(user._id) : null;

  const handleQuickDeposit = async (e) => {
    e.preventDefault();
    setDepositing(true);
    try {
      const res = await deposit(Number(depositAmount));
      toast.success(res.message || 'Deposit successful');
      setDepositAmount('');
      const [u, history] = await Promise.all([fetchUserData(), fetchTransfers(1, 5)]);
      setUser(u);
      setRecent((history.transfers || []).slice(0, 5));
    } catch (error) {
      toast.error(error.response?.data?.msg || 'Deposit failed');
    } finally {
      setDepositing(false);
    }
  };

  return (
    <div className="container mt-4">
      <div className="row">
        <div className="col-md-8 offset-md-2 text-center">
          <h2>Welcome back{user ? `, ${user.name}` : ''}!</h2>
          <p>People's Bank — your trust, our responsibility.</p>
        </div>
      </div>

      <div className="row mt-4">
        <div className="col-md-5">
          <div className="card balance-card text-center">
            <div className="card-body">
              <div className="balance-label">Available balance</div>
              <div className="balance-value">₹ {Number(user?.balance || 0).toLocaleString('en-IN')}</div>
              <form className="mt-3" onSubmit={handleQuickDeposit}>
                <div className="input-group">
                  <input
                    type="number"
                    className="form-control rounded-0"
                    placeholder="Amount"
                    min="1"
                    step="any"
                    value={depositAmount}
                    onChange={(e) => setDepositAmount(e.target.value)}
                    required
                  />
                  <button type="submit" className="btn btn-light rounded-0" disabled={depositing}>
                    {depositing ? 'Depositing…' : 'Deposit'}
                  </button>
                </div>
              </form>
              <Link to="/home/transfers" className="btn btn-outline-light btn-sm rounded-0 mt-2">Send money</Link>
            </div>
          </div>
        </div>
        <div className="col-md-7">
          <div className="card">
            <div className="card-body">
              <div className="d-flex justify-content-between align-items-center">
                <h5 className="card-title mb-0">Recent transfers</h5>
                <Link to="/home/transfers" className="small">See all</Link>
              </div>
              {recent.length === 0 ? (
                <p className="text-muted mt-3 mb-0">No transfers yet. Send your first one from the Transfers page.</p>
              ) : (
                <div className="table-responsive">
                  <table className="table table-striped mb-0 mt-2">
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Type</th>
                        <th>With</th>
                        <th>Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {recent.map((t) => {
                        const sent = myId && String(t.sender_id?._id) === myId;
                        const other = sent ? t.receiver_id : t.sender_id;
                        return (
                          <tr key={t._id}>
                            <td>{new Date(t.created_at).toLocaleDateString()}</td>
                            <td>
                              <span className={`badge ${sent ? 'text-bg-danger' : 'text-bg-success'}`}>
                                {sent ? 'Sent' : 'Received'}
                              </span>
                            </td>
                            <td>{other?.name || other?.email}</td>
                            <td className={sent ? 'amount-out' : 'amount-in'}>
                              {sent ? '−' : '+'} ₹ {Number(t.amount).toLocaleString('en-IN')}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="row mt-4">
        <div className="col-md-4 mb-4">
          <div className="card text-center">
            <div className="card-body">
              <h5 className="card-title">Apply for a Loan</h5>
              <p className="card-text">Apply for a personal or business loan with competitive rates.</p>
              <Link to="/home/loans" className="btn btn-primary">
                Apply Now
              </Link>
            </div>
          </div>
        </div>
        <div className="col-md-4 mb-4">
          <div className="card text-center">
            <div className="card-body">
              <h5 className="card-title">View Your Ledger</h5>
              <p className="card-text">Every payment and transfer, chained and tamper-evident.</p>
              <Link to="/home/ledger" className="btn btn-primary">
                Open Ledger
              </Link>
            </div>
          </div>
        </div>
        <div className="col-md-4 mb-4">
          <div className="card text-center">
            <div className="card-body">
              <h5 className="card-title">Contact Customer Support</h5>
              <p className="card-text">Need assistance? Contact our customer support team.</p>
              <Link to="/home/contact" className="btn btn-primary">
                Contact Us
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default HomePage;
