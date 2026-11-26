import { useEffect, useState } from 'react';
import { chooseExtraHoursPaymentOption } from '../../services/extraHoursPaymentChoiceService';
import './ExtraHoursPaymentChoicePanel.css';

// Req 90: Choose to pay an approved extra-hours request now or add its amount to the next university installment.
// The request remains Awaiting Payment Choice until one option is confirmed.

const OPTIONS = [
  {
    value: 'pay_now',
    title: 'Pay Now',
    description:
      'Settle the approved amount immediately using your student wallet or the payment gateway.',
  },
  {
    value: 'next_installment',
    title: 'Add to Next University Installment',
    description:
      'Defer this amount so it is added as an outstanding charge on your next university installment.',
  },
];

const OPTION_LABELS = {
  pay_now: 'Pay Now',
  next_installment: 'Add to Next University Installment',
};

const money = (value, currency = 'EGP') =>
  new Intl.NumberFormat('en-GB', { style: 'currency', currency, maximumFractionDigits: 2 }).format(value ?? 0);

export default function ExtraHoursPaymentChoicePanel({ request, onRequestUpdated }) {
  const [selectedOption, setSelectedOption] = useState(request?.settlementOption || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  useEffect(() => {
    setSelectedOption(request?.settlementOption || '');
    setError('');
    setFeedback('');
  }, [request?.id, request?.settlementOption]);

  if (!request) return null;

  const isAwaitingChoice = request.status === 'Awaiting Payment Choice';
  const currentChoiceLabel = request.settlementOption ? OPTION_LABELS[request.settlementOption] : null;

  const handleSave = async (event) => {
    event.preventDefault();
    if (!selectedOption || !isAwaitingChoice) return;

    setSaving(true);
    setError('');
    setFeedback('');
    try {
      const updated = await chooseExtraHoursPaymentOption(request.id, selectedOption);
      setFeedback(
        updated.settlementOption === 'pay_now'
          ? 'Payment option saved: "Pay Now". Complete your payment in the checkout section below to confirm and change status to Paid.'
          : 'Payment option saved: "Add to Next University Installment". Confirm the deferral in the section below to change status to Deferred to Next Installment.',
      );
      if (onRequestUpdated) onRequestUpdated(updated);
      setTimeout(() => {
        const targetSelector =
          updated.settlementOption === 'pay_now'
            ? '[data-testid="ehpn-checkout"]'
            : '[data-testid="ehdi-confirm-panel"]';
        const el = document.querySelector(targetSelector);
        if (el && typeof el.scrollIntoView === 'function') {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }, 80);
    } catch (err) {
      const msg = err?.response?.data?.message || 'Could not save your payment option. Please try again.';
      setError(msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="ehpc-panel" aria-labelledby="ehpc-heading">
      <div className="ehpc-header">
        <div>
          <p className="ehpc-eyebrow">Settlement Choice</p>
          <h3 id="ehpc-heading">Choose how to settle {money(request.totalCost, request.currency)}</h3>
        </div>
        {currentChoiceLabel && (
          <span className="ehpc-selected-pill" data-testid="ehpc-current-choice">
            Selected: {currentChoiceLabel}
          </span>
        )}
      </div>

      {!isAwaitingChoice ? (
        <p className="ehpc-locked-note" data-testid="ehpc-locked">
          This request is already <strong>{request.status}</strong>
          {currentChoiceLabel ? ` (${currentChoiceLabel})` : ''}. The payment option can no longer be changed.
        </p>
      ) : (
        <form onSubmit={handleSave} className="ehpc-form">
          <div className="ehpc-options" role="radiogroup" aria-label="Payment options">
            {OPTIONS.map((option) => {
              const checked = selectedOption === option.value;
              return (
                <label
                  key={option.value}
                  className={`ehpc-option${checked ? ' is-selected' : ''}`}
                >
                  <input
                    type="radio"
                    name={`payment-choice-${request.id}`}
                    value={option.value}
                    checked={checked}
                    onChange={() => {
                      setSelectedOption(option.value);
                      setError('');
                      setFeedback('');
                    }}
                    disabled={saving}
                  />
                  <div className="ehpc-option__body">
                    <span className="ehpc-option__title">{option.title}</span>
                    <span className="ehpc-option__desc">{option.description}</span>
                  </div>
                </label>
              );
            })}
          </div>

          {error && (
            <p className="ehpc-alert ehpc-alert--error" role="alert">
              {error}
            </p>
          )}

          {feedback && (
            <p className="ehpc-alert ehpc-alert--success" role="status">
              {feedback}
            </p>
          )}

          <div className="ehpc-actions">
            <span className="ehpc-status-note">
              Status remains <strong>Awaiting Payment Choice</strong> until your selected settlement is completed.
            </span>
            <button
              type="submit"
              className="btn-primary ehpc-submit"
              disabled={saving || !selectedOption}
            >
              {saving ? 'Saving choice…' : 'Save Payment Option'}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
