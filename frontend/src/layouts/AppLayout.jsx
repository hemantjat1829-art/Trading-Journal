import React, { useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { Activity, BarChart3, ChevronDown, CircleHelp, FileUp, LayoutDashboard, LogOut, Menu, Settings, Table2, X } from 'lucide-react';
import Logo from '../components/Logo';
import { useAuth } from '../context/AuthContext';

const links = [
  { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/history', label: 'Trade history', icon: Table2 },
  { to: '/import', label: 'Import trades', icon: FileUp },
];
export default function AppLayout() {
  const [open, setOpen] = useState(false); const { user, logout, isDemo } = useAuth(); const location = useLocation();
  const page = [...links].find(l => l.to === location.pathname)?.label || 'Workspace';
  return <div className="app-shell">
    {open && <button className="mobile-scrim" aria-label="Close menu" onClick={() => setOpen(false)} />}
    <aside className={`sidebar ${open ? 'open' : ''}`}>
      <div className="sidebar-head"><Logo/><button className="icon-button mobile-close" onClick={() => setOpen(false)}><X size={18}/></button></div>
      <div className="workspace-label">WORKSPACE</div>
      <nav className="side-nav">{links.map(({to,label,icon:Icon,end}) => <NavLink key={to} to={to} end={end} onClick={() => setOpen(false)} className={({isActive}) => `nav-link ${isActive ? 'active' : ''}`}><Icon size={18}/><span>{label}</span></NavLink>)}</nav>
      <div className="sidebar-bottom"><div className="help-card"><CircleHelp size={18}/><div><strong>Need a hand?</strong><small>Understand your numbers.</small></div></div><button className="profile-row" onClick={logout}><div className="avatar">{(user?.email || 'T').slice(0,1).toUpperCase()}</div><div className="profile-copy"><strong>{user?.email || 'Trader account'}</strong><small>{isDemo ? 'Sample workspace' : user?.verified ? 'Verified account' : 'Referral verification pending'}</small></div><LogOut size={16}/></button></div>
    </aside>
    <main className="main-area"><header className="topbar"><div className="topbar-left"><button className="icon-button mobile-menu" onClick={() => setOpen(true)}><Menu size={20}/></button><span className="breadcrumb">Workspace <span>/</span> {page}</span></div><div className="topbar-right">{isDemo?<span className="demo-pill"><span/> DEMO MODE</span>:<><span className="live-dot"/> <span className="topbar-status">Personal journal</span></>}<div className="topbar-avatar">{(user?.email || 'T').slice(0,1).toUpperCase()}</div></div></header><div className="page-wrap"><Outlet/></div></main>
  </div>;
}
