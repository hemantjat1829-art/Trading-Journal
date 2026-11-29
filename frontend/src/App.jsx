
import React from 'react';
import { Navigate, Outlet, Route, Routes } from 'react-router-dom';

import AppLayout from './layouts/AppLayout';
import AdminLayout from './layouts/AdminLayout';

import { useAuth } from './context/AuthContext';
import { LoginPage, SignupPage } from './pages/AuthPages';

import Dashboard from './pages/Dashboard';
import Analytics from './pages/Analytics';
import ImportTrades from './pages/ImportTrades';
import TradeHistory from './pages/TradeHistory';

import AdminDashboard from './pages/AdminDashboard';
import AdminTraders from './pages/AdminTraders';
import AdminReferrals from './pages/AdminReferrals';

import Notice from './components/Notice';

function BootScreen() {
  return (
    <div className="boot-screen">
      <div className="boot-mark">RR<span>.</span></div>
      <p>Preparing your workspace...</p>
    </div>
  );
}

function Protected({ role }) {
  const {
    user,
    isAuthenticated,
    loading,
    needsOnboarding,
    authError,
  } = useAuth();

  if (loading) return <BootScreen />;

  if (!isAuthenticated) return <Navigate to="/login" replace />;

  if (needsOnboarding) {
    return <Navigate to="/signup?complete=1" replace />;
  }

  if (authError) {
    return (
      <div className="auth-page">
        <div className="auth-box">
          <Notice type="error">{authError}</Notice>
        </div>
      </div>
    );
  }

  if (!user) return <BootScreen />;

  // Keep administrators and traders in their own workspaces.
  if (user.role !== role) {
    return (
      <Navigate
        to={user.role === 'admin' ? '/admin-dashboard' : '/'}
        replace
      />
    );
  }

  return <Outlet />;
}

function PendingNotice() {
  const params = new URLSearchParams(window.location.search);

  return params.get('verification') === 'pending' ? (
    <div className="floating-notice">
      <Notice>Account created. Your referral verification is pending.</Notice>
    </div>
  ) : null;
}

export default function App() {
  return (
    <>
      <PendingNotice />

      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/signup" element={<SignupPage />} />

        {/* Trader workspace */}
        <Route element={<Protected role="trader" />}>
          <Route element={<AppLayout />}>
            <Route index element={<Dashboard />} />
            <Route path="/analytics" element={<Analytics />} />
            <Route path="/history" element={<TradeHistory />} />
            <Route path="/import" element={<ImportTrades />} />
          </Route>
        </Route>

        {/* Administrator workspace */}
        <Route path="/admin-dashboard" element={<Protected role="admin" />}>
          <Route element={<AdminLayout />}>
            <Route index element={<AdminDashboard />} />
            <Route path="traders" element={<AdminTraders />} />
            <Route path="referrals" element={<AdminReferrals />} />
          </Route>
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}
