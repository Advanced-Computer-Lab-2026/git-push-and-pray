import { useEffect, useState } from 'react';
import {
  downloadSettlementDocumentPdf,
  getSettlementDocument,
} from '../../services/extraHoursReceiptConfirmationService';
import './ExtraHoursReceiptConfirmationPanel.css';

// Req 94: View and download a payment receipt or deferred-payment confirmation.
// - A paid receipt includes the payment method and transaction reference.
// - A deferred-payment confirmation includes the related installment, amount due and confirmation date
//   and MUST NOT be labelled as a paid receipt.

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

export default function ExtraHoursReceiptConfirmationPanel({ request }) {
  const [docData, setDocData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState('');

  const isSettled =
    request?.status === 'Paid' ||
    request?.status === 'Deferred to Next Installment' ||
    request?.settlementStatus === 'paid' ||
    request?.settlementStatus === 'deferred';

  useEffect(() => {
    let active = true;
    setError('');
    setDocData(null);

    if (!request?.id || !isSettled) return undefined;

    setLoading(true);
    getSettlementDocument(request.id)
      .then((data) => {
        if (active) setDocData(data);
      })
      .catch((err) => {
        if (active) {
          setError(err?.response?.data?.message || 'Could not load your document.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [request?.id, request?.status, request?.settlementStatus, isSettled]);

  if (!request || !isSettled) return null;

  const isPaid = docData?.documentType === 'paid_receipt';

  const handleDownloadPdf = async () => {
    if (!docData) return;
    setDownloading(true);
    setError('');
    try {
      const filename = isPaid
        ? `extra-hours-payment-receipt-${docData.transactionReference}.pdf`
        : `extra-hours-deferred-payment-confirmation-${docData.deferredChargeReference}.pdf`;
      await downloadSettlementDocumentPdf(request.id, filename);
    } catch (err) {
      setError(err?.message || 'Could not download the PDF.');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <section
      className={`ehrc-panel${isPaid ? ' ehrc-panel--paid' : ' ehrc-panel--deferred'}`}
      aria-labelledby="ehrc-heading"
      data-testid="ehrc-panel"
    >
      {loading ? (
        <p className="ehrc-loading">Loading settlement document…</p>
      ) : docData ? (
        <>
          <header className="ehrc-header">
            <div>
              <span className="ehrc-badge" data-testid="ehrc-doc-badge">
                {isPaid ? 'Paid Receipt' : 'Deferred-Payment Confirmation'}
              </span>
              <h3 id="ehrc-heading" data-testid="ehrc-doc-title">
                {docData.documentTitle}
              </h3>
            </div>
            <button
              type="button"
              className="btn-primary ehrc-download-btn"
              onClick={handleDownloadPdf}
              disabled={downloading}
              data-testid="ehrc-download-btn"
            >
              {downloading
                ? 'Downloading PDF…'
                : isPaid
                ? 'Download Payment Receipt (PDF)'
                : 'Download Deferred-Payment Confirmation (PDF)'}
            </button>
          </header>

          {isPaid ? (
            <dl className="ehrc-grid" data-testid="ehrc-paid-details">
              <div>
                <dt>Payment Method</dt>
                <dd>{docData.paymentMethodLabel}</dd>
              </div>
              <div>
                <dt>Transaction Reference</dt>
                <dd>{docData.transactionReference}</dd>
              </div>
              <div>
                <dt>Amount Paid</dt>
                <dd>{money(docData.amountPaid, docData.currency)}</dd>
              </div>
              <div>
                <dt>Payment Date</dt>
                <dd>{formatDate(docData.paidAt)}</dd>
              </div>
            </dl>
          ) : (
            <dl className="ehrc-grid" data-testid="ehrc-deferred-details">
              <div>
                <dt>Related Installment</dt>
                <dd>{docData.relatedInstallment}</dd>
              </div>
              <div>
                <dt>Amount Due</dt>
                <dd>{money(docData.amountDue, docData.currency)}</dd>
              </div>
              <div>
                <dt>Confirmation Date</dt>
                <dd>{formatDate(docData.confirmationDate)}</dd>
              </div>
              <div>
                <dt>Deferred-Charge Reference</dt>
                <dd>{docData.deferredChargeReference}</dd>
              </div>
            </dl>
          )}
        </>
      ) : null}

      {error && (
        <p className="ehrc-alert" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
