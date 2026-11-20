import { useState } from 'react';
import { useNavigate, Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import ForgotPasswordModal from '../components/auth/ForgotPasswordModal';
import './LoginPage.css';

export default function LoginPage() {
  const navigate = useNavigate();
  const { login, isAuthenticated } = useAuth();

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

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

  return (
    <div className="login-split-layout">
      {/* Left Column: Visual Architectural Showcase & Platform Capabilities */}
      <div className="login-showcase-panel" aria-hidden="true">
        <div className="showcase-content">
          <div className="showcase-tag">
            <span className="showcase-tag-dot" />
            <span>KRONO Academic Engine</span>
          </div>
          <h2 className="showcase-title">
            Zero-Collision Scheduling. <br />
            Continuous Degree Governance.
          </h2>
          <p className="showcase-desc">
            Engineered exclusively for the German University in Cairo. Real-time timetable conflict resolution,
            enforced credit ceilings, and streamlined academic advising clearance.
          </p>

          <div className="showcase-metrics-grid">
            <div className="showcase-metric-card">
              <span className="showcase-metric-number">34h</span>
              <span className="showcase-metric-label">Credit Hours Hard Cap</span>
            </div>
            <div className="showcase-metric-card">
              <span className="showcase-metric-number">0</span>
              <span className="showcase-metric-label">Slot Collisions</span>
            </div>
            <div className="showcase-metric-card">
              <span className="showcase-metric-number">100%</span>
              <span className="showcase-metric-label">GUC Compliance</span>
            </div>
          </div>

          <div className="showcase-preview-card">
            <div className="preview-card-header">
              <div className="preview-card-dots">
                <span /><span /><span />
              </div>
              <span className="preview-card-title">Weekly Schedule Matrix · Spring 2026</span>
            </div>
            <div className="preview-schedule-pills">
              <span className="preview-pill pill-lecture">CSEN 501 · Lecture · H14</span>
              <span className="preview-pill pill-tut">CSEN 501 · Tutorial · C3.201</span>
              <span className="preview-pill pill-lab">CSEN 502 · Lab · D4.102</span>
            </div>
          </div>
        </div>
      </div>

      {/* Right Column: Authentication Panel with Logo, Description, and Form to the Right */}
      <div className="login-auth-panel">
        <div className="login-card">
          <div className="login-header">
            <div className="login-crest" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" width="34" height="34">
                <circle cx="12" cy="12" r="9" stroke="var(--gold)" strokeWidth="2" strokeDasharray="3 2" />
                <path d="M12 6.5v5.5l3.5 2" stroke="var(--primary)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                <circle cx="12" cy="12" r="2" fill="var(--gold)" />
              </svg>
            </div>
            <div className="login-badge">KRONO · Academic Operating System</div>
            <h1 className="login-title">Sign in to KRONO</h1>
            <p className="login-subtitle">
              German University in Cairo · Timetabling, advising clearance, and credit registrar engine.
            </p>
          </div>

          {successBanner && (
            <div className="login-alert login-alert-success" role="status">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M20 6 9 17l-5-5" />
              </svg>
              <span>{successBanner}</span>
            </div>
          )}

          {errorMessage && (
            <div className="login-alert login-alert-error" role="alert">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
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
            <div className="demo-title">Quick test accounts</div>
            <div className="demo-pills">
              <button
                type="button"
                className="demo-pill-btn"
                onClick={() => handleQuickFill('seed.coordinator@guc.edu.eg', 'password123')}
              >
                <span>Coordinator</span>
              </button>
              <button
                type="button"
                className="demo-pill-btn"
                onClick={() => handleQuickFill('seed.admin@guc.edu.eg', 'password123')}
              >
                <span>Admin</span>
              </button>
              <button
                type="button"
                className="demo-pill-btn"
                onClick={() => handleQuickFill('advisor@guc.edu.eg', 'password123')}
              >
                <span>Advisor</span>
              </button>
              <button
                type="button"
                className="demo-pill-btn"
                onClick={() => handleQuickFill('alice@student.guc.edu.eg', 'password123')}
              >
                <span>Student / Alice</span>
              </button>
              <button
                type="button"
                className="demo-pill-btn"
                onClick={() => handleQuickFill('normal@student.guc.edu.eg', 'password123')}
              >
                <span>Normal Student</span>
              </button>
            </div>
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
