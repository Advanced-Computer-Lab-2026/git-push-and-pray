import { useEffect, useState } from 'react';
import { useNavigate, Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import ForgotPasswordModal from '../components/auth/ForgotPasswordModal';
import './LoginPage.css';

const DOMAIN_MESSAGE =
  'Invalid email domain. Institutional email must end with @student.guc.edu.eg or @guc.edu.eg.';

const DEMO_ACCOUNTS = [
  { label: 'Coordinator', email: 'seed.coordinator@guc.edu.eg' },
  { label: 'Admin', email: 'seed.admin@guc.edu.eg' },
  { label: 'Advisor', email: 'advisor@guc.edu.eg' },
  { label: 'Student / Alice', email: 'alice@student.guc.edu.eg' },
  { label: 'Normal Student', email: 'normal@student.guc.edu.eg' },
];

const validateEmail = (value) => {
  const trimmed = value.trim().toLowerCase();
  if (!trimmed) return 'Enter your GUC email.';
  if (!trimmed.endsWith('@student.guc.edu.eg') && !trimmed.endsWith('@guc.edu.eg')) return DOMAIN_MESSAGE;
  return '';
};

export default function LoginPage() {
  const navigate = useNavigate();
  const { login, isAuthenticated } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successBanner, setSuccessBanner] = useState('');
  const [fieldErrors, setFieldErrors] = useState({ email: '', password: '' });

  // Requirement 2: Password Reset Modal State
  const [isForgotModalOpen, setIsForgotModalOpen] = useState(false);

  useEffect(() => {
    document.title = 'Sign in · GUC Schedule Portal';
  }, []);

  // Real-time institutional domain detection
  const isStudentDomain = email.trim().toLowerCase().endsWith('@student.guc.edu.eg');
  const isStaffDomain = email.trim().toLowerCase().endsWith('@guc.edu.eg') && !isStudentDomain;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage('');
    setSuccessBanner('');

    const nextErrors = {
      email: validateEmail(email),
      password: password ? '' : 'Enter your password.',
    };
    setFieldErrors(nextErrors);
    if (nextErrors.email || nextErrors.password) {
      document.getElementById(nextErrors.email ? 'email' : 'password')?.focus();
      return;
    }

    setLoading(true);
    try {
      const result = await login(email.trim().toLowerCase(), password);
      if (result.success) {
        navigate('/dashboard');
      } else {
        setErrorMessage(result.error);
      }
    } catch (err) {
      setErrorMessage(err.message || 'An unexpected error occurred during login.');
    } finally {
      setLoading(false);
    }
  };

  // Quick-fill helper for verifying pre-seeded accounts across all roles
  const handleQuickFill = (demoEmail) => {
    setEmail(demoEmail);
    setPassword('password123');
    setFieldErrors({ email: '', password: '' });
    setErrorMessage('');
    setSuccessBanner('');
  };

  const handlePasswordResetSuccess = (resetEmail) => {
    setEmail(resetEmail);
    setPassword('');
    setSuccessBanner('Password updated successfully! Please enter your new password to sign in.');
  };

  // Redirect after all hooks have run (hooks must not follow an early return).
  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  return (
    <div className="login-container">
      <header className="login-top">
        <p className="login-wordmark">
          <span className="login-wordmark-guc">GUC</span>
          <span>German University in Cairo</span>
        </p>
      </header>

      <div className="login-body">
        <aside className="login-intro" aria-label="About the portal">
          <p className="login-eyebrow">Schedule Portal</p>
          <p className="login-lead">Timetables, advising and academic records in one place.</p>
          <dl className="login-brand-list">
            <div><dt>Students</dt><dd>Weekly timetable, registered courses and group swaps</dd></div>
            <div><dt>Advisors</dt><dd>Draft schedules, validation and student records</dd></div>
            <div><dt>Coordinators</dt><dd>Catalogue, academic terms and schedule processing</dd></div>
          </dl>
        </aside>

        <main className="login-panel">
          {isForgotModalOpen ? (
            /* Requirement 2: password reset runs inline, in place of the form */
            <ForgotPasswordModal
              isOpen
              initialEmail={email}
              onClose={() => setIsForgotModalOpen(false)}
              onSuccess={handlePasswordResetSuccess}
            />
          ) : (
            <div className="login-card">
              <header className="login-header">
                <h1 className="login-title">Sign in</h1>
                <p className="login-subtitle">Use your GUC email and password.</p>
              </header>

              {successBanner && (
                <div className="login-alert login-alert-success" role="status">{successBanner}</div>
              )}
              {errorMessage && (
                <div className="login-alert login-alert-error" role="alert">{errorMessage}</div>
              )}

              <form onSubmit={handleSubmit} className="login-form" noValidate>
                <div className="login-field">
                  <div className="form-label-row">
                    <label htmlFor="email" className="form-label">GUC email</label>
                    {isStudentDomain && <span className="domain-pill">Student account</span>}
                    {isStaffDomain && <span className="domain-pill">Staff account</span>}
                  </div>
                  <input
                    id="email"
                    type="email"
                    className="form-input"
                    placeholder="name@student.guc.edu.eg"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    onBlur={() => email && setFieldErrors((current) => ({ ...current, email: validateEmail(email) }))}
                    autoComplete="email"
                    spellCheck={false}
                    autoCapitalize="none"
                    aria-invalid={Boolean(fieldErrors.email)}
                    aria-describedby={fieldErrors.email ? 'email-error' : undefined}
                    required
                  />
                  {fieldErrors.email && <p id="email-error" className="login-field-error" role="alert">{fieldErrors.email}</p>}
                </div>

                <div className="login-field">
                  <div className="form-label-row">
                    <label htmlFor="password" className="form-label">Password</label>
                    <button type="button" className="forgot-link-btn" onClick={() => setIsForgotModalOpen(true)}>
                      Forgot password?
                    </button>
                  </div>
                  <div className="input-wrapper">
                    <input
                      id="password"
                      type={showPassword ? 'text' : 'password'}
                      className="form-input"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoComplete="current-password"
                      aria-invalid={Boolean(fieldErrors.password)}
                      aria-describedby={fieldErrors.password ? 'password-error' : undefined}
                      required
                    />
                    <button
                      type="button"
                      className="toggle-pwd-btn"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label="Toggle password visibility"
                      aria-pressed={showPassword}
                    >
                      {showPassword ? 'Hide' : 'Show'}
                    </button>
                  </div>
                  {fieldErrors.password && <p id="password-error" className="login-field-error" role="alert">{fieldErrors.password}</p>}
                </div>

                <button type="submit" className="submit-btn" disabled={loading}>
                  {loading ? 'Signing in…' : 'Sign in'}
                </button>
              </form>

              <details className="demo-section">
                <summary>Test accounts</summary>
                <div className="demo-pills">
                  {DEMO_ACCOUNTS.map((account) => (
                    <button key={account.email} type="button" className="demo-pill-btn" onClick={() => handleQuickFill(account.email)}>
                      {account.label}
                    </button>
                  ))}
                </div>
              </details>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
