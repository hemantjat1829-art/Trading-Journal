import React from 'react';
export default function StatCard({ label, value, note, icon: Icon, tone = 'gold' }) {
  return <article className="stat-card"><div className="stat-top"><span>{label}</span><span className={`stat-icon ${tone}`}>{Icon && <Icon size={17}/>}</span></div><div className="stat-value">{value}</div>{note && <div className="stat-note">{note}</div>}</article>;
}
