import { useEffect, useMemo, useRef, useState } from 'react';
import Badge from '../components/common/Badge';
import PageHero from '../components/common/PageHero';
import LoadingState from '../components/common/LoadingState';
import SearchField from '../components/common/SearchField';
import { useAuth } from '../context/AuthContext';
import { ROLES } from '../constants/roles';
import useLinkedRequest from '../hooks/useLinkedRequest';
import { listStaffSlotChangeRequests } from '../services/slotChangeService';
import {
  STATUS_BADGE, TYPE_LABEL, SlotChangeCell, SlotChangeNote, SlotChangeResponse, SlotChangeTable, formatDateTime, slotText,
} from './SlotChangeTable';
import SlotChangeReviewDialog from './SlotChangeReviewDialog';
import './SlotChangeRequests.css';

const apiErrorMessage = (error, fallback) =>
  error?.response?.data?.message || error?.message || fallback;

const COMMON_COLUMNS = ['Course', 'Current slot', 'Status', 'Submitted', 'Preference note', 'Response', 'Actions'];
const ADVISOR_COLUMNS = ['Student', ...COMMON_COLUMNS];
const COORDINATOR_COLUMNS = ['Student', 'Advisor', ...COMMON_COLUMNS];
const EMPTY_FILTERS = { search: '', status: '', advisor: '', course: '', from: '', to: '' };
const DATE_KEY = new Intl.DateTimeFormat('sv-SE', { year: 'numeric', month: '2-digit', day: '2-digit' });

function matchesFilters(request, filters) {
  const search = filters.search.trim().toLowerCase();
  if (search && ![request.student?.studentId, request.student?.fullName, request.courseCode]
    .some((value) => value?.toLowerCase().includes(search))) return false;
  if (filters.status && request.status !== filters.status) return false;
  if (filters.advisor && request.student?.advisor !== filters.advisor) return false;
  if (filters.course && request.courseCode !== filters.course) return false;
  if (!filters.from && !filters.to) return true;

  if (!request.submittedAt) return false;
  const submitted = new Date(request.submittedAt);
  if (Number.isNaN(submitted.getTime())) return false;
  const date = DATE_KEY.format(submitted);
  return (!filters.from || date >= filters.from) && (!filters.to || date <= filters.to);
}

export default function StaffSlotChangeRequests() {
  const { user } = useAuth();
  const isCoordinator = String(user?.role || '').toLowerCase() === ROLES.COORDINATOR;

  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [activeRequest, setActiveRequest] = useState(null);
  const [notice, setNotice] = useState('');
  const searchRef = useRef(null);

  useLinkedRequest(requests, setActiveRequest);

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

  const advisors = useMemo(() => {
    const byId = new Map();
    for (const { student } of requests) {
      if (student?.advisor && student.advisorName) byId.set(student.advisor, student.advisorName);
    }
    return [...byId].sort((a, b) => a[1].localeCompare(b[1]));
  }, [requests]);
  const courses = useMemo(() => [...new Set(requests.map((request) => request.courseCode))].filter(Boolean).sort(), [requests]);
  const visible = requests.filter((request) => matchesFilters(request, filters));
  const updateFilter = (key, value) => setFilters((previous) => ({ ...previous, [key]: value }));
  const hasFilters = Object.values(filters).some(Boolean);

  return (
    <main className="page sc-page">
      <PageHero title="Advising Student Slot-Change Requests" />

      <section className="sc-filters" aria-label="Search and filter slot-change requests">
        <div className="sc-search-row">
          <SearchField id="scs-search" label="Search requests" value={filters.search} inputRef={searchRef}
            onChange={(value) => updateFilter('search', value)} placeholder="Student name, ID or course code" />
          {hasFilters && (
            <button type="button" className="btn-secondary" onClick={() => {
              setFilters(EMPTY_FILTERS);
              searchRef.current?.focus();
            }}>Clear filters</button>
          )}
        </div>
        <div className="sc-filter-grid">
          <div className="filter-field">
            <label htmlFor="scs-status">Status</label>
            <select id="scs-status" className="filter-select" value={filters.status}
              onChange={(event) => updateFilter('status', event.target.value)}>
              <option value="">All statuses</option>
              {Object.keys(STATUS_BADGE).map((status) => <option key={status}>{status}</option>)}
            </select>
          </div>
          <div className="filter-field">
            <label htmlFor="scs-advisor">Advisor</label>
            <select id="scs-advisor" className="filter-select" value={filters.advisor}
              onChange={(event) => updateFilter('advisor', event.target.value)}>
              <option value="">All advisors</option>
              {advisors.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
          </div>
          <div className="filter-field">
            <label htmlFor="scs-course">Course</label>
            <select id="scs-course" className="filter-select" value={filters.course}
              onChange={(event) => updateFilter('course', event.target.value)}>
              <option value="">All courses</option>
              {courses.map((code) => <option key={code}>{code}</option>)}
            </select>
          </div>
          <div className="filter-field">
            <label htmlFor="scs-from">Submitted from</label>
            <input id="scs-from" className="filter-control" type="date" value={filters.from}
              max={filters.to || undefined} onChange={(event) => updateFilter('from', event.target.value)} />
          </div>
          <div className="filter-field">
            <label htmlFor="scs-to">Submitted to</label>
            <input id="scs-to" className="filter-control" type="date" value={filters.to}
              min={filters.from || undefined} onChange={(event) => updateFilter('to', event.target.value)} />
          </div>
        </div>
      </section>

      {error && (
        <div className="sc-notice sc-notice-error" role="alert">
          {error}
        </div>
      )}
      {notice && <p className="sc-notice sc-notice-ok" role="status">{notice}</p>}

      {loading ? (
        <LoadingState className="sc-loading" label="Loading slot-change requests" />
      ) : visible.length === 0 ? (
        <div className="sc-loading">
          {requests.length === 0
            ? 'No advising-student slot-change requests yet.'
            : 'No requests match these filters.'}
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
                <SlotChangeCell label="Actions" className="sc-action-cell">
                  <button type="button" className="btn-secondary btn-sm"
                    aria-label={`${request.status === 'Pending' ? 'Review' : 'View'} request for ${request.student?.fullName || 'student'}, ${request.courseCode}`}
                    onClick={() => { setNotice(''); setActiveRequest(request); }}>
                    {request.status === 'Pending' ? 'Review' : 'Details'}
                  </button>
                </SlotChangeCell>
              </tr>
            ))}
          </SlotChangeTable>
        </section>
      )}
      {activeRequest && (
        <SlotChangeReviewDialog key={activeRequest.id} request={activeRequest} onClose={() => setActiveRequest(null)}
          onDecision={(response) => {
            setRequests((previous) => previous.map((request) => (
              request.id === response.id ? { ...request, ...response } : request
            )));
            setNotice(`Slot-change request ${response.status.toLowerCase()}.`);
            setActiveRequest(null);
          }} />
      )}
    </main>
  );
}
