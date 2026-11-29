
import React, { useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  Activity,
  LayoutDashboard,
  Users,
  Link as LinkIcon,
  LogOut,
  Menu,
  X,
  CircleHelp,
  ShieldCheck,
} from 'lucide-react';
import Logo from '../components/Logo';
import { useAuth } from '../context/AuthContext';

const links = [
  { to: '/admin-dashboard', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/admin-dashboard/traders', label: 'All traders', icon: Users },
  { to: '/admin-dashboard/referrals', label: 'Referred traders', icon: LinkIcon },
];

export default function AdminLayout() {
  const [open, setOpen] = useState(false);
  const { user, logout } = useAuth();
  const location = useLocation();

  const page =
    links.find((link) => link.to === location.pathname)?.label ||
    'Admin workspace';

  return (
    <div className="app-shell">
      {open && (
        <button
          className="mobile-scrim"
          aria-label="Close menu"
          onClick={() => setOpen(false)}
        />
      )}

      <aside className={`sidebar ${open ? 'open' : ''}`}>
        <div className="sidebar-head">
          <Logo />
          <button
            className="icon-button mobile-close"
            onClick={() => setOpen(false)}
            aria-label="Close menu"
          >
            <X size={18} />
          </button>
        </div>

        <div className="workspace-label">ADMINISTRATION</div>

        <nav className="side-nav">
          {links.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={() => setOpen(false)}
              className={({ isActive }) =>
                `nav-link ${isActive ? 'active' : ''}`
              }
            >
              <Icon size={18} />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="help-card">
            <ShieldCheck size={18} />
            <div>
              <strong>Administrator</strong>
              <small>Platform management</small>
            </div>
          </div>

          <button className="profile-row" onClick={logout}>
            <div className="avatar">
              {(user?.email || 'A').slice(0, 1).toUpperCase()}
            </div>
            <div className="profile-copy">
              <strong>{user?.email || 'Admin account'}</strong>
              <small>Administrator · Sign out</small>
            </div>
            <LogOut size={16} />
          </button>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button
              className="icon-button mobile-menu"
              onClick={() => setOpen(true)}
              aria-label="Open menu"
            >
              <Menu size={20} />
            </button>
            <span className="breadcrumb">
              Administration <span>/</span> {page}
            </span>
          </div>

          <div className="topbar-right">
            <span className="live-dot" />
            <span className="topbar-status">Admin workspace</span>
            <div className="topbar-avatar">
              {(user?.email || 'A').slice(0, 1).toUpperCase()}
            </div>
          </div>
        </header>

        <div className="page-wrap">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
