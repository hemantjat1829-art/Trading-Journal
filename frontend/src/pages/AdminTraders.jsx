
import React, { useCallback, useEffect, useState } from 'react';
import {
  Search,
  RefreshCw,
  Users,
  ShieldCheck,
  ShieldAlert,
  Power,
} from 'lucide-react';
import Notice from '../components/Notice';
import { api } from '../services/api';

const money = (value) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(Number(value) || 0);

export default function AdminTraders() {
  const [traders, setTraders] = useState([]);
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [busy, setBusy] = useState(true);
  const [updatingId, setUpdatingId] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const load = useCallback(async (query = '') => {
    setBusy(true);
    setError('');

    try {
      const result = await api.adminUsers(query);
      setTraders(Array.isArray(result) ? result : []);
    } catch (err) {
      setError(err.message || 'Unable to load trader accounts.');
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleSearch = (event) => {
    event.preventDefault();
    setAppliedSearch(search.trim());
    load(search.trim());
  };

  const handleStatus = async (trader) => {
    const action = trader.is_active ? 'deactivate' : 'activate';

    if (!window.confirm(`Are you sure you want to ${action} this account?`)) {
      return;
    }

    setUpdatingId(trader.id);
    setError('');
    setMessage('');

    try {
      await api.updateUserStatus(trader.id, !trader.is_active);
      setTraders((current) =>
        current.map((item) =>
          item.id === trader.id
            ? { ...item, is_active: !item.is_active }
            : item
        )
      );
      setMessage(`Account ${action}d successfully.`);
    } catch (err) {
      setError(err.message || 'Unable to update account status.');
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="page-content">
      <div className="page-heading">
        <div>
          <div className="eyebrow">ACCOUNT MANAGEMENT</div>
          <h1>All traders</h1>
          <p>View trader profiles, referral status and account activity.</p>
        </div>

        <div className="heading-actions">
          <span className="subtle-tag">
            <Users size={14} /> {traders.length} shown
          </span>
          <button
            className="icon-button"
            onClick={() => load(appliedSearch)}
            disabled={busy}
            title="Refresh traders"
          >
            <RefreshCw size={17} />
          </button>
        </div>
      </div>

      {error && <Notice type="error">{error}</Notice>}
      {message && <Notice type="info">{message}</Notice>}

      <section className="panel table-panel">
        <div className="panel-heading">
          <div>
            <h2>Trader directory</h2>
            <p>Search by email address or Quotex trader ID.</p>
          </div>
        </div>

        <form className="heading-actions" onSubmit={handleSearch}>
          <div className="search-field">
            <Search size={17} />
            <input
              type="search"
              placeholder="Search traders..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          <button className="primary-button" type="submit" disabled={busy}>
            Search
          </button>
        </form>

        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>TRADER</th>
                <th>QUOTEX ID</th>
                <th>ROLE</th>
                <th>VERIFICATION</th>
                <th>ACCOUNT</th>
                <th>TRADES</th>
                <th>NET P&amp;L</th>
                <th>ACTION</th>
              </tr>
            </thead>

            <tbody>
              {busy ? (
                <tr>
                  <td colSpan="8">Loading trader accounts...</td>
                </tr>
              ) : traders.length === 0 ? (
                <tr>
                  <td colSpan="8">
                    No trader accounts found.
                  </td>
                </tr>
              ) : (
                traders.map((trader) => (
                  <tr key={trader.id}>
                    <td>
                      <strong>{trader.email}</strong>
                      <div className="table-subtext">
                        Joined{' '}
                        {trader.created_at
                          ? new Date(trader.created_at).toLocaleDateString('en-IN')
                          : '—'}
                      </div>
                    </td>

                    <td>{trader.quotex_trader_id || '—'}</td>

                    <td>
                      <span className="subtle-tag">
                        {trader.role}
                      </span>
                    </td>

                    <td>
                      {trader.verified ? (
                        <span className="positive status-label">
                          <ShieldCheck size={14} /> Verified
                        </span>
                      ) : (
                        <span className="negative status-label">
                          <ShieldAlert size={14} /> Not verified
                        </span>
                      )}
                    </td>

                    <td>
                      <span className={trader.is_active ? 'positive' : 'negative'}>
                        {trader.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>

                    <td>{Number(trader.trade_count || 0).toLocaleString('en-IN')}</td>

                    <td className={Number(trader.net_pnl) >= 0 ? 'positive' : 'negative'}>
                      {money(trader.net_pnl)}
                    </td>

                    <td>
                      <button
                        type="button"
                        className="icon-button"
                        title={trader.is_active ? 'Deactivate account' : 'Activate account'}
                        disabled={updatingId === trader.id || trader.role === 'admin'}
                        onClick={() => handleStatus(trader)}
                      >
                        <Power size={16} />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <div className="page-footnote">
        <span><i className="live-dot" /> Live account directory</span>
        <span>Account controls are administrator-only</span>
      </div>
    </div>
  );
}
