import React, { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useLocation } from 'react-router-dom';
import { ArrowRight, FlaskConical, ShieldCheck } from 'lucide-react';
import Logo from '../components/Logo';
import Notice from '../components/Notice';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';

function AuthFrame({ title, subtitle, children }) {
  return (
    <div className="auth-page">
      <div className="auth-decoration">
        <div className="auth-orbit orbit-one" />
        <div className="auth-orbit orbit-two" />
        <div className="auth-brand">
          <Logo />
          <p>Make every trade<br /><em>count.</em></p>
          <span>A clearer view of your process, performance and progress.</span>
        </div>
        <div className="auth-foot">RRTradingJournal · Private trading workspace</div>
      </div>
      <div className="auth-main">
        <div className="auth-mobile-logo"><Logo /></div>
        <div className="auth-box">
          <div className="eyebrow">YOUR TRADING WORKSPACE</div>
          <h1>{title}</h1>
          <p className="auth-subtitle">{subtitle}</p>
          {children}
        </div>
      </div>
    </div>
  );
}

function ClerkMount({ mode }) {
  const containerRef = useRef(null);
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;

    async function mount() {
      try {
        const auth = await window.TradingJournalAuth;
        if (!active || !containerRef.current) return;

        if (mode === 'signin') {
          auth.mountSignIn(containerRef.current);
        } else {
          auth.mountSignUp(containerRef.current);
        }

        setReady(true);
      } catch (err) {
        if (active) setError(err.message || 'Unable to load authentication.');
      }
    }

    mount();

    return () => {
      active = false;
      if (containerRef.current) containerRef.current.replaceChildren();
    };
  }, [mode]);

  return (
    <>
      {error && <Notice type="error">{error}</Notice>}
      {!ready && !error && <p className="auth-hint">Loading secure authentication...</p>}
      <div ref={containerRef} />
    </>
  );
}

export function LoginPage() {
  const { isAuthenticated, loading, isDemo, enterDemo, needsOnboarding } = useAuth();

  if (loading) return <div className="boot-screen"><div className="boot-mark">RR<span>.</span></div><p>Preparing your workspace...</p></div>;
  if (isDemo || (isAuthenticated && !needsOnboarding)) return <Navigate to="/" replace />;
  if (isAuthenticated && needsOnboarding) return <Navigate to="/signup?complete=1" replace />;

  return (
    <AuthFrame
      title="Welcome back."
      subtitle="Sign in securely to review your trading performance."
    >
      <ClerkMount mode="signin" />

      <div className="auth-switch">
        New to RRTradingJournal? <Link to="/signup">Create an account</Link>
      </div>

      <button
        type="button"
        className="secondary-button full demo-entry"
        onClick={enterDemo}
      >
        <FlaskConical size={17} /> Explore demo dashboard
      </button>
    </AuthFrame>
  );
}

export function SignupPage() {
  const { isAuthenticated, loading, isDemo, needsOnboarding, refreshUser } = useAuth();
  const nav = useNavigate();
  const location = useLocation();
  const complete = new URLSearchParams(location.search).get('complete') === '1';

  const [consent, setConsent] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [clerkReady, setClerkReady] = useState(false);
  const [clerkSignedIn, setClerkSignedIn] = useState(false);

  useEffect(() => {
    let active = true;

    async function checkClerk() {
      try {
        const auth = await window.TradingJournalAuth;
        if (!active) return;

        setClerkReady(true);
        setClerkSignedIn(Boolean(auth.clerk.user && auth.clerk.session));
      } catch (err) {
        if (active) setError(err.message || 'Unable to initialize Clerk.');
      }
    }

    checkClerk();

    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return <div className="boot-screen"><div className="boot-mark">RR<span>.</span></div><p>Preparing your workspace...</p></div>;
  }

  if (isDemo || (isAuthenticated && !needsOnboarding)) {
    return <Navigate to="/" replace />;
  }

  const submitConsent = async (event) => {
    event.preventDefault();
    if (!consent) return;

    setError('');
    setBusy(true);

    try {
      await api.onboarding(true, Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata');
      await refreshUser();
      nav('/', { replace: true });
    } catch (err) {
      if (err.message === 'legacy_account_not_found') {
        setError('No existing trading account was found for this Clerk email. Please contact the administrator to have your account created.');
      } else if (err.message === 'profile_not_created') {
        setError('Your account could not be linked yet. Please contact the administrator.');
      } else {
        setError(err.message || 'Unable to complete account setup.');
      }
    } finally {
      setBusy(false);
    }
  };

  if (complete && clerkSignedIn) {
    return (
      <AuthFrame
        title="One last step."
        subtitle="Review and accept the platform consent to link your existing trading account."
      >
        {error && <Notice type="error">{error}</Notice>}

        <form className="auth-form" onSubmit={submitConsent}>
          <label className="consent-check">
            <input
              type="checkbox"
              checked={consent}
              onChange={(event) => setConsent(event.target.checked)}
            />
            <span>I agree to the platform terms and consent to processing my trading journal data.</span>
          </label>

          <button className="primary-button full" disabled={busy || !consent}>
            {busy ? 'Linking account...' : 'Continue to workspace'}
            <ArrowRight size={17} />
          </button>
        </form>

        <p className="auth-hint">
          <ShieldCheck size={15} /> Your existing account and referral verification rules remain unchanged.
        </p>
      </AuthFrame>
    );
  }

  if (complete && !clerkReady) {
    return (
      <AuthFrame title="Almost there." subtitle="Checking your secure session...">
        {error && <Notice type="error">{error}</Notice>}
      </AuthFrame>
    );
  }

  return (
    <AuthFrame
      title="Start with clarity."
      subtitle="Create your secure trading journal login."
    >
      {error && <Notice type="error">{error}</Notice>}
      <ClerkMount mode="signup" />

      <div className="auth-switch">
        Already have an account? <Link to="/login">Sign in</Link>
      </div>

      <p className="auth-hint">
        Access to trade imports and analytics continues to depend on your existing Quotex referral verification.
      </p>
    </AuthFrame>
  );
}
