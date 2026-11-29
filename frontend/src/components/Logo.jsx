import React from 'react';
export default function Logo({ compact = false }) {
  return <div className="brand"><div className="brand-mark">RR<span>.</span></div>{!compact && <div className="brand-copy"><strong>RRTradingJournal</strong><small>TRADE WITH INTENTION</small></div>}</div>;
}
