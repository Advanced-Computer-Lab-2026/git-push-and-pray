import { useEffect, useState } from 'react';
import {
  getGatewayPaymentAttempts,
  recordGatewayPaymentAttempt,
  retryGatewayPaymentAttempt,
} from '../../services/extraHoursGatewayRetryService';
import './ExtraHoursGatewayRetryPanel.css';

// Req 93: Retry a failed or cancelled third-party gateway payment.
// - Lists failed or cancelled third-party gateway payment attempts on the approved request.
// - Lets the student simulate a failed/cancelled sandbox gateway attempt or retry an existing
//   failed/cancelled attempt with valid sandbox card details (never storing cardNumber/CVV).

const money = (value, currency = 'EGP') =>
  new Intl.NumberFormat('en-GB', { style: 'currency', currency, maximumFractionDigits: 2 }).format(value ?? 0);

const dateFormatter = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
const formatDate = (value) => {
  const date = new Date(value);
  return value && !Number.isNaN(date.getTime()) ? dateFormatter.format(date) : '—';
};

const formatCardholderInput = (value) => value.replace(/[^A-Za-z\s.'-]/g, '').slice(0, 60);

const formatCardNumberInput = (value) => {
  const digits = value.replace(/\D/g, '').slice(0, 16);
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
};

const formatExpiryInput = (value) => {
  const digits = value.replace(/\D/g, '').slice(0, 4);
  if (digits.length === 1 && Number(digits) > 1) {
    return `0${digits}/`;
  }
  if (digits.length >= 2) {
    const mm = Math.min(Math.max(Number(digits.slice(0, 2)), 1), 12)
      .toString()
      .padStart(2, '0');
    const yy = digits.slice(2, 4);
    return yy.length > 0 || value.includes('/') ? `${mm}/${yy}` : mm;
  }
  return digits;
};

const formatCvvInput = (value) => value.replace(/\D/g, '').slice(0, 4);

export default function ExtraHoursGatewayRetryPanel({ request, onRequestUpdated }) {
  const [attempts, setAttempts] = useState([]);
  const [loading, setLoading] = useState(false);
  const [retryTargetId, setRetryTargetId] = useState(null);

  const [cardholderName, setCardholderName] = useState('');
  const [cardNumber, setCardNumber] = useState('');
  const [expiry, setExpiry] = useState('');
  const [cvv, setCvv] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [retrySuccess, setRetrySuccess] = useState(null);

  useEffect(() => {
    setError('');
    setRetrySuccess(null);
    setRetryTargetId(null);
  }, [request?.id]);

  useEffect(() => {
    let active = true;
    if (!request?.id) return undefined;

    setLoading(true);
    getGatewayPaymentAttempts(request.id)
      .then((list) => {
        if (!active) return;
        setAttempts(list || []);
        const firstRetryable = (list || []).find((p) => p.status === 'failed' || p.status === 'cancelled');
        setRetryTargetId(firstRetryable ? firstRetryable.id : null);
      })
      .catch(() => {
        if (active) setAttempts([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [request?.id, request?.status]);

  if (!request) return null;

  const isAwaitingPayment = request.status === 'Awaiting Payment Choice';
  const retryableAttempts = attempts.filter((p) => p.status === 'failed' || p.status === 'cancelled');

  if (retrySuccess) {
    return (
      <section
        className="ehgr-panel ehgr-success"
        aria-labelledby="ehgr-success-heading"
        data-testid="ehgr-retry-success"
      >
        <div className="ehgr-success__badge">Gateway Retry Confirmed</div>
        <h3 id="ehgr-success-heading">Payment Succeeded & Extra Hours Activated</h3>
        <p className="ehgr-success__desc">
          Your retry of the {retrySuccess.retriedFromStatus} gateway payment succeeded for{' '}
          <strong>{money(retrySuccess.payment.amount, retrySuccess.payment.currency)}</strong> (card ending{' '}
          <strong>•••• {retrySuccess.payment.cardLast4}</strong>).
        </p>
        <dl className="ehgr-success__meta">
          <div>
            <dt>New Transaction Reference</dt>
            <dd>{retrySuccess.payment.transactionReference}</dd>
          </div>
          <div>
            <dt>Approved Credit-Hour Limit</dt>
            <dd>{retrySuccess.activation?.approvedCreditHourLimit} hours</dd>
          </div>
        </dl>
      </section>
    );
  }

  if (!isAwaitingPayment && retryableAttempts.length === 0) {
    return null;
  }

  const cardDigits = cardNumber.replace(/\D/g, '');
  const isGatewayValid =
    /^[A-Za-z][A-Za-z\s.'-]{1,59}$/.test(cardholderName.trim()) &&
    cardDigits.length === 16 &&
    /^(0[1-9]|1[0-2])\/\d{2}$/.test(expiry) &&
    /^\d{3,4}$/.test(cvv);

  const handleSimulateAttempt = async (outcome) => {
    setSubmitting(true);
    setError('');
    try {
      const result = await recordGatewayPaymentAttempt(request.id, {
        outcome,
        gatewayDetails: cardDigits.length === 16 ? { cardholderName: cardholderName || 'Student', cardNumber, expiry: expiry || '12/28', cvv: cvv || '123' } : {},
      });
      setAttempts((prev) => [result.attempt, ...prev]);
      setRetryTargetId(result.attempt.id);
      if (onRequestUpdated && result.request) {
        onRequestUpdated(result.request);
      }
    } catch (err) {
      setError(err?.response?.data?.message || 'Could not record gateway attempt.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRetrySubmit = async (event) => {
    event.preventDefault();
    if (!isGatewayValid || !retryTargetId) return;

    setSubmitting(true);
    setError('');
    try {
      const result = await retryGatewayPaymentAttempt(request.id, {
        paymentId: retryTargetId,
        gatewayDetails: {
          cardholderName,
          cardNumber,
          expiry,
          cvv,
        },
      });
      setCardNumber('');
      setCvv('');
      setExpiry('');
      setRetrySuccess(result);
      if (onRequestUpdated && result.request) {
        onRequestUpdated(result.request);
      }
    } catch (err) {
      setError(err?.response?.data?.message || 'Gateway retry failed. Please check your card details and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="ehgr-panel" aria-labelledby="ehgr-heading" data-testid="ehgr-panel">
      <div className="ehgr-header">
        <div>
          <p className="ehgr-eyebrow">Third-Party Gateway Recovery</p>
          <h3 id="ehgr-heading">Failed or Cancelled Gateway Payments</h3>
        </div>
        {isAwaitingPayment && (
          <div className="ehgr-sim-btns">
            <button
              type="button"
              className="btn-secondary ehgr-sim-btn"
              onClick={() => handleSimulateAttempt('failed')}
              disabled={submitting}
            >
              Simulate Failed Gateway Attempt
            </button>
            <button
              type="button"
              className="btn-secondary ehgr-sim-btn"
              onClick={() => handleSimulateAttempt('cancelled')}
              disabled={submitting}
            >
              Simulate Cancelled Gateway Attempt
            </button>
          </div>
        )}
      </div>

      {loading ? (
        <p className="ehgr-empty">Checking gateway payment attempts…</p>
      ) : retryableAttempts.length === 0 ? (
        <p className="ehgr-empty">
          No failed or cancelled third-party gateway payments recorded for this request.
        </p>
      ) : (
        <>
          <ul className="ehgr-attempts" aria-label="Failed or cancelled gateway attempts">
            {retryableAttempts.map((item) => {
              const selected = item.id === retryTargetId;
              return (
                <li key={item.id} className={`ehgr-attempt${selected ? ' is-selected' : ''}`}>
                  <div className="ehgr-attempt__info">
                    <span className={`ehgr-status ehgr-status--${item.status}`}>
                      {item.status === 'failed' ? 'Failed' : 'Cancelled'}
                    </span>
                    <span className="ehgr-ref">{item.transactionReference}</span>
                    {item.cardLast4 && <span className="ehgr-card">•••• {item.cardLast4}</span>}
                    <span className="ehgr-date">{formatDate(item.paidAt)}</span>
                  </div>
                  <div className="ehgr-attempt__right">
                    <span className="ehgr-amount">{money(item.amount, item.currency)}</span>
                    {isAwaitingPayment && (
                      <button
                        type="button"
                        className="btn-secondary ehgr-select-retry"
                        onClick={() => {
                          setRetryTargetId(item.id);
                          setError('');
                        }}
                      >
                        {selected ? 'Selected to Retry' : 'Retry This Attempt'}
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>

          {isAwaitingPayment && retryTargetId && (
            <form onSubmit={handleRetrySubmit} className="ehgr-retry-form" data-testid="ehgr-retry-form">
              <h4>Retry Selected Gateway Payment ({money(request.totalCost, request.currency)})</h4>
              <div className="ehgr-fields">
                <div className="ehgr-field">
                  <label htmlFor={`retry-holder-${request.id}`}>Cardholder Name</label>
                  <input
                    id={`retry-holder-${request.id}`}
                    type="text"
                    placeholder="e.g. Hassan Mahmoud"
                    maxLength={60}
                    value={cardholderName}
                    onChange={(e) => setCardholderName(formatCardholderInput(e.target.value))}
                    required
                    disabled={submitting}
                  />
                </div>

                <div className="ehgr-field">
                  <label htmlFor={`retry-card-${request.id}`}>Sandbox Card Number</label>
                  <input
                    id={`retry-card-${request.id}`}
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    placeholder="4111 1111 1111 4242"
                    maxLength={19}
                    value={cardNumber}
                    onChange={(e) => setCardNumber(formatCardNumberInput(e.target.value))}
                    required
                    disabled={submitting}
                  />
                </div>

                <div className="ehgr-field-row">
                  <div className="ehgr-field">
                    <label htmlFor={`retry-expiry-${request.id}`}>Expiry (MM/YY)</label>
                    <input
                      id={`retry-expiry-${request.id}`}
                      type="text"
                      inputMode="numeric"
                      placeholder="12/28"
                      maxLength={5}
                      value={expiry}
                      onChange={(e) => setExpiry(formatExpiryInput(e.target.value))}
                      required
                      disabled={submitting}
                    />
                  </div>

                  <div className="ehgr-field">
                    <label htmlFor={`retry-cvv-${request.id}`}>CVV</label>
                    <input
                      id={`retry-cvv-${request.id}`}
                      type="password"
                      inputMode="numeric"
                      autoComplete="off"
                      placeholder="123"
                      maxLength={4}
                      value={cvv}
                      onChange={(e) => setCvv(formatCvvInput(e.target.value))}
                      required
                      disabled={submitting}
                    />
                  </div>
                </div>
              </div>

              {error && (
                <p className="ehgr-alert ehgr-alert--error" role="alert">
                  {error}
                </p>
              )}

              <div className="ehgr-actions">
                <span className="ehgr-note">
                  Card numbers, CVVs and gateway passwords are never stored.
                </span>
                <button
                  type="submit"
                  className="btn-primary ehgr-submit"
                  disabled={submitting || !isGatewayValid}
                >
                  {submitting ? 'Retrying Gateway Payment…' : `Retry Gateway Payment (${money(request.totalCost, request.currency)})`}
                </button>
              </div>
            </form>
          )}
        </>
      )}
    </section>
  );
}
