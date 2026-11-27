import { useState, useEffect } from 'react';
import { authService } from '../../services/authService';
import './ForgotPasswordModal.css';

export default function ForgotPasswordModal({ initialEmail = '', isOpen, onClose, onSuccess }) {
  const [step, setStep] = useState(1); // 1: Request OTP, 2: Verify OTP, 3: Set New Password, 4: Success
  const [email, setEmail] = useState(initialEmail);
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [resetToken, setResetToken] = useState('');
  
  const [timerSeconds, setTimerSeconds] = useState(600); // 10 minutes
  const [resendCooldown, setResendCooldown] = useState(30);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [mailDispatch, setMailDispatch] = useState(null);

  // Synchronize initial email when opened
  useEffect(() => {
    if (initialEmail) setEmail(initialEmail);
  }, [initialEmail]);

  // Countdown timer for 10-minute OTP expiration
  useEffect(() => {
    let interval = null;
    if (isOpen && step === 2 && timerSeconds > 0) {
      interval = setInterval(() => {
        setTimerSeconds((prev) => (prev > 0 ? prev - 1 : 0));
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [isOpen, step, timerSeconds]);

  // Resend cooldown timer
  useEffect(() => {
    let interval = null;
    if (isOpen && step === 2 && resendCooldown > 0) {
      interval = setInterval(() => {
        setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [isOpen, step, resendCooldown]);

  if (!isOpen) return null;

  const formatTimer = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  /**
   * Step 1: Initiates OTP dispatch to GUC email address
   */
  const handleRequestOtp = async (e) => {
    e.preventDefault();
    setError('');

    const trimmed = email.trim().toLowerCase();
    if (!trimmed.endsWith('@student.guc.edu.eg') && !trimmed.endsWith('@guc.edu.eg')) {
      setError('Please provide a valid GUC institutional email (@student.guc.edu.eg or @guc.edu.eg).');
      return;
    }

    setLoading(true);
    try {
      const response = await authService.forgotPassword(trimmed);
      setSuccessMsg(response.message || 'OTP dispatched to your inbox.');
      setMailDispatch(response.mailDispatch || null);
      setStep(2);
      setTimerSeconds(600);
      setResendCooldown(30);
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Failed to dispatch OTP.');
    } finally {
      setLoading(false);
    }
  };

  /**
   * Step 2: Validates the 6-digit OTP code entered by the user
   */
  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setError('');

    if (!otp || otp.trim().length !== 6) {
      setError('Please enter the 6-digit OTP code.');
      return;
    }

    setLoading(true);
    try {
      const response = await authService.verifyOtp(email.trim().toLowerCase(), otp.trim());
      if (response.resetToken) {
        setResetToken(response.resetToken);
      }
      setSuccessMsg(response.message || 'OTP verified successfully.');
      setStep(3);
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Invalid or expired OTP.');
    } finally {
      setLoading(false);
    }
  };

  /**
   * Step 3: Updates stored user password credentials immediately
   */
  const handleResetPassword = async (e) => {
    e.preventDefault();
    setError('');

    if (newPassword.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      const response = await authService.resetPassword({
        email: email.trim().toLowerCase(),
        resetToken,
        newPassword,
      });
      setSuccessMsg(response.message || 'Password updated successfully!');
      setStep(4);
      if (onSuccess) onSuccess(email);
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Password update failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleResendOtp = async () => {
    if (resendCooldown > 0) return;
    setError('');
    setLoading(true);
    try {
      const response = await authService.forgotPassword(email.trim().toLowerCase());
      setSuccessMsg('A new OTP has been dispatched to your inbox.');
      setMailDispatch(response.mailDispatch || null);
      setTimerSeconds(600);
      setResendCooldown(45);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to resend OTP.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose} role="dialog" aria-modal="true">
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <button className="modal-close-btn" onClick={onClose} aria-label="Close modal">✕</button>

        <div className="modal-step-indicator">
          <div className={`step-dot ${step === 1 ? 'active' : step > 1 ? 'completed' : ''}`} />
          <div className={`step-dot ${step === 2 ? 'active' : step > 2 ? 'completed' : ''}`} />
          <div className={`step-dot ${step === 3 ? 'active' : step > 3 ? 'completed' : ''}`} />
        </div>

        {error && (
          <div className="login-alert login-alert-error">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="8" x2="12" y2="12" />
              <line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
            <span>{error}</span>
          </div>
        )}

        {successMsg && (
          <div className="login-alert login-alert-success">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M20 6 9 17l-5-5" />
            </svg>
            <span>{successMsg}</span>
          </div>
        )}

        {/* STEP 1: REQUEST OTP */}
        {step === 1 && (
          <form onSubmit={handleRequestOtp}>
            <div className="modal-header">
              <h2 className="modal-title">Reset Password</h2>
              <p className="modal-subtitle">Enter your registered GUC email to receive a verification OTP code</p>
            </div>
            <div className="form-group">
              <label htmlFor="reset-email" className="form-label">GUC Email Address</label>
              <input
                id="reset-email"
                type="email"
                className="form-input"
                placeholder="id@student.guc.edu.eg or name@guc.edu.eg"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <div className="modal-actions">
              <button type="submit" className="submit-btn" disabled={loading}>
                {loading ? 'Dispatching...' : 'Send Verification OTP'}
              </button>
            </div>
          </form>
        )}

        {/* STEP 2: VERIFY OTP */}
        {step === 2 && (
          <form onSubmit={handleVerifyOtp}>
            <div className="modal-header">
              <h2 className="modal-title">Verify OTP Code</h2>
              <p className="modal-subtitle">
                Enter the 6-digit code sent to <strong style={{ color: '#FFFFFF' }}>{email}</strong>
              </p>
            </div>

            <div className="otp-timer-box">
              <span>OTP Validity:</span>
              <span className="otp-timer-highlight">{formatTimer(timerSeconds)}</span>
            </div>

            {mailDispatch?.otp && (
              <div
                style={{
                  marginBottom: '14px',
                  padding: '10px 12px',
                  borderRadius: '8px',
                  background: 'rgba(255, 255, 255, 0.08)',
                  border: '1px solid rgba(255, 255, 255, 0.18)',
                  fontSize: '0.82rem',
                  color: '#e2e8f0',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                  <span>
                    <strong>GUC Mailbox Dispatch:</strong> OTP <code style={{ fontWeight: 700, color: '#fbbf24' }}>{mailDispatch.otp}</code>
                  </span>
                  <button
                    type="button"
                    onClick={() => setOtp(String(mailDispatch.otp))}
                    style={{
                      padding: '3px 8px',
                      borderRadius: '5px',
                      border: '1px solid rgba(251, 191, 36, 0.5)',
                      background: 'rgba(251, 191, 36, 0.16)',
                      color: '#fde68a',
                      fontSize: '0.76rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Auto-fill OTP
                  </button>
                </div>
              </div>
            )}

            <div className="form-group">
              <input
                id="otp"
                type="text"
                className="form-input otp-input-field"
                placeholder="••••••"
                maxLength={6}
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
                autoFocus
                required
              />
            </div>

            <div className="modal-actions">
              <button type="submit" className="submit-btn" disabled={loading || otp.length !== 6}>
                {loading ? 'Validating...' : 'Verify OTP Code'}
              </button>
              <button
                type="button"
                className="btn-secondary"
                disabled={resendCooldown > 0 || loading}
                onClick={handleResendOtp}
              >
                {resendCooldown > 0 ? `Resend Code in (${resendCooldown}s)` : 'Resend OTP Code'}
              </button>
            </div>
          </form>
        )}

        {/* STEP 3: SET NEW PASSWORD */}
        {step === 3 && (
          <form onSubmit={handleResetPassword}>
            <div className="modal-header">
              <h2 className="modal-title">Create New Password</h2>
              <p className="modal-subtitle">Set your new password to regain access to your account</p>
            </div>

            <div className="form-group">
              <label htmlFor="newPassword" className="form-label">New Password (min. 8 characters)</label>
              <input
                id="newPassword"
                type="password"
                className="form-input"
                placeholder="••••••••••••"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
              />
            </div>

            <div className="form-group" style={{ marginTop: '12px' }}>
              <label htmlFor="confirmPassword" className="form-label">Confirm New Password</label>
              <input
                id="confirmPassword"
                type="password"
                className="form-input"
                placeholder="••••••••••••"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
              />
            </div>

            <div className="modal-actions">
              <button type="submit" className="submit-btn" disabled={loading}>
                {loading ? 'Updating...' : 'Update Password Immediately'}
              </button>
            </div>
          </form>
        )}

        {/* STEP 4: SUCCESS CONFIRMATION */}
        {step === 4 && (
          <div style={{ textAlign: 'center', padding: '12px 0' }}>
            <div style={{ display: 'inline-flex', padding: '12px', borderRadius: '50%', background: 'var(--success-bg)', color: 'var(--success)', marginBottom: '16px' }}>
              <svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M20 6 9 17l-5-5" />
              </svg>
            </div>
            <h2 className="modal-title">Password Reset Complete</h2>
            <p className="modal-subtitle" style={{ marginBottom: '24px' }}>
              Sign in with your new password.
            </p>
            <button
              type="button"
              className="submit-btn"
              onClick={onClose}
            >
              Return to Login
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
