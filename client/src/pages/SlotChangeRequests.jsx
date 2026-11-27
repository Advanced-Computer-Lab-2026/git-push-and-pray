import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import PageHero from '../components/common/PageHero';
import { useAuth } from '../context/AuthContext';
import { ROLES } from '../constants/roles';
import { getSlotChangeRequests } from '../services/slotChangeRequestService';
import './SlotChangeRequests.css';

const EMPTY_FILTERS = { status: '', advisorId: '', courseCode: '', from: '', to: '' };

const dateTimeFormatter = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

function formatDateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : dateTimeFormatter.format(date);
}

function slotLabel(slot) {
  if (!slot) return '—';
  const parts = [
    slot.groupNumber ? `Group ${slot.groupNumber}` : '',
    slot.day,
    slot.startTime && slot.endTime ? `${slot.startTime}-${slot.endTime}` : '',
    slot.room,
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : '—';
}

export default function SlotChangeRequests() {
  const { user } = useAuth();
  const isCoordinator = String(user?.role || '').toLowerCase() === ROLES.COORDINATOR;
  const [draftFilters, setDraftFilters] = useState(EMPTY_FILTERS);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [requests, setRequests] = useState([]);
  const [advisors, setAdvisors] = useState([]);
  const [courseCodes, setCourseCodes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filterError, setFilterError] = useState('');
  const [draftSearch, setDraftSearch] = useState('');
  const [submittedSearch, setSubmittedSearch] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    let active = true;

    async function loadRequests() {
      setLoading(true);
      setError('');
      try {
        const response = await getSlotChangeRequests(filters);
        const data = response?.data;
        if (!Array.isArray(data?.requests)) {
          throw new Error('The server returned an invalid slot-change request list.');
        }
        if (active) {
          setRequests(data.requests);
          setAdvisors(Array.isArray(data.advisors) ? data.advisors : []);
          setCourseCodes(Array.isArray(data.courseCodes) ? data.courseCodes : []);
        }
      } catch (loadError) {
        if (active) {
          setError(loadError?.response?.data?.message || loadError?.message || 'Unable to load slot-change requests.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    loadRequests();
    return () => { active = false; };
  }, [filters]);

  const updateFilter = (field, value) => {
    const next = { ...draftFilters, [field]: value };
    setDraftFilters(next);

    if (next.from && next.to && next.from > next.to) {
      setFilterError('The From date must be on or before the To date.');
      return;
    }

    setFilterError('');
    setFilters({ ...next, q: submittedSearch });
  };

  const submitSearch = () => {
    const nextSearch = draftSearch.trim();
    setDraftSearch(nextSearch);
    setSubmittedSearch(nextSearch);
    setFilterError('');
    setFilters({ ...draftFilters, q: nextSearch });
  };

  const clearSearch = () => {
    setDraftSearch('');
    setSubmittedSearch('');
    setFilterError('');
    setFilters({ ...draftFilters, q: '' });
  };

  const resetFilters = () => {
    setDraftFilters(EMPTY_FILTERS);
    setDraftSearch('');
    setSubmittedSearch('');
    setFilters(EMPTY_FILTERS);
    setFilterError('');
  };

  return (
    <section className="page slot-change-page">
      <PageHero
        iconPath="/slot-change-requests"
        title="Slot-Change Requests"
        subtitle="Advising-student requests to change one assigned slot."
      />

      <form
        className="filters-bar"
        onSubmit={(event) => {
          event.preventDefault();
          submitSearch();
        }}
      >
        <label className="slot-change-filter">
          <span>Search requests</span>
          <input
            type="search"
            placeholder="Search by student ID, student name or course code"
            value={draftSearch}
            onChange={(event) => setDraftSearch(event.target.value)}
          />
        </label>
        <button type="submit" className="btn-secondary btn-sm">Search</button>
        <button type="button" className="btn-secondary btn-sm" onClick={clearSearch}>Clear</button>

        <label className="slot-change-filter">
          <span>Status</span>
          <select value={draftFilters.status} onChange={(event) => updateFilter('status', event.target.value)}>
            <option value="">All</option>
            <option value="Pending">Pending</option>
            <option value="Approved">Approved</option>
            <option value="Rejected">Rejected</option>
            <option value="Withdrawn">Withdrawn</option>
          </select>
        </label>

        {isCoordinator && (
          <label className="slot-change-filter">
            <span>Advisor</span>
            <select value={draftFilters.advisorId} onChange={(event) => updateFilter('advisorId', event.target.value)}>
              <option value="">All</option>
              {advisors.map((advisor) => (
                <option key={advisor.id} value={advisor.id}>{advisor.fullName}</option>
              ))}
            </select>
          </label>
        )}

        <label className="slot-change-filter">
          <span>Course code</span>
          <select value={draftFilters.courseCode} onChange={(event) => updateFilter('courseCode', event.target.value)}>
            <option value="">All</option>
            {courseCodes.map((courseCode) => (
              <option key={courseCode} value={courseCode}>{courseCode}</option>
            ))}
          </select>
        </label>

        <label className="slot-change-filter">
          <span>From</span>
          <input type="date" value={draftFilters.from} onChange={(event) => updateFilter('from', event.target.value)} />
        </label>

        <label className="slot-change-filter">
          <span>To</span>
          <input type="date" value={draftFilters.to} onChange={(event) => updateFilter('to', event.target.value)} />
        </label>

        <button type="button" className="btn-secondary btn-sm" onClick={resetFilters}>Reset</button>
        {filterError && <p className="slot-change-filter-error" role="alert">{filterError}</p>}
      </form>

      {error && <p className="slot-change-empty" role="alert">{error}</p>}
      {loading && <p className="slot-change-empty" role="status">Loading slot-change requests…</p>}

      {!loading && !error && (
        <div className="slot-change-results-card">
          {requests.length === 0 ? (
            <p className="slot-change-empty">No slot-change requests match your search.</p>
          ) : (
            <table className="slot-change-table">
              <thead>
                <tr>
                  <th scope="col">Student</th>
                  <th scope="col">Student ID</th>
                  <th scope="col">Course</th>
                  <th scope="col">Component</th>
                  <th scope="col">Current slot</th>
                  <th scope="col">Requested slot</th>
                  <th scope="col">Status</th>
                  <th scope="col">Submitted</th>
                  <th scope="col">Advisor</th>
                </tr>
              </thead>
              <tbody>
                {requests.map((request) => (
                  <tr
                    key={request.id}
                    className="slot-change-row"
                    role="button"
                    tabIndex={0}
                    onClick={() => navigate(`/advising/slot-change-requests/${request.id}`)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        navigate(`/advising/slot-change-requests/${request.id}`);
                      }
                    }}
                  >
                    <td>{request.fullName || '—'}</td>
                    <td>{request.studentId || '—'}</td>
                    <td>{request.course?.courseCode ? `${request.course.courseCode}${request.course.courseName ? ` — ${request.course.courseName}` : ''}` : '—'}</td>
                    <td>{request.componentType || '—'}</td>
                    <td>{slotLabel(request.currentSlot)}</td>
                    <td>{slotLabel(request.requestedSlot)}</td>
                    <td><span className={`slot-change-status slot-change-status-${String(request.status || '').toLowerCase()}`}>{request.status || '—'}</span></td>
                    <td><time dateTime={request.createdAt || undefined}>{formatDateTime(request.createdAt)}</time></td>
                    <td>{request.advisorName || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </section>
  );
}
