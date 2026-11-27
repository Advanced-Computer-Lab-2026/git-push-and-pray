import { useEffect, useState } from 'react';
import Badge from '../components/common/Badge';
import PageHero from '../components/common/PageHero';
import LoadingState from '../components/common/LoadingState';
import { useAuth } from '../context/AuthContext';
import { ROLES } from '../constants/roles';
import { listStaffSlotChangeRequests } from '../services/slotChangeService';
import {
  STATUS_BADGE, TYPE_LABEL, SlotChangeCell, SlotChangeNote, SlotChangeResponse, SlotChangeTable, formatDateTime, slotText,
} from './SlotChangeTable';
import './SlotChangeRequests.css';

// Requirement 43: Advisors see slot-change requests from their assigned advising
// students; the Coordinator sees every advising-student request. Searching and
// filtering (Reqs 44-45) and the decision flow (Req 48) build on this listing.

const apiErrorMessage = (error, fallback) =>
  error?.response?.data?.message || error?.message || fallback;

const COMMON_COLUMNS = ['Course', 'Current slot', 'Status', 'Submitted', 'Preference note', 'Response'];
const ADVISOR_COLUMNS = ['Student', ...COMMON_COLUMNS];
const COORDINATOR_COLUMNS = ['Student', 'Advisor', ...COMMON_COLUMNS];

export default function StaffSlotChangeRequests() {
  const { user } = useAuth();
  const isCoordinator = String(user?.role || '').toLowerCase() === ROLES.COORDINATOR;

  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('all');

  useEffect(() => {
    let cancelled = false;
    listStaffSlotChangeRequests()
      .then((res) => {
        if (cancelled) return;
        if (res?.success) setRequests(res.data || []);
        else setError(res?.message || 'Failed to load slot-change requests.');
      })
      .catch((err) => {
        if (!cancelled) setError(apiErrorMessage(err, 'Failed to load slot-change requests.'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const visible = status === 'all' ? requests : requests.filter((request) => request.status === status);

  return (
    <main className="page sc-page">
      <PageHero
        title="Advising Student Slot-Change Requests"
        subtitle={
          isCoordinator
            ? 'Every slot-change request submitted by an advising student.'
            : 'Slot-change requests from your assigned advising students.'
        }
        actions={
          <label className="sc-status-filter" htmlFor="scs-status">
            Status
            <select
              id="scs-status"
              className="filter-select"
              value={status}
              onChange={(event) => setStatus(event.target.value)}
            >
              <option value="all">All ({requests.length})</option>
              <option value="Pending">Pending ({requests.filter((r) => r.status === 'Pending').length})</option>
              <option value="Approved">Approved ({requests.filter((r) => r.status === 'Approved').length})</option>
              <option value="Rejected">Rejected ({requests.filter((r) => r.status === 'Rejected').length})</option>
              <option value="Withdrawn">Withdrawn ({requests.filter((r) => r.status === 'Withdrawn').length})</option>
            </select>
          </label>
        }
      />

      {error && (
        <div className="sc-notice sc-notice-error" role="alert">
          {error}
        </div>
      )}

      {loading ? (
        <LoadingState className="sc-loading" label="Loading slot-change requests" />
      ) : visible.length === 0 ? (
        <div className="sc-loading">
          {requests.length === 0
            ? 'No advising-student slot-change requests yet.'
            : 'No requests match the selected status.'}
        </div>
      ) : (
        <section className="sc-list" aria-labelledby="sc-staff-requests-title">
          <div className="sc-list-head">
            <h2 id="sc-staff-requests-title">Requests</h2>
            <span className="sc-cell-sub">{visible.length} {visible.length === 1 ? 'request' : 'requests'}</span>
          </div>
          <SlotChangeTable labelledBy="sc-staff-requests-title" columns={isCoordinator ? COORDINATOR_COLUMNS : ADVISOR_COLUMNS}>
            {visible.map((request) => (
              <tr key={request.id} role="row">
                <SlotChangeCell label="Student">
                  <strong>{request.student?.fullName || '—'}</strong>
                  <span className="sc-cell-sub">
                    {[request.student?.studentId, request.student?.major].filter(Boolean).join(' · ')}
                  </span>
                </SlotChangeCell>
                {isCoordinator && <SlotChangeCell label="Advisor">{request.student?.advisorName || '—'}</SlotChangeCell>}
                <SlotChangeCell label="Course">
                  <strong>{request.courseCode}</strong>
                  <span className="sc-cell-sub">{request.courseName}</span>
                </SlotChangeCell>
                <SlotChangeCell label="Current slot">
                  <strong>{TYPE_LABEL[request.componentType] ?? request.componentType}</strong>
                  <span className="sc-cell-sub">{slotText(request.currentSlot)}</span>
                </SlotChangeCell>
                <SlotChangeCell label="Status">
                  <Badge variant={STATUS_BADGE[request.status] || 'core'}>{request.status}</Badge>
                </SlotChangeCell>
                <SlotChangeCell label="Submitted" className="sc-time-cell">
                  {formatDateTime(request.submittedAt)}
                </SlotChangeCell>
                <SlotChangeCell label="Preference note" className={request.preferenceNote ? 'sc-detail-cell' : 'sc-empty-cell'}>
                  <SlotChangeNote note={request.preferenceNote} />
                </SlotChangeCell>
                <SlotChangeCell label="Response" className={request.response ? 'sc-detail-cell' : 'sc-empty-cell'}>
                  <SlotChangeResponse response={request.response} />
                </SlotChangeCell>
              </tr>
            ))}
          </SlotChangeTable>
        </section>
      )}
    </main>
  );
}
