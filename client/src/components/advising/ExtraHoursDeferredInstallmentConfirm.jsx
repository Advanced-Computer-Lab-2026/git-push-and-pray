import { useEffect, useState } from 'react';
import { confirmExtraHoursNextInstallment } from '../../services/extraHoursDeferredInstallmentService';
import './ExtraHoursDeferredInstallmentConfirm.css';

// Req 92: Confirm that the approved extra-hours amount will be added to my next university installment.
// - Confirmation creates an outstanding deferred charge linked to the next installment and immediately activates
//   the approved hours and courses.
// - The amount must NOT also be charged to the wallet or gateway.

const money = (value, currency = 'EGP') =>
  new Intl.NumberFormat('en-GB', { style: 'currency', currency, maximumFractionDigits: 2 }).format(value ?? 0);

const dateFormatter = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});
const formatDate = (value) => {
  const date = new Date(value);
  return value && !Number.isNaN(date.getTime()) ? dateFormatter.format(date) : '—';
};

export default function ExtraHoursDeferredInstallmentConfirm({ request, onRequestUpdated }) {
  const [checked, setChecked] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [confirmation, setConfirmation] = useState(null);

  useEffect(() => {
    setChecked(false);
    setError('');
    setConfirmation(null);
  }, [request?.id]);

  if (!request) return null;

  if (confirmation) {
    return (
      <section
        className="ehdi-panel ehdi-confirmed"
        aria-labelledby="ehdi-confirmed-heading"
        data-testid="ehdi-confirmation"
      >
        <div className="ehdi-confirmed__badge">Deferred-Payment Confirmation</div>
        <h3 id="ehdi-confirmed-heading">Added to Next University Installment</h3>
        <p className="ehdi-confirmed__desc">
          An outstanding deferred charge of{' '}
          <strong>{money(confirmation.deferredCharge.amountDue, confirmation.deferredCharge.currency)}</strong> has been
          linked to your next installment, and your approved extra hours and courses are now active. No charge was made
          to your wallet or payment gateway.
        </p>
        <dl className="ehdi-confirmed__meta">
          <div>
            <dt>Related Installment</dt>
            <dd>{confirmation.deferredCharge.installmentLabel}</dd>
          </div>
          <div>
            <dt>Amount Due</dt>
            <dd>{money(confirmation.deferredCharge.amountDue, confirmation.deferredCharge.currency)}</dd>
          </div>
          <div>
            <dt>Deferred-Charge Reference</dt>
            <dd>{confirmation.deferredCharge.deferredChargeReference}</dd>
          </div>
          <div>
            <dt>Confirmation Date</dt>
            <dd>{formatDate(confirmation.deferredCharge.confirmedAt)}</dd>
          </div>
          <div>
            <dt>Approved Credit-Hour Limit</dt>
            <dd>{confirmation.activation?.approvedCreditHourLimit} hours (+{request.totalHours} h activated)</dd>
          </div>
          <div>
            <dt>Activated Courses on Schedule</dt>
            <dd>
              {(request.courses || []).map((c) => `${c.code} — ${c.name} (${c.creditHours} h)`).join(', ') ||
                'Approved courses activated'}
            </dd>
          </div>
          <div>
            <dt>Wallet / Gateway Charged</dt>
            <dd>{money(0, confirmation.deferredCharge.currency)} (Deferred to Next Installment)</dd>
          </div>
        </dl>
      </section>
    );
  }

  const isAwaitingPayment = request.status === 'Awaiting Payment Choice';
  const isInstallmentSelected = request.settlementOption === 'next_installment';

  if (!isAwaitingPayment || !isInstallmentSelected) {
    return null;
  }

  const amountDue = Number(request.totalCost || 0);
  const installmentName = request.term?.label
    ? `Next University Installment (${request.term.label})`
    : 'Next University Installment';

  const handleConfirm = async (event) => {
    event.preventDefault();
    if (!checked) return;

    setSubmitting(true);
    setError('');
    try {
      const result = await confirmExtraHoursNextInstallment(request.id);
      setConfirmation(result);
      if (onRequestUpdated && result.request) {
        onRequestUpdated(result.request);
      }
    } catch (err) {
      const msg =
        err?.response?.data?.message ||
        'Could not confirm adding the amount to your next installment. Please try again.';
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="ehdi-panel" aria-labelledby="ehdi-heading" data-testid="ehdi-confirm-panel">
      <div className="ehdi-header">
        <div>
          <p className="ehdi-eyebrow">Deferred Installment Settlement</p>
          <h3 id="ehdi-heading">Confirm Adding {money(amountDue, request.currency)} to Next Installment</h3>
        </div>
        <span className="ehdi-tag">No Immediate Charge</span>
      </div>

      <dl className="ehdi-summary">
        <div>
          <dt>Target Installment</dt>
          <dd>{installmentName}</dd>
        </div>
        <div>
          <dt>Deferred Amount Due</dt>
          <dd>{money(amountDue, request.currency)}</dd>
        </div>
        <div>
          <dt>Extra Hours to Activate</dt>
          <dd>{request.totalHours} credit hours</dd>
        </div>
      </dl>

      <form onSubmit={handleConfirm} className="ehdi-form">
        <label className="ehdi-checkbox">
          <input
            type="checkbox"
            checked={checked}
            onChange={(e) => {
              setChecked(e.target.checked);
              setError('');
            }}
            disabled={submitting}
          />
          <span>
            I confirm that <strong>{money(amountDue, request.currency)}</strong> will be added as an outstanding
            deferred charge on my next university installment. I understand my wallet and payment gateway will{' '}
            <strong>not</strong> be charged now, and my approved extra hours and courses will be activated immediately.
          </span>
        </label>

        {error && (
          <p className="ehdi-alert ehdi-alert--error" role="alert">
            {error}
          </p>
        )}

        <div className="ehdi-actions">
          <span className="ehdi-note">
            Confirming finalizes your settlement choice as <strong>Deferred to Next Installment</strong>.
          </span>
          <button
            type="submit"
            className="btn-primary ehdi-submit"
            disabled={submitting || !checked}
          >
            {submitting ? 'Confirming…' : `Confirm & Add ${money(amountDue, request.currency)} to Next Installment`}
          </button>
        </div>
      </form>
    </section>
  );
}
