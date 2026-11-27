import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Badge from '../components/common/Badge';
import PageHero from '../components/common/PageHero';
import LoadingState from '../components/common/LoadingState';
import { useAuth } from '../context/AuthContext';
import { ROLES } from '../constants/roles';
import { listStaffSlotChangeRequests } from '../services/slotChangeService';
import './SlotChangeRequests.css';

// Requirement 43: Advisors see slot-change requests from their assigned advising
// students; the Coordinator sees every advising-student request. Searching and
// filtering (Reqs 44-45) and the decision flow (Req 48) build on this listing.

const STATUS_BADGE = {
  Pending: 'upcoming',
  Approved: 'active',
  Rejected: 'elective',
  Withdrawn: 'core',
};

const dateTimeFormatter = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
const formatDateTime = (value) => {
  if (!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '—' : dateTimeFormatter.format(d);
};

const apiErrorMessage = (error, fallback) =>
  error?.response?.data?.message || error?.message || fallback;

const slotText = (slot) =>
  slot ? `${slot.day} ${slot.startTime}–${slot.endTime}${slot.room ? ` · ${slot.room}` : ''}` : '—';

export default function StaffSlotChangeRequests() {
  const navigate = useNavigate();
  const openRequest = (requestId) => navigate(`/slot-change-requests/${requestId}`);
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
        <div className="sc-table-wrap">
          <table className="sc-table">
            <thead>
              <tr>
                <th>Student</th>
                {isCoordinator && <th>Advisor</th>}
                <th>Course</th>
                <th>Component</th>
                <th>Current slot</th>
                <th>Preference note</th>
                <th>Submitted</th>
                <th>Status</th>
                <th>Response</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((request) => (
                <tr
                  key={request.id}
                  role="link"
                  tabIndex={0}
                  className="sc-table-row"
                  onClick={() => openRequest(request.id)}
                  onKeyDown={(e) => { if (e.key === 'Enter') openRequest(request.id); }}
                >
                  <td>
                    <strong>{request.student?.fullName || '—'}</strong>
                    <span className="sc-cell-sub">
                      {request.student?.studentId}
                      {request.student?.major ? ` · ${request.student.major}` : ''}
                    </span>
                  </td>
                  {isCoordinator && <td>{request.student?.advisorName || '—'}</td>}
                  <td>
                    <strong>{request.courseCode}</strong>
                    <span className="sc-cell-sub">{request.courseName}</span>
                  </td>
                  <td className="sc-capitalize">{request.componentType}</td>
                  <td>{slotText(request.currentSlot)}</td>
                  <td className="sc-note-cell">{request.preferenceNote || '—'}</td>
                  <td>{formatDateTime(request.submittedAt)}</td>
                  <td>
                    <Badge variant={STATUS_BADGE[request.status] || 'core'}>{request.status}</Badge>
                  </td>
                  <td className="sc-note-cell">
                    {request.response ? (
                      <>
                        {request.response.approvedSlot && (
                          <span>
                            New slot: <strong>{slotText(request.response.approvedSlot)}</strong>
                          </span>
                        )}
                        {request.response.note && <span>{request.response.note}</span>}
                        <span className="sc-cell-sub">
                          {request.response.respondedBy?.fullName || 'Staff'} ·{' '}
                          {formatDateTime(request.response.respondedAt)}
                        </span>
                      </>
                    ) : (
                      '—'
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
