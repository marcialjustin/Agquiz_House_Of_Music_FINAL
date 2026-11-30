import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { saveSession, ROLE_HOME } from '../../services/auth.js';
import './setPassword.css';

export default function SetPassword() {
  const { token }    = useParams();
  const navigate     = useNavigate();
  const [info, setInfo]       = useState(null);  // { name, email }
  const [status, setStatus]   = useState('loading'); // loading | ready | expired | done
  const [password, setPassword] = useState('');
  const [confirm, setConfirm]   = useState('');
  const [error, setError]       = useState('');
  const [busy, setBusy]         = useState(false);

  // Fetch invite info on mount
  useEffect(() => {
    fetch(`/api/auth/invite/${token}`)
      .then(r => r.json())
      .then(d => {
        if (d.success) { setInfo(d); setStatus('ready'); }
        else setStatus('expired');
      })
      .catch(() => setStatus('expired'));
  }, [token]);

  const minLen  = password.length >= 8;
  const matches = password === confirm && password.length > 0;

  const submit = async e => {
    e.preventDefault();
    if (!minLen)   return setError('Password must be at least 8 characters.');
    if (!matches)  return setError('Passwords do not match.');
    setBusy(true); setError('');
    try {
      const res = await fetch(`/api/auth/invite/${token}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Something went wrong.');
      // Save session and redirect to their dashboard
      saveSession({ token: data.token, user: data.user }, true);
      navigate(ROLE_HOME[data.user.role] || '/', { replace: true });
    } catch (err) {
      setError(err.message);
      // If the token was just used or expired, show expired screen
      if (err.message.toLowerCase().includes('expire') || err.message.toLowerCase().includes('used')) {
        setStatus('expired');
      }
    } finally { setBusy(false); }
  };

  const Logo = () => (
    <div className="sp__logo">
      <img src="/images/RemDrumStudiologo.png" alt="" onError={e => { e.currentTarget.hidden = true; }} />
      <span><span className="sp__l1">Rem</span><span className="sp__l2">Drum</span><span className="sp__l3">Studio</span></span>
    </div>
  );

  /* ── Loading ── */
  if (status === 'loading') {
    return (
      <div className="sp__page">
        <div className="sp__card">
          <Logo />
          <p style={{ color: '#9a9aaa', fontSize: '.9rem' }}>Checking your invite link…</p>
        </div>
      </div>
    );
  }

  /* ── Expired ── */
  if (status === 'expired') {
    return (
      <div className="sp__page">
        <div className="sp__card sp__expired">
          <Logo />
          <div className="sp__expiredicon">🔗</div>
          <h1 className="sp__title">This invite link has expired</h1>
          <p className="sp__sub">Invite links work once and expire after 3 days.</p>
          <div className="sp__expiredhint">
            Contact the studio admin and they can send a new invite in one click.
          </div>
          <Link to="/" className="sp__homebtn">Back to home</Link>
        </div>
      </div>
    );
  }

  /* ── Ready: set password form ── */
  const firstName = info?.name?.split(' ')[0] || 'there';

  return (
    <div className="sp__page">
      <div className="sp__card">
        <Logo />
        <h1 className="sp__title">Welcome, {firstName}</h1>
        <p className="sp__sub">
          Choose a password to finish setting up your coach account.
        </p>

        <form onSubmit={submit} noValidate>
          {/* Email — read-only */}
          <div className="sp__field">
            <label>Email</label>
            <input className="sp__input sp__emailval" type="email" value={info?.email || ''} readOnly />
          </div>

          {/* New password */}
          <div className="sp__field">
            <label>New password</label>
            <input
              className="sp__input"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              disabled={busy}
              placeholder="At least 8 characters"
            />
          </div>

          {/* Confirm */}
          <div className="sp__field">
            <label>Confirm password</label>
            <input
              className="sp__input"
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={e => setConfirm(e.target.value)}
              disabled={busy}
            />
          </div>

          {/* Live checks */}
          <div className="sp__checks">
            <div className={`sp__check ${minLen ? 'ok' : 'bad'}`}>
              {minLen ? '✓' : '○'} At least 8 characters
            </div>
            <div className={`sp__check ${matches ? 'ok' : 'bad'}`}>
              {matches ? '✓' : '○'} Passwords match
            </div>
          </div>

          {error && <p className="sp__error">{error}</p>}

          <button className="sp__btn" type="submit" disabled={busy || !minLen || !matches}>
            {busy ? <><span className="sp__spinner" /> Setting password…</> : 'Set password and log in →'}
          </button>
        </form>

        <p className="sp__note">
          This invite link works once and expires 3 days after it was sent.
        </p>
      </div>
    </div>
  );
}