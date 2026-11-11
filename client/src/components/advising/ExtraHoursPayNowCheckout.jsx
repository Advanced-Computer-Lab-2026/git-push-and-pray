import { useEffect, useState } from 'react';
import { payApprovedExtraHoursNow } from '../../services/extraHoursPaymentNowService';
import { getAdvisorWalletBalanceAndTransactions } from '../../services/view_advisor_wallet_bal_trans';
import './ExtraHoursPayNowCheckout.css';

// Req 91: Choose my wallet or a third-party payment gateway and pay the approved extra-hours amount now.
// - Wallet payment requires a sufficient balance; split payments are not required.
// - The gateway is a sandbox, and the platform must NOT store card numbers, CVVs or gateway passwords.
// - Apply the approved hours and courses only after successful payment.

const money = (value, currency = 'EGP') =>
  new Intl.NumberFormat('en-GB', { style: 'currency', currency, maximumFractionDigits: 2 }).format(value ?? 0);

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

export default function ExtraHoursPayNowCheckout({ request, onRequestUpdated }) {
  const [method, setMethod] = useState('wallet');
  const [walletBalance, setWalletBalance] = useState(null);
  const [walletLoading, setWalletLoading] = useState(false);

  const [cardholderName, setCardholderName] = useState('');
  const [cardNumber, setCardNumber] = useState('');
  const [expiry, setExpiry] = useState('');
  const [cvv, setCvv] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState(null);

  useEffect(() => {
    setError('');
    setReceipt(null);
  }, [request?.id]);

  useEffect(() => {
    let active = true;
    if (!request || request.status !== 'Awaiting Payment Choice') return undefined;

    setWalletLoading(true);
    getAdvisorWalletBalanceAndTransactions()
      .then((wallet) => {
        if (active) setWalletBalance(Number(wallet?.balance ?? 0));
      })
      .catch(() => {
        if (active) setWalletBalance(null);
      })
      .finally(() => {
        if (active) setWalletLoading(false);
      });

    return () => {
      active = false;
    };
  }, [request?.id, request?.status]);

  if (!request) return null;

  const isAwaitingPayment = request.status === 'Awaiting Payment Choice';
  const isPayNowSelected = request.settlementOption === 'pay_now';

  if (receipt) {
    return (
      <section className="ehpn-panel ehpn-receipt" aria-labelledby="ehpn-receipt-heading" data-testid="ehpn-receipt">
        <div className="ehpn-receipt__badge">Payment Confirmed</div>
        <h3 id="ehpn-receipt-heading">Extra Hours & Courses Activated</h3>
        <p className="ehpn-receipt__desc">
          Your payment of <strong>{money(receipt.payment.amount, receipt.payment.currency)}</strong> was completed via{' '}
          <strong>{receipt.payment.method === 'wallet' ? 'Student Wallet' : `Sandbox Gateway (•••• ${receipt.payment.cardLast4})`}</strong>.
        </p>
        <dl className="ehpn-receipt__meta">
          <div>
            <dt>Transaction Reference</dt>
            <dd>{receipt.payment.transactionReference}</dd>
          </div>
          <div>
            <dt>Approved Credit-Hour Limit</dt>
            <dd>{receipt.activation?.approvedCreditHourLimit} hours</dd>
          </div>
          {receipt.payment.walletBalanceAfter !== null && receipt.payment.walletBalanceAfter !== undefined && (
            <div>
              <dt>Remaining Wallet Balance</dt>
              <dd>{money(receipt.payment.walletBalanceAfter, receipt.payment.currency)}</dd>
            </div>
          )}
        </dl>
      </section>
    );
  }

  if (!isAwaitingPayment || !isPayNowSelected) {
    return null;
  }

  const amountDue = Number(request.totalCost || 0);
  const insufficientWallet = walletBalance !== null && walletBalance < amountDue;
  const cardDigits = cardNumber.replace(/\D/g, '');
  const isGatewayValid =
    /^[A-Za-z][A-Za-z\s.'-]{1,59}$/.test(cardholderName.trim()) &&
    cardDigits.length === 16 &&
    /^(0[1-9]|1[0-2])\/\d{2}$/.test(expiry) &&
    /^\d{3,4}$/.test(cvv);

  const handlePayNow = async (event) => {
    event.preventDefault();
    if (method === 'gateway' && !isGatewayValid) {
      setError('Please enter a valid cardholder name, 16-digit card number, MM/YY expiry date, and 3-or-4-digit numeric CVV.');
      return;
    }
    setSubmitting(true);
    setError('');

    try {
      const payload =
        method === 'wallet'
          ? { method: 'wallet' }
          : {
              method: 'gateway',
              gatewayDetails: {
                cardholderName,
                cardNumber,
                expiry,
                cvv,
              },
            };

      const result = await payApprovedExtraHoursNow(request.id, payload);
      // Immediately clear sensitive card inputs from state
      setCardNumber('');
      setCvv('');
      setExpiry('');
      setReceipt(result);
      if (result.payment?.walletBalanceAfter !== null && result.payment?.walletBalanceAfter !== undefined) {
        setWalletBalance(result.payment.walletBalanceAfter);
      }
      if (onRequestUpdated && result.request) {
        onRequestUpdated(result.request);
      }
    } catch (err) {
      const msg = err?.response?.data?.message || 'Payment could not be completed. Please try again.';
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="ehpn-panel" aria-labelledby="ehpn-heading" data-testid="ehpn-checkout">
      <div className="ehpn-header">
        <div>
          <p className="ehpn-eyebrow">Immediate Payment (Req 91)</p>
          <h3 id="ehpn-heading">Pay {money(amountDue, request.currency)} Now</h3>
        </div>
        <span className="ehpn-sandbox-tag">Secure Sandbox</span>
      </div>

      <form onSubmit={handlePayNow} className="ehpn-form">
        <div className="ehpn-methods" role="radiogroup" aria-label="Payment method">
          <label className={`ehpn-method${method === 'wallet' ? ' is-selected' : ''}`}>
            <input
              type="radio"
              name={`pay-now-method-${request.id}`}
              value="wallet"
              checked={method === 'wallet'}
              onChange={() => {
                setMethod('wallet');
                setError('');
              }}
              disabled={submitting}
            />
            <div className="ehpn-method__body">
              <span className="ehpn-method__title">My Student Wallet</span>
              <span className="ehpn-method__desc">
                {walletLoading
                  ? 'Checking wallet balance…'
                  : walletBalance !== null
                  ? `Available balance: ${money(walletBalance, request.currency)}`
                  : 'Pay using your available GUC wallet balance'}
              </span>
            </div>
          </label>

          <label className={`ehpn-method${method === 'gateway' ? ' is-selected' : ''}`}>
            <input
              type="radio"
              name={`pay-now-method-${request.id}`}
              value="gateway"
              checked={method === 'gateway'}
              onChange={() => {
                setMethod('gateway');
                setError('');
              }}
              disabled={submitting}
            />
            <div className="ehpn-method__body">
              <span className="ehpn-method__title">Third-Party Payment Gateway (Sandbox)</span>
              <span className="ehpn-method__desc">
                Pay by card through the sandbox gateway. Card numbers and CVVs are never stored.
              </span>
            </div>
          </label>
        </div>

        {method === 'wallet' && insufficientWallet && (
          <p className="ehpn-wallet-warning" data-testid="ehpn-insufficient-wallet">
            Your wallet balance ({money(walletBalance, request.currency)}) is less than the required amount (
            {money(amountDue, request.currency)}). Split payments are not supported — please top up your wallet or use the
            Third-Party Payment Gateway.
          </p>
        )}

        {method === 'gateway' && (
          <div className="ehpn-gateway-fields" data-testid="ehpn-gateway-fields">
            <div className="ehpn-field">
              <label htmlFor={`cardholder-${request.id}`}>Cardholder Name</label>
              <input
                id={`cardholder-${request.id}`}
                type="text"
                placeholder="e.g. Farida Nasser"
                maxLength={60}
                value={cardholderName}
                onChange={(e) => setCardholderName(formatCardholderInput(e.target.value))}
                required
                disabled={submitting}
              />
            </div>

            <div className="ehpn-field">
              <label htmlFor={`cardnumber-${request.id}`}>Sandbox Card Number</label>
              <input
                id={`cardnumber-${request.id}`}
                type="text"
                inputMode="numeric"
                autoComplete="off"
                placeholder="4111 1111 1111 4242"
                maxLength={19}
                pattern="\d{4} \d{4} \d{4} \d{4}"
                title="16-digit card number (XXXX XXXX XXXX XXXX)"
                value={cardNumber}
                onChange={(e) => setCardNumber(formatCardNumberInput(e.target.value))}
                required
                disabled={submitting}
              />
            </div>

            <div className="ehpn-field-row">
              <div className="ehpn-field">
                <label htmlFor={`expiry-${request.id}`}>Expiry (MM/YY)</label>
                <input
                  id={`expiry-${request.id}`}
                  type="text"
                  inputMode="numeric"
                  placeholder="12/28"
                  maxLength={5}
                  pattern="(0[1-9]|1[0-2])\/\d{2}"
                  title="MM/YY (e.g. 12/28)"
                  value={expiry}
                  onChange={(e) => setExpiry(formatExpiryInput(e.target.value))}
                  required
                  disabled={submitting}
                />
              </div>

              <div className="ehpn-field">
                <label htmlFor={`cvv-${request.id}`}>CVV</label>
                <input
                  id={`cvv-${request.id}`}
                  type="password"
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="123"
                  maxLength={4}
                  pattern="\d{3,4}"
                  title="3 or 4 digit security code"
                  value={cvv}
                  onChange={(e) => setCvv(formatCvvInput(e.target.value))}
                  required
                  disabled={submitting}
                />
              </div>
            </div>

            <p className="ehpn-security-note">
              Sandbox mode: Card numbers, CVVs and gateway passwords are never stored by the platform.
            </p>
          </div>
        )}

        {error && (
          <p className="ehpn-alert ehpn-alert--error" role="alert">
            {error}
          </p>
        )}

        <div className="ehpn-actions">
          <span className="ehpn-note">
            Approved extra hours ({request.totalHours} h) and courses will be activated immediately after payment succeeds.
          </span>
          <button
            type="submit"
            className="btn-primary ehpn-submit"
            disabled={
              submitting ||
              (method === 'wallet' && insufficientWallet) ||
              (method === 'gateway' && !isGatewayValid)
            }
          >
            {submitting
              ? 'Processing Payment…'
              : `Pay ${money(amountDue, request.currency)} with ${method === 'wallet' ? 'Wallet' : 'Gateway'}`}
          </button>
        </div>
      </form>
    </section>
  );
}
