import { useEffect, useState } from 'react';
import ExtraHoursPaymentChoicePanel from '../components/advising/ExtraHoursPaymentChoicePanel';
import ExtraHoursPayNowCheckout from '../components/advising/ExtraHoursPayNowCheckout';
import ExtraHoursDeferredInstallmentConfirm from '../components/advising/ExtraHoursDeferredInstallmentConfirm';
import ExtraHoursGatewayRetryPanel from '../components/advising/ExtraHoursGatewayRetryPanel';
import ExtraHoursReceiptConfirmationPanel from '../components/advising/ExtraHoursReceiptConfirmationPanel';
import ExtraHoursFinancialHistorySection from '../components/advising/ExtraHoursFinancialHistorySection';
import ExtraHoursStatusHistorySection from '../components/advising/ExtraHoursStatusHistorySection';
import { getApprovedExtraHoursRequest, getApprovedExtraHoursRequests } from '../services/extraHoursRequestService';
import { requestFinancialReversal } from '../services/extraHoursReversalService';
import './ApprovedExtraHoursRequests.css';
import PageHero from '../components/common/PageHero';
import LoadingState from '../components/common/LoadingState';
import Modal from '../components/common/Modal';
import ExtraHoursPagination from '../components/common/ExtraHoursPagination';

const PAGE_SIZE = 5;

// Req 88: view a Coordinator-approved extra-hours request with its courses, credit hours,
// price per hour, subtotals and total cost.

const money = (value, currency = 'EGP') =>
  new Intl.NumberFormat('en-GB', { style: 'currency', currency, maximumFractionDigits: 2 }).format(value ?? 0);

const dateFormatter = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
const formatDate = (value) => {
  const date = new Date(value);
  return value && !Number.isNaN(date.getTime()) ? dateFormatter.format(date) : '—';
};

const STATUS_TONE = {
  'Awaiting Payment Choice': 'warning',
  Paid: 'success',
  'Deferred to Next Installment': 'info',
  Refunded: 'muted',
};

function StatusBadge({ status }) {
  return <span className={`ehr-badge ehr-badge--${STATUS_TONE[status] || 'muted'}`}>{status}</span>;
}

function ReversalRequest({ request, onRequestUpdated }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { reversalRequest, notificationWarning } = await requestFinancialReversal(request.id, reason.trim());
      onRequestUpdated({ ...request, reversalRequest });
      setWarning(notificationWarning || '');
      setOpen(false);
    } catch (err) {
      setError(err?.response?.data?.message || 'Could not submit the reversal request.');
    } finally {
      setBusy(false);
    }
  };

  if (request.reversalRequest) {
    return (
      <p className="ehr-reversal-status" role="status">
        {request.reversalRequest.status === 'Pending' ? 'Reversal request awaiting review.' : 'Reversal completed.'}
        {warning ? ` ${warning}` : ''}
      </p>
    );
  }
  if (request.status !== 'Paid' && request.status !== 'Deferred to Next Installment') return null;

  return (
    <div className="ehr-reversal-request">
      <button type="button" className="btn-secondary btn-sm" onClick={() => { setError(''); setOpen(true); }}>
        Request reversal
      </button>
      <Modal
        isOpen={open}
        onClose={() => !busy && setOpen(false)}
        title="Request payment reversal"
        footer={(
          <>
            <button type="button" className="btn-secondary" disabled={busy} onClick={() => setOpen(false)}>Cancel</button>
            <button type="submit" className="btn-primary" form="ehr-reversal-form" disabled={busy || !reason.trim()}>
              {busy ? 'Submitting…' : 'Submit request'}
            </button>
          </>
        )}
      >
        <form id="ehr-reversal-form" className="filter-field" onSubmit={submit}>
          <label htmlFor="ehr-reversal-reason">Reason</label>
          <textarea id="ehr-reversal-reason" className="form-control" rows={3} required maxLength={500}
            value={reason} disabled={busy} onChange={(event) => setReason(event.target.value)} />
          {error ? <p role="alert" className="ehr-error">{error}</p> : null}
        </form>
      </Modal>
    </div>
  );
}

