
import React, { useEffect, useState } from 'react';
import {
  Users,
  UserCheck,
  UserCog,
  Link2,
  Activity,
  TrendingUp,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import StatCard from '../components/StatCard';
import Notice from '../components/Notice';
import { api } from '../services/api';

const money = (value) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(Number(value) || 0);

export default function AdminDashboard() {
  const [stats, setStats] = useState(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');

  const load = async () => {
    setBusy(true);
    setError('');

    try {
      const result = await api.adminOverview();
      setStats(result);
    } catch (err) {
      setError(err.message || 'Unable to load platform statistics.');
      setStats(null);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const value = (key) =>
    busy && !stats ? '—' : (stats?.[key] ?? 0).toLocaleString('en-IN');

  return (
    <div className="page-content">
      <div className="page-heading">
        <div>
          <div className="eyebrow">PLATFORM MANAGEMENT</div>
          <h1>Admin overview</h1>
          <p>Monitor your trading network and manage trader accounts.</p>
        </div>

        <div className="heading-actions">
          <span className="subtle-tag">
            <ShieldCheck size={14} /> Administrator
          </span>
          <button
            className="icon-button"
            onClick={load}
            disabled={busy}
            title="Refresh statistics"
          >
            <RefreshCw size={17} />
          </button>
        </div>
      </div>

      {error && <Notice type="error">{error}</Notice>}

      <div className="stats-grid">
        <StatCard
          label="Total traders"
          value={value('users')}
          note="Registered platform accounts"
          icon={Users}
        />
        <StatCard
          label="Verified traders"
          value={value('verified_users')}
          note="Matched with referred IDs"
          icon={UserCheck}
          tone="green"
        />
        <StatCard
          label="Active accounts"
          value={value('active_users')}
          note="Accounts currently enabled"
          icon={UserCog}
        />
        <StatCard
          label="Referred IDs"
          value={value('referred_ids')}
          note="IDs in referral database"
          icon={Link2}
        />
      </div>

      <div className="dashboard-grid">
        <section className="panel">
          <div className="panel-heading">
            <div>
              <h2>Network activity</h2>
              <p>Trading activity across all accounts</p>
            </div>
            <span className="panel-icon">
              <Activity size={18} />
            </span>
          </div>

          <div className="outcome-total">
            <strong>{value('trade_count')}</strong>
            <span>Total recorded trades</span>
          </div>
          <div className="chart-footer">
            <span>All trader accounts</span>
            <span>Platform-wide</span>
          </div>
        </section>

        <section className="panel">
          <div className="panel-heading">
            <div>
              <h2>Network net P&amp;L</h2>
              <p>Combined live-account performance</p>
            </div>
            <span className="panel-icon">
              <TrendingUp size={18} />
            </span>
          </div>

          <div className="outcome-total">
            <strong className={
              Number(stats?.network_net_pnl || 0) >= 0
                ? 'positive'
                : 'negative'
            }>
              {busy && !stats ? '—' : money(stats?.network_net_pnl)}
            </strong>
            <span>Combined live net P&amp;L</span>
          </div>
          <div className="chart-footer">
            <span>Live accounts only</span>
            <span>INR</span>
          </div>
        </section>
      </div>

      <section className="panel table-panel">
        <div className="panel-heading">
          <div>
            <h2>Account verification</h2>
            <p>Referral-linked account overview</p>
          </div>
          <span className="subtle-tag">
            {value('pending_verifications')} pending
          </span>
        </div>

        <div className="outcome-list">
          <div>
            <i className="legend-dot green-dot" />
            <span>Verified accounts</span>
            <strong>{value('verified_users')}</strong>
          </div>
          <div>
            <i className="legend-dot gray-dot" />
            <span>Not verified</span>
            <strong>
              {busy && !stats
                ? '—'
                : Math.max(
                    0,
                    Number(stats?.users || 0) -
                      Number(stats?.verified_users || 0)
                  ).toLocaleString('en-IN')}
            </strong>
          </div>
          <div>
            <i className="legend-dot red-dot" />
            <span>Inactive accounts</span>
            <strong>
              {busy && !stats
                ? '—'
                : Math.max(
                    0,
                    Number(stats?.users || 0) -
                      Number(stats?.active_users || 0)
                  ).toLocaleString('en-IN')}
            </strong>
          </div>
        </div>
      </section>

      <div className="page-footnote">
        <span><i className="live-dot" /> Live platform data</span>
        <span>Refresh to update statistics</span>
      </div>
    </div>
  );
}
