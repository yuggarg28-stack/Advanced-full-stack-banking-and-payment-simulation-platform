import React, { useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import { fetchFraudRings, fetchDuplicates, fetchTopLoans, fetchAccountLink, fetchCustomerIndex } from '../services/loanServices';
import '../styles/AdminHome.css';

const AdminHome = () => {
  const [fraud, setFraud] = useState(null);
  const [duplicates, setDuplicates] = useState(null);
  const [topLoans, setTopLoans] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [linkFrom, setLinkFrom] = useState('');
  const [linkTo, setLinkTo] = useState('');
  const [linking, setLinking] = useState(false);
  const [linkResult, setLinkResult] = useState(null);
  const [linkError, setLinkError] = useState(null);
  const [indexEmail, setIndexEmail] = useState('');
  const [indexing, setIndexing] = useState(false);
  const [indexResult, setIndexResult] = useState(null);
  const [indexError, setIndexError] = useState(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [f, d, t] = await Promise.all([fetchFraudRings(), fetchDuplicates(), fetchTopLoans(10)]);
      setFraud(f);
      setDuplicates(d);
      setTopLoans(t);
    } catch (err) {
      setError(err.response?.data?.msg || 'Failed to load admin data');
      toast.error(err.response?.data?.msg || 'Failed to load admin data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleLink = async (e) => {
    e.preventDefault();
    setLinking(true);
    setLinkResult(null);
    setLinkError(null);
    try {
      setLinkResult(await fetchAccountLink(linkFrom, linkTo));
    } catch (err) {
      setLinkError(err.response?.data?.msg || 'Link query failed');
    } finally {
      setLinking(false);
    }
  };

  const handleIndexLookup = async (e) => {
    e.preventDefault();
    setIndexing(true);
    setIndexResult(null);
    setIndexError(null);
    try {
      setIndexResult(await fetchCustomerIndex(indexEmail));
    } catch (err) {
      setIndexError(err.response?.data?.msg || 'Lookup failed');
    } finally {
      setIndexing(false);
    }
  };

  const logout = () => {
    localStorage.removeItem('token');
    window.location.href = '/login';
  };

  if (loading) {
    return (
      <center><span className="loader"></span></center>
    );
  }

  return (
    <div className="admin-dashboard container-fluid mt-3">
      <div className="d-flex justify-content-between align-items-center">
        <h2 className="mb-0">Admin Dashboard</h2>
        <div>
          <button type="button" className="btn btn-outline-primary rounded-0 me-2" onClick={load}>
            Refresh
          </button>
          <button type="button" className="btn btn-outline-danger rounded-0" onClick={logout}>
            Logout
          </button>
        </div>
      </div>

      {error && (
        <div className="alert alert-danger mt-3" role="alert">{error}</div>
      )}

      <div className="row mt-4">
        <div className="col-lg-7 mb-4">
          <div className="card admin-card h-100">
            <div className="card-body">
              <h5 className="card-title">
                Fraud rings <small className="text-muted">(DFS cycle detection)</small>
              </h5>
              {fraud?.graph && (
                <p className="small text-muted mb-2">
                  {fraud.graph.customers} customers · {fraud.graph.edges} edges ({fraud.graph.transferEdges} from
                  transfers) · {fraud.graph.components} components
                </p>
              )}
              {!fraud?.rings || fraud.rings.length === 0 ? (
                <p className="text-muted mb-0">No rings detected — the graph is acyclic.</p>
              ) : (
                fraud.rings.map((ring, i) => (
                  <div key={i} className="border rounded p-2 mb-2">
                    <div className="badge text-bg-danger mb-1">Ring · {ring.size} accounts</div>
                    <div className="ring-cycle">{ring.cycle.join(' → ')}</div>
                    <ul className="list-unstyled small mb-0 mt-1">
                      {ring.members.map((m) => (
                        <li key={String(m._id)}>
                          {m.name} &lt;{m.email}&gt;{m.phone ? ` · ${m.phone}` : ''}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        <div className="col-lg-5 mb-4">
          <div className="card admin-card h-100">
            <div className="card-body">
              <h5 className="card-title">
                Duplicate customers <small className="text-muted">(union-find)</small>
              </h5>
              {duplicates && (
                <p className="small text-muted mb-2">{duplicates.scanned} customers scanned</p>
              )}
              {!duplicates?.clusters || duplicates.clusters.length === 0 ? (
                <p className="text-muted mb-0">No duplicate clusters found.</p>
              ) : (
                duplicates.clusters.map((cluster, i) => (
                  <div key={i} className="border rounded p-2 mb-2">
                    <div>
                      <span className="badge text-bg-warning">Cluster · {cluster.size} accounts</span>{' '}
                      <span className="small text-muted">via {cluster.via}</span>
                    </div>
                    <ul className="list-unstyled small mb-0 mt-1">
                      {cluster.customers.map((c) => (
                        <li key={String(c._id)}>
                          {c.name} &lt;{c.email}&gt;{c.phone ? ` · ${c.phone}` : ''}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="row">
        <div className="col-12 mb-4">
          <div className="card admin-card">
            <div className="card-body">
              <h5 className="card-title">
                Account link <small className="text-muted">(BFS shortest path)</small>
              </h5>
              <form className="row g-2 align-items-end" onSubmit={handleLink}>
                <div className="col-md-4">
                  <label htmlFor="linkFrom" className="form-label small mb-1"><strong>From email</strong></label>
                  <input
                    id="linkFrom"
                    type="email"
                    className="form-control rounded-0"
                    placeholder="a@bank.com"
                    value={linkFrom}
                    onChange={(e) => setLinkFrom(e.target.value)}
                    required
                  />
                </div>
                <div className="col-md-4">
                  <label htmlFor="linkTo" className="form-label small mb-1"><strong>To email</strong></label>
                  <input
                    id="linkTo"
                    type="email"
                    className="form-control rounded-0"
                    placeholder="b@bank.com"
                    value={linkTo}
                    onChange={(e) => setLinkTo(e.target.value)}
                    required
                  />
                </div>
                <div className="col-md-4">
                  <button type="submit" className="btn btn-outline-primary rounded-0 w-100" disabled={linking}>
                    {linking ? 'Searching…' : 'Find link'}
                  </button>
                </div>
              </form>
              {linkError && (
                <div className="alert alert-danger mt-3 mb-0" role="alert">{linkError}</div>
              )}
              {linkResult && !linkError && (
                <div className="alert alert-info mt-3 mb-0" role="alert">
                  {linkResult.linked ? (
                    <>
                      Connected in <strong>{linkResult.distance}</strong> hop{linkResult.distance === 1 ? '' : 's'}:{' '}
                      {linkResult.path.join(' → ')}
                    </>
                  ) : (
                    linkResult.message
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="row">
        <div className="col-12 mb-4">
          <div className="card admin-card">
            <div className="card-body">
              <h5 className="card-title">
                Customer index <small className="text-muted">(hash table, O(1) lookup)</small>
              </h5>
              <form className="row g-2 align-items-end" onSubmit={handleIndexLookup}>
                <div className="col-md-8">
                  <label htmlFor="indexEmail" className="form-label small mb-1"><strong>Email</strong></label>
                  <input
                    id="indexEmail"
                    type="email"
                    className="form-control rounded-0"
                    placeholder="customer@bank.com"
                    value={indexEmail}
                    onChange={(e) => setIndexEmail(e.target.value)}
                    required
                  />
                </div>
                <div className="col-md-4">
                  <button type="submit" className="btn btn-outline-primary rounded-0 w-100" disabled={indexing}>
                    {indexing ? 'Looking up…' : 'Look up'}
                  </button>
                </div>
              </form>
              {indexError && (
                <div className="alert alert-danger mt-3 mb-0" role="alert">{indexError}</div>
              )}
              {indexResult && !indexError && (
                <div className="mt-3">
                  <span className={`badge mb-2 ${indexResult.source === 'index' ? 'text-bg-success' : 'text-bg-warning'}`}>
                    {indexResult.source === 'index'
                      ? 'O(1) index hit'
                      : 'Miss — fetched from DB, added to the index'}
                  </span>
                  <div className="border rounded p-2">
                    <strong>{indexResult.customer.name}</strong> &lt;{indexResult.customer.email}&gt;
                    {indexResult.customer.phone ? ` · ${indexResult.customer.phone}` : ''}
                  </div>
                  <p className="small text-muted mt-2 mb-0">
                    index size {indexResult.indexSize} · {indexResult.bucketCount} buckets · load factor {indexResult.load}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="row">
        <div className="col-12 mb-4">
          <div className="card admin-card">
            <div className="card-body">
              <h5 className="card-title">
                Top loans <small className="text-muted">(min-heap top-K, k={topLoans?.k ?? 10})</small>
              </h5>
              {!topLoans?.loans || topLoans.loans.length === 0 ? (
                <p className="text-muted mb-0">No loans found.</p>
              ) : (
                <div className="table-responsive">
                  <table className="table table-striped mb-0">
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>Loan name</th>
                        <th>Loan amount</th>
                        <th>Balance</th>
                        <th>EMIs left</th>
                      </tr>
                    </thead>
                    <tbody>
                      {topLoans.loans.map((loan, i) => (
                        <tr key={i}>
                          <td>{i + 1}</td>
                          <td>{loan.loan_name}</td>
                          <td>₹ {Number(loan.loan_amount).toLocaleString('en-IN')}</td>
                          <td>₹ {Number(loan.balance_amount).toLocaleString('en-IN')}</td>
                          <td>{loan.emi_left}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AdminHome;
