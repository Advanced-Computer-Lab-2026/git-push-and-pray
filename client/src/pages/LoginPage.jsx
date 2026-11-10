import { useState } from 'react';
import { useNavigate, Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import ForgotPasswordModal from '../components/auth/ForgotPasswordModal';
import './LoginPage.css';

export default function LoginPage() {
  const navigate = useNavigate();
  const { login, isAuthenticated } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successBanner, setSuccessBanner] = useState('');

  // Requirement 2: Password Reset Modal State
  const [isForgotModalOpen, setIsForgotModalOpen] = useState(false);

  // Real-time institutional domain detection
  const isStudentDomain = email.trim().toLowerCase().endsWith('@student.guc.edu.eg');
  const isStaffDomain = email.trim().toLowerCase().endsWith('@guc.edu.eg') && !isStudentDomain;
  const hasDomainAttempt = email.includes('@') && !isStudentDomain && !isStaffDomain;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage('');
    setSuccessBanner('');

    if (!email || !password) {
      setErrorMessage('Please provide both GUC email and password.');
      return;
    }

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail.endsWith('@student.guc.edu.eg') && !trimmedEmail.endsWith('@guc.edu.eg')) {
      setErrorMessage('Invalid email domain. Institutional email must end with @student.guc.edu.eg or @guc.edu.eg.');
      return;
    }

    setLoading(true);
    try {
      const result = await login(trimmedEmail, password);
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

  // Redirect after all hooks have run (hooks must not follow an early return).
  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  return (
    <div className="login-container">
      <div className="login-card">
        <div className="login-header">
          <div className="login-badge">German University in Cairo</div>
          <h1 className="login-title">Schedule Portal</h1>
          <p className="login-subtitle">Sign in to access advising, courses, and timetable records</p>
        </div>

        {successBanner && (
          <div className="login-alert login-alert-success" role="status">
            <span>✓</span>
            <span>{successBanner}</span>
          </div>
        )}

        {errorMessage && (
          <div className="login-alert login-alert-error" role="alert">
            <span>⚠️</span>
            <span>{errorMessage}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="login-form">
          <div className="form-group">
            <div className="form-label-row">
              <label htmlFor="email" className="form-label">GUC Email Address</label>
              {isStudentDomain && <span className="domain-pill domain-pill-student">Student Domain</span>}
              {isStaffDomain && <span className="domain-pill domain-pill-staff">Staff / Admin Domain</span>}
            </div>
            <div className="input-wrapper">
              <input
                id="email"
                type="email"
                className="form-input"
                placeholder="name@student.guc.edu.eg or name@guc.edu.eg"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
                required
              />
            </div>
            {hasDomainAttempt && (
              <small style={{ color: '#fca5a5', fontSize: '11px', marginTop: '2px' }}>
                Note: Must end with @student.guc.edu.eg or @guc.edu.eg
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
                Forgot Password?
              </button>
            </div>
            <div className="input-wrapper">
              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                className="form-input"
                placeholder="••••••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                required
              />
              <button
                type="button"
                className="toggle-pwd-btn"
                onClick={() => setShowPassword(!showPassword)}
                aria-label="Toggle password visibility"
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>
          </div>

          <button type="submit" className="submit-btn" disabled={loading}>
            {loading ? 'Authenticating...' : 'Sign In'}
          </button>
        </form>

        <div className="demo-section">
          <div className="demo-title">Quick Test Accounts (Pre-Seeded)</div>
          <div className="demo-pills">
            <button
              type="button"
              className="demo-pill-btn"
              onClick={() => handleQuickFill('seed.coordinator@guc.edu.eg', 'password123')}
            >
              <span aria-hidden="true">🧭</span>
              <span>Coordinator</span>
            </button>
            <button
              type="button"
              className="demo-pill-btn"
              onClick={() => handleQuickFill('seed.admin@guc.edu.eg', 'password123')}
            >
              <span aria-hidden="true">🛡️</span>
              <span>Admin</span>
            </button>
            <button
              type="button"
              className="demo-pill-btn"
              onClick={() => handleQuickFill('advisor@guc.edu.eg', 'password123')}
            >
              <span aria-hidden="true">📋</span>
              <span>Advisor</span>
            </button>
            <button
              type="button"
              className="demo-pill-btn"
              onClick={() => handleQuickFill('alice@student.guc.edu.eg', 'password123')}
            >
              <span aria-hidden="true">🎓</span>
              <span>Student / Alice</span>
            </button>
            <button
              type="button"
              className="demo-pill-btn"
              onClick={() => handleQuickFill('normal@student.guc.edu.eg', 'password123')}
            >
              <span aria-hidden="true">👤</span>
              <span>Normal Student</span>
            </button>
          </div>
        </div>
      </div>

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
