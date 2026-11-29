
import React, { useState } from 'react';
import { Link2, Plus, RefreshCw, ShieldCheck } from 'lucide-react';
import Notice from '../components/Notice';
import { api } from '../services/api';

export default function AdminReferrals() {
  const [ids, setIds] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  const addIds = async (event) => {
    event.preventDefault();
    setError('');
    setResult(null);

    const traderIds = [...new Set(
      ids.split(/[\s,;]+/).map((id) => id.trim()).filter(Boolean)
    )];

    if (!traderIds.length) {
      setError('Enter at least one Quotex Trader ID.');
      return;
    }

    const invalid = traderIds.filter(
      (id) => !/^[0-9]{4,15}$/.test(id)
    );

    if (invalid.length) {
      setError(`Invalid Trader IDs: ${invalid.join(', ')}. IDs must contain 4–15 digits.`);
      return;
    }

    setBusy(true);

    try {
      const response = await api.addReferredTraders(traderIds);
      setResult(response);
      setIds('');
    } catch (err) {
      setError(err.message || 'Unable to add referred trader IDs.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page-content">
      <div className="page-heading">
        <div>
          <div className="eyebrow">REFERRAL MANAGEMENT</div>
          <h1>Referred traders</h1>
          <p>Manage the Quotex Trader IDs eligible for platform verification.</p>
        </div>
        <div className="heading-actions">
          <span className="subtle-tag">
            <ShieldCheck size={14} /> Admin access
          </span>
        </div>
      </div>

      {error && <Notice type="error">{error}</Notice>}

      {result && (
        <Notice type="info">
          Successfully added {result.added} ID(s). {result.already_present} ID(s) were already present.
        </Notice>
      )}

      <section className="panel">
        <div className="panel-heading">
          <div>
            <h2>Add referred Trader IDs</h2>
            <p>Enter one or multiple IDs separated by commas, spaces or new lines.</p>
          </div>
          <span className="panel-icon">
            <Link2 size={18} />
          </span>
        </div>

        <form onSubmit={addIds}>
          <div className="form-field">
            <label htmlFor="trader-ids">Quotex Trader IDs</label>
            <textarea
              id="trader-ids"
              rows={7}
              value={ids}
              onChange={(event) => setIds(event.target.value)}
              placeholder={'12345678\n87654321\n11223344'}
              disabled={busy}
            />
            <small>Each ID must contain 4–15 digits. Duplicate IDs are automatically removed.</small>
          </div>

          <div className="heading-actions">
            <button className="primary-button" type="submit" disabled={busy}>
              {busy ? <RefreshCw size={16} /> : <Plus size={16} />}
              {busy ? 'Adding IDs...' : 'Add referred IDs'}
            </button>
            <button
              className="secondary-button"
              type="button"
              onClick={() => {
                setIds('');
                setError('');
                setResult(null);
              }}
              disabled={busy}
            >
              Clear
            </button>
          </div>
        </form>
      </section>

      <section className="panel">
        <div className="panel-heading">
          <div>
            <h2>How referral verification works</h2>
            <p>Your existing backend eligibility rules remain unchanged.</p>
          </div>
        </div>

        <div className="outcome-list">
          <div>
            <span>1. Add a Quotex Trader ID to the referral list.</span>
          </div>
          <div>
            <span>2. The trader's existing account must have the matching ID.</span>
          </div>
          <div>
            <span>3. The backend marks the account verified when the IDs match.</span>
          </div>
        </div>
      </section>
    </div>
  );
}
