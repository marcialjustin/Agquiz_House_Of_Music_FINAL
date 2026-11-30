import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../../services/api.js';
import './authpage.css';
import './forgotPassword.css';

const BG_IMAGE = '/images/loginsignupimage.png';
const PANEL_IMAGE = '/images/forloginpage.jpg';
const imageVars = {
  '--auth-bg': `linear-gradient(rgba(18,23,53,.35),rgba(18,23,53,.35)), url("${BG_IMAGE}") center/cover no-repeat`,
  '--panel-img': `url("${PANEL_IMAGE}")`
};

const ICONS = {
  back: <path d="M15 18l-6-6 6-6" />,
  mail: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 7l9 6 9-6" /></>,
  lock: <><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>,
  code: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M7 10h.01M11 10h.01M15 10h.01M7 14h10" /></>,
  eye: <><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>,
  eyeoff: <><path d="M3 3l18 18" /><path d="M6.6 6.7C3.9 8.4 2 12 2 12s4 7 10 7c1.4 0 2.7-.3 3.8-.8M10.6 5.1A9.8 9.8 0 0 1 12 5c6 0 10 7 10 7a17 17 0 0 1-3.2 3.9" /><path d="M9.9 10a3 3 0 0 0 4.1 4.1" /></>
};

function Icon({ name }) {
  return (
    <svg className="auth__ico" width="18" height="18" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICONS[name]}
    </svg>
  );
}

function Field({ id, label, icon, type = 'text', value, onChange, autoComplete, disabled, maxLength, inputMode, pattern }) {
  const [visible, setVisible] = useState(false);
  const isPassword = type === 'password';

  return (
    <div className="auth__field">
      <label htmlFor={id}>{label}</label>
      <div className={`auth__input ${id === 'fp-code' ? 'fp__code-input' : ''}`}>
        <Icon name={icon} />
        <input
          id={id}
          type={isPassword && visible ? 'text' : type}
          autoComplete={autoComplete}
          inputMode={inputMode}
          pattern={pattern}
          maxLength={maxLength}
          required
          value={value}
          onChange={onChange}
          disabled={disabled}
        />
        {isPassword && (
          <button type="button" className="auth__eye" onClick={() => setVisible(show => !show)}
            aria-label={visible ? 'Hide password' : 'Show password'} disabled={disabled}>
            <Icon name={visible ? 'eyeoff' : 'eye'} />
          </button>
        )}
      </div>
    </div>
  );
}

function Logo() {
  return (
    <div className="auth__logo" aria-label="RemDrumStudio">
      <img src="/images/RemDrumStudiologo.png" alt="" />
      <span><b className="l1">Rem</b><b className="l2">Drum</b><b className="l3">Studio</b></span>
    </div>
  );
}

export default function ForgotPassword() {
  const navigate = useNavigate();
  const [step, setStep] = useState('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [resendSeconds, setResendSeconds] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    document.title = 'Reset Password · RemDrumStudio';
  }, []);

  useEffect(() => {
    if (resendSeconds <= 0) return undefined;
    const timerId = window.setTimeout(() => setResendSeconds(seconds => seconds - 1), 1000);
    return () => window.clearTimeout(timerId);
  }, [resendSeconds]);

  const requestCode = async event => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.post('/auth/forgot-password', { email: email.trim() });
      setStep('code');
      setCode('');
      setResetToken('');
      setResendSeconds(5);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  };

  const verifyCode = async event => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await api.post('/auth/verify-reset-code', { email: email.trim(), code });
      setResetToken(result.resetToken);
      setStep('password');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  };

  const changePassword = async event => {
    event.preventDefault();
    setError('');
    if (password.length < 8 || password.length > 72) {
      setError('Password must be 8 to 72 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setBusy(true);
    try {
      const result = await api.post('/auth/reset-password', {
        email: email.trim(),
        resetToken,
        password
      });
      navigate('/login', {
        replace: true,
        state: { passwordResetSuccess: true, passwordResetMessage: result.message }
      });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  };

  const title = step === 'email' ? 'Reset your password'
    : step === 'code' ? 'Verify your email'
      : 'Reset your password';

  return (
    <main className="auth fp" style={imageVars}>
      <div className={`auth__card fp__card ${busy ? 'auth__card--loading' : ''}`}>
        <Link to="/" className="auth__back">
          <Icon name="back" /> Back to home
        </Link>

        <section className="auth__pane auth__pane--login fp__pane on">
          <Logo />
          <h1 className="auth__title">{title}</h1>

          {step === 'email' && (
            <>
              <p className="auth__sub">Enter your email and we’ll send you a verification code.</p>
              <form className="auth__form" onSubmit={requestCode}>
                <Field id="fp-email" label="Email Address" icon="mail" type="email"
                  autoComplete="email" maxLength={150} value={email}
                  onChange={event => setEmail(event.target.value)} disabled={busy} />
                {error && <p className="auth__alert" role="alert">{error}</p>}
                <button className="auth__btn" type="submit" disabled={busy}>
                  {busy ? 'Sending code…' : 'Send verification code →'}
                </button>
              </form>
            </>
          )}

          {step === 'code' && (
            <>
              <p className="auth__sub">Enter the 6-digit code sent to <strong>{email}</strong>. It expires in 10 minutes.</p>
              <form className="auth__form" onSubmit={verifyCode}>
                <Field id="fp-code" label="Verification Code" icon="code" inputMode="numeric"
                  pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" value={code}
                  onChange={event => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                  disabled={busy} />
                {error && <p className="auth__alert" role="alert">{error}</p>}
                <button className="auth__btn" type="submit" disabled={busy || code.length !== 6}>
                  {busy ? 'Verifying code…' : 'Verify code →'}
                </button>
              </form>
              <div className="fp__actions">
                <button type="button" className="auth__link" onClick={requestCode} disabled={busy || resendSeconds > 0}>
                  {resendSeconds > 0 ? `Resend in ${resendSeconds}s` : 'Resend code'}
                </button>
              </div>
            </>
          )}

          {step === 'password' && (
            <>
              <p className="auth__sub">Your code is verified. Create a new password.</p>
              <p className="fp__verified">Verified for <strong>{email}</strong>.</p>
              <form className="auth__form" onSubmit={changePassword}>
                <Field id="fp-password" label="New Password" icon="lock" type="password"
                  autoComplete="new-password" maxLength={72} value={password}
                  onChange={event => setPassword(event.target.value)} disabled={busy} />
                <Field id="fp-confirm" label="Confirm New Password" icon="lock" type="password"
                  autoComplete="new-password" maxLength={72} value={confirmPassword}
                  onChange={event => setConfirmPassword(event.target.value)} disabled={busy} />
                {error && <p className="auth__alert" role="alert">{error}</p>}
                <button className="auth__btn" type="submit" disabled={busy}>
                  {busy ? 'Resetting password…' : 'Reset password'}
                </button>
              </form>
              <div className="fp__back-code">
                <button type="button" className="auth__link" onClick={() => setStep('code')} disabled={busy}>
                  Back to code verification
                </button>
              </div>
            </>
          )}

          <Link to="/login" className="fp__login-link">← Back to login</Link>
        </section>

        <aside className="auth__panel fp__panel">
          <div className="auth__ptxt on">
            <h2>New to the studio?</h2>
            <p>Create an account and book your first lesson today.</p>
            <Link className="fp__signup" to="/signup">Sign Up</Link>
          </div>
        </aside>
      </div>
    </main>
  );
}