function RequestDetails({ request, onRequestUpdated }) {
  const choiceLabel =
    request.settlementOption === 'pay_now'
      ? 'Option: Pay Now'
      : request.settlementOption === 'next_installment'
      ? 'Option: Next Installment'
      : null;

  return (
    <article className="ehr-details" aria-labelledby="ehr-details-heading">
      <header className="ehr-details__header">
        <div>
          <p className="ehr-eyebrow">Approved extra-hours request</p>
          <h2 id="ehr-details-heading">{request.term?.label || 'Extra credit hours'}</h2>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
          {choiceLabel && request.status === 'Awaiting Payment Choice' && (
            <span className="ehr-badge ehr-badge--info" data-testid="ehr-selected-option-badge">
              {choiceLabel}
            </span>
          )}
          <StatusBadge status={request.status} />
        </div>
      </header>

      <dl className="ehr-meta">
        <div>
          <dt>Requested by</dt>
          <dd>{request.advisor?.fullName || '—'}</dd>
        </div>
        <div>
          <dt>Approved by</dt>
          <dd>{request.decidedBy?.fullName || 'Coordinator'}</dd>
        </div>
        <div>
          <dt>Approved on</dt>
          <dd>{formatDate(request.decidedAt)}</dd>
        </div>
        <div>
          <dt>Submitted on</dt>
          <dd>{formatDate(request.submittedAt)}</dd>
        </div>
      </dl>

      {request.coordinatorNote && (
        <p className="ehr-note">
          <strong>Coordinator note:</strong> {request.coordinatorNote}
        </p>
      )}

      <div className="ehr-table-wrap">
        <table className="ehr-table">
          <thead>
            <tr>
              <th scope="col">Course</th>
              <th scope="col">Type</th>
              <th scope="col" className="ehr-num">Credit hours</th>
              <th scope="col" className="ehr-num">Price per hour</th>
              <th scope="col" className="ehr-num">Subtotal</th>
            </tr>
          </thead>
          <tbody>
            {request.courses.map((course) => (
              <tr key={course.code}>
                <td>
                  <span className="ehr-code">{course.code}</span>
                  <span className="ehr-name">{course.name}</span>
                </td>
                <td>
                  <span className={`ehr-chip${course.isRepeated ? ' ehr-chip--repeated' : ''}`}>
                    {course.isRepeated ? 'Repeated' : 'New'}
                  </span>
                </td>
                <td className="ehr-num">{course.creditHours}</td>
                <td className="ehr-num">{money(course.pricePerHour, request.currency)}</td>
                <td className="ehr-num">{money(course.subtotal, request.currency)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row" colSpan={2}>Total</th>
              <td className="ehr-num">{request.totalHours}</td>
              <td />
              <td className="ehr-num ehr-total" data-testid="ehr-total">{money(request.totalCost, request.currency)}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      <p className="ehr-hint">
        Repeated-course hours cost {money(1000)} each; new-course hours cost {money(800)} each.
        {request.status === 'Awaiting Payment Choice' &&
          ' Approval alone does not activate the extra hours or add the courses to your schedule until the amount is settled.'}
      </p>

      {(request.status === 'Paid' || request.status === 'Deferred to Next Installment') && (
        <div
          className="ehr-note"
          data-testid="ehr-activation-banner"
          style={{
            background: '#ecfdf5',
            borderColor: '#10b981',
            color: '#065f46',
          }}
        >
          <strong>Extra Hours &amp; Courses Immediately Activated:</strong> +{request.totalHours} credit hour(s) and{' '}
          {request.courses.map((c) => `${c.code} — ${c.name} (${c.creditHours} h)`).join(' · ')} are active on your
          schedule.
          {request.status === 'Deferred to Next Installment' &&
            ' Linked as an outstanding deferred charge on your next university installment — no charge was made to your wallet or payment gateway.'}
        </div>
      )}

      <ExtraHoursPaymentChoicePanel request={request} onRequestUpdated={onRequestUpdated} />
      <ExtraHoursPayNowCheckout request={request} onRequestUpdated={onRequestUpdated} />
      <ExtraHoursDeferredInstallmentConfirm request={request} onRequestUpdated={onRequestUpdated} />
      <ExtraHoursGatewayRetryPanel request={request} onRequestUpdated={onRequestUpdated} />
      <ExtraHoursReceiptConfirmationPanel request={request} />
      <ReversalRequest key={request.id} request={request} onRequestUpdated={onRequestUpdated} />
    </article>
  );
}

export default function ApprovedExtraHoursRequests() {
  const [requests, setRequests] = useState([]);
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState(null);
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState('');
  const [historyRefresh, setHistoryRefresh] = useState(0);

  useEffect(() => {
    let active = true;
    getApprovedExtraHoursRequests()
      .then((data) => {
        if (!active) return;
        setRequests(data);
        if (data.length > 0) {
          setSelectedId(data[0].id);
          setSelected(data[0]);
        }
      })
      .catch(() => active && setError('We could not load your extra-hours requests. Please try again.'))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, []);

  const select = async (id) => {
    if (id === selectedId) return;
    setSelectedId(id);
    setSelected(requests.find((item) => item.id === id) || null);
    setDetailLoading(true);
    try {
      // Re-read the request so the figures shown are the latest ones stored.
      setSelected(await getApprovedExtraHoursRequest(id));
    } catch {
      setError('We could not load this request. Please try again.');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleRequestUpdated = (updated) => {
    setSelected(updated);
    setRequests((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
    setHistoryRefresh((n) => n + 1);
  };

  const totalPages = Math.max(1, Math.ceil(requests.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedRequests = requests.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const handlePageChange = (nextPage) => {
    setPage(nextPage);
    const firstOnPage = requests[(nextPage - 1) * PAGE_SIZE];
    if (firstOnPage) {
      select(firstOnPage.id);
    }
  };

  return (
    <section className="ehr-page">
      <PageHero
        eyebrow="Advising"
        title="Approved extra hours"
      />

      {error && (
        <p className="ehr-alert" role="alert">
          {error}
        </p>
      )}

      {loading ? (
        <LoadingState as="p" className="ehr-empty" label="Loading your requests" />
      ) : requests.length === 0 ? (
        !error && (
          <div className="ehr-empty">
            <h2>No approved extra-hours requests</h2>
            <p>When the Coordinator approves an extra-hours request from your advisor, it will appear here.</p>
          </div>
        )
      ) : (
        <div className="ehr-layout">
          <div>
            <ul className="ehr-list" aria-label="Approved requests">
              {pagedRequests.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className={`ehr-list__item${item.id === selectedId ? ' is-active' : ''}`}
                    onClick={() => select(item.id)}
                    aria-pressed={item.id === selectedId}
                  >
                    <span className="ehr-list__title">{item.term?.label || 'Extra credit hours'}</span>
                    <span className="ehr-list__meta">
                      {item.totalHours} h · {item.courses.length} course{item.courses.length === 1 ? '' : 's'}
                    </span>
                    <span className="ehr-list__amount">{money(item.totalCost, item.currency)}</span>
                    <StatusBadge status={item.status} />
                  </button>
                </li>
              ))}
            </ul>
            <ExtraHoursPagination
              page={safePage}
              totalPages={totalPages}
              onPageChange={handlePageChange}
              variant="card"
            />
          </div>
          <div className={detailLoading ? 'ehr-loading' : undefined}>
            {detailLoading && <LoadingState as="p" compact label="Refreshing request details" />}
            {selected && <RequestDetails request={selected} onRequestUpdated={handleRequestUpdated} />}
          </div>
        </div>
      )}

      <ExtraHoursFinancialHistorySection refreshTrigger={historyRefresh} />
      <ExtraHoursStatusHistorySection refreshTrigger={historyRefresh} />
    </section>
  );
}
