import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Badge from '../components/common/Badge';
import PageHero from '../components/common/PageHero';
import LoadingState from '../components/common/LoadingState';
import { useAuth } from '../context/AuthContext';
import { ROLES } from '../constants/roles';
import { getSlotChangeRequests } from '../services/slotChangeRequestService';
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
  const { user } = useAuth();
  const isCoordinator = String(user?.role || '').toLowerCase() === ROLES.COORDINATOR;
  const navigate = useNavigate();

  const [requests, setRequests] = useState([]);
  const [advisors, setAdvisors] = useState([]);
  const [courseCodes, setCourseCodes] = useState([]);
  const [draftSearch, setDraftSearch] = useState('');
  const [submittedSearch, setSubmittedSearch] = useState('');
  const [draftFilters, setDraftFilters] = useState({ status: '', advisorId: '', courseCode: '', from: '', to: '' });
  const [appliedFilters, setAppliedFilters] = useState({ status: '', advisorId: '', courseCode: '', from: '', to: '' });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    getSlotChangeRequests({ q: submittedSearch, ...appliedFilters })
      .then((res) => {
        if (cancelled) return;
        const data = res?.data;
        setRequests(Array.isArray(data?.requests) ? data.requests : []);
        setAdvisors(Array.isArray(data?.advisors) ? data.advisors : []);
        setCourseCodes(Array.isArray(data?.courseCodes) ? data.courseCodes : []);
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
  }, [submittedSearch, appliedFilters]);

  const visible = requests;

  return (
    <main className="page sc-page">
      <PageHero
        title="Advising Student Slot-Change Requests"
        subtitle={
          isCoordinator
            ? 'Every slot-change request submitted by an advising student.'
            : 'Slot-change requests from your assigned advising students.'
        }
        actions={null}
      />

      <form
        className="sc-card"
        onSubmit={(event) => {
          event.preventDefault();
          setSubmittedSearch(draftSearch.trim());
        }}
      >
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(260px, 1fr) auto', gap: '0.75rem', alignItems: 'end' }}>
          <label className="sc-status-filter" htmlFor="slot-change-search">
            Search requests
            <div className="sc-search-frame">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                <circle cx="10.5" cy="10.5" r="6.5" />
                <path d="m16 16 4 4" strokeLinecap="round" />
              </svg>
              <input
                id="slot-change-search"
                type="search"
                className="sc-search-input"
                placeholder="Search by student ID, student name or course code"
                value={draftSearch}
                onChange={(event) => setDraftSearch(event.target.value)}
              />
            </div>
          </label>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button type="submit" className="btn-primary btn-sm">Search</button>
            <button type="button" className="btn-secondary btn-sm" onClick={() => { setDraftSearch(''); setSubmittedSearch(''); }}>Clear</button>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: isCoordinator ? 'repeat(6, minmax(110px, 1fr)) auto auto' : 'repeat(5, minmax(110px, 1fr)) auto auto', gap: '0.75rem', alignItems: 'end', marginTop: '0.75rem' }}>
          <label className="sc-status-filter" htmlFor="slot-change-status">
            Status
            <select id="slot-change-status" className="filter-select" value={draftFilters.status} onChange={(event) => setDraftFilters((current) => ({ ...current, status: event.target.value }))}>
              <option value="">All</option>
              <option value="Pending">Pending</option>
              <option value="Approved">Approved</option>
              <option value="Rejected">Rejected</option>
              <option value="Withdrawn">Withdrawn</option>
            </select>
          </label>

          {isCoordinator && (
            <label className="sc-status-filter" htmlFor="slot-change-advisor">
              Advisor
              <select id="slot-change-advisor" className="filter-select" value={draftFilters.advisorId} onChange={(event) => setDraftFilters((current) => ({ ...current, advisorId: event.target.value }))}>
                <option value="">All</option>
                {advisors.map((advisor) => <option key={advisor.id} value={advisor.id}>{advisor.fullName}</option>)}
              </select>
            </label>
          )}

          <label className="sc-status-filter" htmlFor="slot-change-course">
            Course code
            <select id="slot-change-course" className="filter-select" value={draftFilters.courseCode} onChange={(event) => setDraftFilters((current) => ({ ...current, courseCode: event.target.value }))}>
              <option value="">All</option>
              {courseCodes.map((courseCode) => <option key={courseCode} value={courseCode}>{courseCode}</option>)}
            </select>
          </label>

          <label className="sc-status-filter" htmlFor="slot-change-from">
            From
            <input id="slot-change-from" type="date" className="filter-select" value={draftFilters.from} onChange={(event) => setDraftFilters((current) => ({ ...current, from: event.target.value }))} />
          </label>

          <label className="sc-status-filter" htmlFor="slot-change-to">
            To
            <input id="slot-change-to" type="date" className="filter-select" value={draftFilters.to} onChange={(event) => setDraftFilters((current) => ({ ...current, to: event.target.value }))} />
          </label>

          <button type="button" className="btn-primary btn-sm" onClick={() => setAppliedFilters(draftFilters)}>Apply</button>
          <button type="button" className="btn-secondary btn-sm" onClick={() => { const empty = { status: '', advisorId: '', courseCode: '', from: '', to: '' }; setDraftFilters(empty); setAppliedFilters(empty); setDraftSearch(''); setSubmittedSearch(''); }}>Reset</button>
        </div>
      </form>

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
                  className="sc-table-row"
                  role="link"
                  tabIndex={0}
                  onClick={() => navigate(`/advising/slot-change-requests/${request.id}`)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      navigate(`/advising/slot-change-requests/${request.id}`);
                    }
                  }}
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
