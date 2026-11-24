import { useState } from 'react';
import { useNavigate, Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import ForgotPasswordModal from '../components/auth/ForgotPasswordModal';
import LoginScene from '../components/auth/LoginScene';
import './LoginPage.css';

const DEMO_ACCOUNTS = [
  { label: 'Coordinator', email: 'seed.coordinator@guc.edu.eg', tone: 'coordinator' },
  { label: 'Admin', email: 'seed.admin@guc.edu.eg', tone: 'admin' },
  { label: 'Advisor', email: 'advisor@guc.edu.eg', tone: 'advisor' },
  { label: 'Student / Alice', email: 'alice@student.guc.edu.eg', tone: 'advising' },
  { label: 'Normal Student', email: 'normal@student.guc.edu.eg', tone: 'student' },
];
const DEMO_PASSWORD = 'password123';

const MailIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="2.5" y="4.5" width="19" height="15" rx="2.5" />
    <path d="m3 7 7.94 5.3a1.9 1.9 0 0 0 2.12 0L21 7" />
  </svg>
);

const LockIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="4" y="10.5" width="16" height="10.5" rx="2.5" />
    <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
    <path d="M12 15v2" />
  </svg>
);

const EyeIcon = ({ open }) => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M2.5 12S6 5 12 5s9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7Z" />
    <circle cx="12" cy="12" r="3" />
    {!open && <path d="M4 20 20 4" />}
  </svg>
);

const ArrowIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 12h14" />
    <path d="m13 6 6 6-6 6" />
  </svg>
);

