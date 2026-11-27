import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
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

const EMPTY_FILTERS = { status: '', advisorId: '', courseCode: '', from: '', to: '' };

export default function StaffSlotChangeRequests() {
  const { user } = useAuth();
  const isCoordinator = String(user?.role || '').toLowerCase() === ROLES.COORDINATOR;
  const navigate = useNavigate();

  const [requests, setRequests] = useState([]);
  const [advisors, setAdvisors] = useState([]);
  const [courseCodes, setCourseCodes] = useState([]);
  const [draftSearch, setDraftSearch] = useState('');
  const [submittedSearch, setSubmittedSearch] = useState('');
  const [draftFilters, setDraftFilters] = useState(EMPTY_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState(EMPTY_FILTERS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    listStaffSlotChangeRequests({ q: submittedSearch, ...appliedFilters })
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

  const openRequest = (requestId) => navigate(`/advising/slot-change-requests/${requestId}`);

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
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={() => { setDraftSearch(''); setSubmittedSearch(''); }}
            >
              Clear
            </button>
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
          <button
            type="button"
            className="btn-secondary btn-sm"
            onClick={() => { setDraftFilters(EMPTY_FILTERS); setAppliedFilters(EMPTY_FILTERS); setDraftSearch(''); setSubmittedSearch(''); }}
          >
            Reset
          </button>
        </div>
      </form>

      {error && (
        <div className="sc-notice sc-notice-error" role="alert">
          {error}
        </div>
      )}

      {loading ? (
        <LoadingState className="sc-loading" label="Loading slot-change requests" />
      ) : requests.length === 0 ? (
        <div className="sc-loading">
          {appliedFilters === EMPTY_FILTERS && !submittedSearch
            ? 'No advising-student slot-change requests yet.'
            : 'No slot-change requests match your search.'}
        </div>
      ) : (
        <section className="sc-list" aria-labelledby="sc-staff-requests-title">
          <div className="sc-list-head">
            <h2 id="sc-staff-requests-title">Requests</h2>
            <span className="sc-cell-sub">{requests.length} {requests.length === 1 ? 'request' : 'requests'}</span>
          </div>
          <SlotChangeTable labelledBy="sc-staff-requests-title" columns={isCoordinator ? COORDINATOR_COLUMNS : ADVISOR_COLUMNS}>
            {requests.map((request) => (
              <tr
                key={request.id}
                role="link"
                tabIndex={0}
                className="sc-table-row"
                onClick={() => openRequest(request.id)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    openRequest(request.id);
                  }
                }}
              >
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