export default function LoginPage() {
  const navigate = useNavigate();
  const { login, isAuthenticated } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [errorNonce, setErrorNonce] = useState(0);
  const [successBanner, setSuccessBanner] = useState('');

  // Requirement 2: Password Reset Modal State
  const [isForgotModalOpen, setIsForgotModalOpen] = useState(false);

  // Hooks above run on every render; redirecting before them breaks React's hook order.
  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  // Real-time institutional domain detection
  const isStudentDomain = email.trim().toLowerCase().endsWith('@student.guc.edu.eg');
  const isStaffDomain = email.trim().toLowerCase().endsWith('@guc.edu.eg') && !isStudentDomain;
  const hasDomainAttempt = email.includes('@') && !isStudentDomain && !isStaffDomain;

  const showError = (message) => {
    setErrorMessage(message);
    setErrorNonce((count) => count + 1);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage('');
    setSuccessBanner('');

    if (!email || !password) {
      showError('Please provide both GUC email and password.');
      return;
    }

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail.endsWith('@student.guc.edu.eg') && !trimmedEmail.endsWith('@guc.edu.eg')) {
      showError('Invalid email domain. Institutional email must end with @student.guc.edu.eg or @guc.edu.eg.');
      return;
    }

    setLoading(true);
    try {
      const result = await login(trimmedEmail, password);
      if (result.success) {
        navigate('/dashboard');
      } else {
        showError(result.error);
      }
    } catch (err) {
      showError(err.message || 'An unexpected error occurred during login.');
    } finally {
      setLoading(false);
    }
  };

  // Quick-fill helper for verifying pre-seeded accounts across all roles
  const handleQuickFill = (demoEmail, demoPassword) => {
    setEmail(demoEmail);
    setPassword(demoPassword);
    setErrorMessage('');
    setSuccessBanner('');
  };

  const handlePasswordResetSuccess = (resetEmail) => {
    setEmail(resetEmail);
    setPassword('');
    setSuccessBanner('Password updated successfully! Please enter your new password to sign in.');
  };

  return (
    <div className="login-split-layout">
      {/* Left: the living chronometer + one clear message */}
      <section className="login-showcase-panel" aria-label="About KRONO">
        <div className="showcase-grain" aria-hidden="true" />
        <header className="showcase-head">
          <div className="showcase-tag">
            <span className="showcase-tag-dot" aria-hidden="true" />
            <span>KRONO · Academic Operating System</span>
          </div>
          <h2 className="showcase-title">
            Your whole week,
            <span className="showcase-title-accent"> in perfect order.</span>
          </h2>
          <p className="showcase-desc">
            Timetables, advising and registration for the German University in Cairo, kept clash-free in one place.
          </p>
        </header>

        <div className="showcase-scene">
          <LoginScene />
        </div>

        <dl className="showcase-stats">
          <div><dt>Credit-hour cap</dt><dd>34h</dd></div>
          <div><dt>Slot collisions</dt><dd>0</dd></div>
          <div><dt>GUC rules enforced</dt><dd>100%</dd></div>
        </dl>
      </section>

      {/* Right: focused authentication */}
      <main className="login-auth-panel">
        <div className="login-card">
          <div className="login-header">
            <div className="login-crest" aria-hidden="true">
              <svg viewBox="0 0 48 48" width="34" height="34" fill="none">
                <circle cx="24" cy="24" r="18" className="crest-ring" />
                <path d="M24 24V12.5" className="crest-hand crest-hand-long" />
                <path d="M24 24l6.5 4" className="crest-hand crest-hand-short" />
                <circle cx="24" cy="24" r="3.2" className="crest-dot" />
              </svg>
            </div>
            <p className="login-eyebrow">Welcome back</p>
            <h1 className="login-title">Sign in to KRONO</h1>
            <p className="login-subtitle">Use your GUC email to open your schedule, advising and records.</p>
          </div>

          {successBanner && (
            <div className="login-alert login-alert-success" role="status">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M20 6 9 17l-5-5" />
              </svg>
              <span>{successBanner}</span>
            </div>
          )}

          {errorMessage && (
            <div key={errorNonce} className="login-alert login-alert-error" role="alert">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="8" x2="12" y2="12" />
                <line x1="12" y1="16" x2="12.01" y2="16" />
              </svg>
              <span>{errorMessage}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="login-form">
            <div className="form-group">
              <div className="form-label-row">
                <label htmlFor="email" className="form-label">GUC email</label>
                {isStudentDomain && <span className="domain-pill domain-pill-student">Student domain</span>}
                {isStaffDomain && <span className="domain-pill domain-pill-staff">Staff / Admin domain</span>}
              </div>
              <div className={`input-wrapper ${hasDomainAttempt ? 'has-warning' : ''}`}>
                <span className="input-icon"><MailIcon /></span>
                <input
                  id="email"
                  type="email"
                  className="form-input"
                  placeholder="name@student.guc.edu.eg"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  aria-describedby={hasDomainAttempt ? 'email-domain-hint' : undefined}
                  required
                />
              </div>
              {hasDomainAttempt && (
                <small id="email-domain-hint" className="form-hint">
                  Must end with @student.guc.edu.eg or @guc.edu.eg
                </small>
              )}
            </div>

            <div className="form-group">
              <div className="form-label-row">
                <label htmlFor="password" className="form-label">Password</label>
                <button
                  type="button"
                  className="forgot-link-btn"
                  onClick={() => setIsForgotModalOpen(true)}
                >
                  Forgot password?
                </button>
              </div>
              <div className="input-wrapper">
                <span className="input-icon"><LockIcon /></span>
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  className="form-input has-toggle"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  required
                />
                <button
                  type="button"
                  className="toggle-pwd-btn"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                  title={showPassword ? 'Hide password' : 'Show password'}
                >
                  <EyeIcon open={!showPassword} />
                </button>
              </div>
            </div>

            <button type="submit" className="submit-btn" disabled={loading} aria-busy={loading}>
              {loading ? (
                <>
                  <span className="submit-spinner" aria-hidden="true" />
                  <span>Signing in…</span>
                </>
              ) : (
                <>
                  <span>Sign in</span>
                  <span className="submit-arrow"><ArrowIcon /></span>
                </>
              )}
            </button>
          </form>

          <div className="demo-section">
            <div className="demo-title"><span>Quick test accounts</span></div>
            <div className="demo-pills">
              {DEMO_ACCOUNTS.map((account) => (
                <button
                  key={account.email}
                  type="button"
                  className={`demo-pill-btn tone-${account.tone} ${email === account.email ? 'is-selected' : ''}`}
                  onClick={() => handleQuickFill(account.email, DEMO_PASSWORD)}
                  title={account.email}
                >
                  <span className="demo-pill-dot" aria-hidden="true" />
                  <span>{account.label}</span>
                </button>
              ))}
            </div>
          </div>

          <p className="login-footnote">German University in Cairo · KRONO</p>
        </div>
      </main>

      {/* Requirement 2: Forgot Password Modal */}
      <ForgotPasswordModal
        isOpen={isForgotModalOpen}
        initialEmail={email}
        onClose={() => setIsForgotModalOpen(false)}
        onSuccess={handlePasswordResetSuccess}
      />
    </div>
  );
}
