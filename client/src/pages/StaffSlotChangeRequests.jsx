import { useCallback, useEffect, useMemo, useState } from 'react';
import Badge from '../components/common/Badge';
import Modal from '../components/common/Modal';
import PageHero from '../components/common/PageHero';
import LoadingState from '../components/common/LoadingState';
import { useAuth } from '../context/AuthContext';
import { ROLES } from '../constants/roles';
import { SLOT_CHANGE_NOTE_MAX_LENGTH } from '../constants/slotChange';
import {
  decideSlotChangeRequest,
  getSlotChangeAlternatives,
  listStaffSlotChangeRequests,
} from '../services/slotChangeService';
import {
  STATUS_BADGE,
  TYPE_LABEL,
  SlotChangeCell,
  SlotChangeNote,
  SlotChangeResponse,
  SlotChangeTable,
  formatDateTime,
  slotText,
} from './SlotChangeTable';
import './SlotChangeRequests.css';

// Requirements 43-48:
// - Req 43: Advisors see slot-change requests from their assigned advising students; Coordinator sees all.
// - Req 44: Search requests using a student ID, student name or course code.
// - Req 45: Filter requests by request status, Advisor, course and submission date.
// - Req 46: View and select a slot-change request from search/filter results to open its details.
// - Req 47: Compare the student's current slot with available alternatives, remaining seats and timetable clashes.
// - Req 48: Approve (selecting exact replacement slot, revalidating capacity & clashes, atomically updating schedule & capacities) or reject with an optional response note.

const apiErrorMessage = (error, fallback) =>
  error?.response?.data?.message || error?.message || fallback;

const COMMON_COLUMNS = ['Course', 'Current slot', 'Status', 'Submitted', 'Preference note', 'Response', 'Action'];
const ADVISOR_COLUMNS = ['Student', ...COMMON_COLUMNS];
const COORDINATOR_COLUMNS = ['Student', 'Advisor', ...COMMON_COLUMNS];

function matchesDateBound(timestamp, fromDate, toDate) {
  if (!fromDate && !toDate) return true;
  if (!timestamp) return false;
  const time = new Date(timestamp).getTime();
  if (Number.isNaN(time)) return false;
  if (fromDate) {
    const start = new Date(`${fromDate}T00:00:00.000Z`).getTime();
    if (!Number.isNaN(start) && time < start) return false;
  }
  if (toDate) {
    const end = new Date(`${toDate}T23:59:59.999Z`).getTime();
    if (!Number.isNaN(end) && time > end) return false;
  }
  return true;
}

export default function StaffSlotChangeRequests() {
  const { user } = useAuth();
  const isCoordinator = String(user?.role || '').toLowerCase() === ROLES.COORDINATOR;

  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Req 44 & Req 45 search and filter states
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [advisorFilter, setAdvisorFilter] = useState('all');
  const [courseFilter, setCourseFilter] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  // Reqs 46-48 selected request details + alternatives + decision state
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [alternativesData, setAlternativesData] = useState(null);
  const [loadingAlternatives, setLoadingAlternatives] = useState(false);
  const [modalError, setModalError] = useState('');
  const [selectedSlotId, setSelectedSlotId] = useState('');
  const [responseNote, setResponseNote] = useState('');
  const [deciding, setDeciding] = useState(false);

  const loadRequests = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await listStaffSlotChangeRequests();
      if (res?.success) {
        setRequests(res.data || []);
      } else {
        setError(res?.message || 'Failed to load slot-change requests.');
      }
    } catch (err) {
      setError(apiErrorMessage(err, 'Failed to load slot-change requests.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

  const advisorOptions = useMemo(() => {
    const map = new Map();
    for (const req of requests) {
      const id = req.student?.advisor || req.student?.advisorName;
      const name = req.student?.advisorName;
      if (id && name) map.set(String(id), name);
    }
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [requests]);

  const courseOptions = useMemo(() => {
    const set = new Set();
    for (const req of requests) {
      if (req.courseCode) set.add(req.courseCode);
    }
    return [...set].sort();
  }, [requests]);

  const visible = useMemo(() => {
    const query = search.trim().toLowerCase();
    return requests.filter((req) => {
      if (status !== 'all' && req.status !== status) return false;
      if (isCoordinator && advisorFilter !== 'all') {
        const advKey = String(req.student?.advisor || req.student?.advisorName || '');
        if (advKey !== advisorFilter) return false;
      }
      if (courseFilter !== 'all' && req.courseCode !== courseFilter) return false;
      if (!matchesDateBound(req.submittedAt, fromDate, toDate)) return false;
      if (query) {
        const haystacks = [
          req.student?.studentId,
          req.student?.fullName,
          req.student?.email,
          req.courseCode,
          req.courseName,
        ];
        if (!haystacks.some((val) => String(val || '').toLowerCase().includes(query))) {
          return false;
        }
      }
      return true;
    });
  }, [requests, status, isCoordinator, advisorFilter, courseFilter, fromDate, toDate, search]);

  const resetFilters = () => {
    setSearch('');
    setStatus('all');
    setAdvisorFilter('all');
    setCourseFilter('all');
    setFromDate('');
    setToDate('');
  };

  const openDetails = async (req) => {
    setSelectedRequest(req);
    setAlternativesData(null);
    setSelectedSlotId('');
    setResponseNote(req.response?.note || '');
    setModalError('');
    setLoadingAlternatives(true);
    try {
      const res = await getSlotChangeAlternatives(req.id);
      if (res?.success && res.data) {
        setAlternativesData(res.data);
        if (res.data.request) setSelectedRequest(res.data.request);
        const firstEligible = (res.data.alternatives || []).find((alt) => alt.eligible);
        if (firstEligible) setSelectedSlotId(firstEligible.slotId);
      }
    } catch (err) {
      setModalError(apiErrorMessage(err, 'Could not load slot alternatives for comparison.'));
    } finally {
      setLoadingAlternatives(false);
    }
  };

  const closeDetails = () => {
    setSelectedRequest(null);
    setAlternativesData(null);
    setSelectedSlotId('');
    setResponseNote('');
    setModalError('');
  };

  const handleDecision = async (decisionType) => {
    if (!selectedRequest) return;
    if (decisionType === 'approve' && !selectedSlotId) {
      setModalError('Select an eligible replacement slot with remaining capacity and no clashes before approving.');
      return;
    }
    setDeciding(true);
    setModalError('');
    setNotice('');
    try {
      const res = await decideSlotChangeRequest(selectedRequest.id, {
        decision: decisionType,
        replacementSlotId: decisionType === 'approve' ? selectedSlotId : undefined,
        responseNote: responseNote.trim() || undefined,
      });
      if (res?.success) {
        setNotice(
          decisionType === 'approve'
            ? `Approved slot-change request for ${selectedRequest.student?.fullName || selectedRequest.courseCode}. Schedule and slot capacities updated.`
            : `Rejected slot-change request for ${selectedRequest.student?.fullName || selectedRequest.courseCode}.`,
        );
        closeDetails();
        await loadRequests();
      } else {
        setModalError(res?.message || 'Failed to save decision.');
      }
    } catch (err) {
      setModalError(apiErrorMessage(err, 'Failed to save decision.'));
    } finally {
      setDeciding(false);
    }
  };

  return (
    <main className="page sc-page">
      <PageHero
        title="Advising Student Slot-Change Requests"
        subtitle={
          isCoordinator
            ? 'Search, filter, compare slot alternatives, and approve or reject advising-student slot-change requests.'
            : 'Slot-change requests from your assigned advising students.'
        }
      />

      {/* Reqs 44 & 45: Search and Combinable Filters */}
      <section className="sc-list" aria-label="Search and filter slot-change requests" style={{ padding: '1rem 1.25rem' }}>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
            gap: '0.85rem',
            alignItems: 'end',
          }}
        >
          <label className="filter-field" htmlFor="scs-search">
            <span>Search (Student ID, name, or course code)</span>
            <input
              id="scs-search"
              type="search"
              className="filter-control"
              placeholder="e.g. 49-10014, Jana, or CSEN 401"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>

          <label className="filter-field" htmlFor="scs-status">
            <span>Status</span>
            <select
              id="scs-status"
              className="filter-control"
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

          {isCoordinator && (
            <label className="filter-field" htmlFor="scs-advisor">
              <span>Advisor</span>
              <select
                id="scs-advisor"
                className="filter-control"
                value={advisorFilter}
                onChange={(event) => setAdvisorFilter(event.target.value)}
              >
                <option value="all">All advisors</option>
                {advisorOptions.map(([id, name]) => (
                  <option key={id} value={id}>{name}</option>
                ))}
              </select>
            </label>
          )}

          <label className="filter-field" htmlFor="scs-course">
            <span>Course</span>
            <select
              id="scs-course"
              className="filter-control"
              value={courseFilter}
              onChange={(event) => setCourseFilter(event.target.value)}
            >
              <option value="all">All courses</option>
              {courseOptions.map((code) => (
                <option key={code} value={code}>{code}</option>
              ))}
            </select>
          </label>

          <label className="filter-field" htmlFor="scs-from-date">
            <span>Submitted from</span>
            <input
              id="scs-from-date"
              type="date"
              className="filter-control"
              value={fromDate}
              onChange={(event) => setFromDate(event.target.value)}
            />
          </label>

          <label className="filter-field" htmlFor="scs-to-date">
            <span>Submitted to</span>
            <input
              id="scs-to-date"
              type="date"
              className="filter-control"
              value={toDate}
              onChange={(event) => setToDate(event.target.value)}
            />
          </label>

          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button type="button" className="btn-secondary" onClick={resetFilters}>
              Reset filters
            </button>
          </div>
        </div>
      </section>

      {notice && (
        <div className="sc-notice sc-notice-ok" role="status">
          {notice}
        </div>
      )}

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
            : 'No requests match the selected search or filters.'}
        </div>
      ) : (
        <section className="sc-list" aria-labelledby="sc-staff-requests-title">
          <div className="sc-list-head">
            <h2 id="sc-staff-requests-title">Requests</h2>
            <span className="sc-cell-sub">{visible.length} {visible.length === 1 ? 'request' : 'requests'}</span>
          </div>
          <SlotChangeTable labelledBy="sc-staff-requests-title" columns={isCoordinator ? COORDINATOR_COLUMNS : ADVISOR_COLUMNS}>
            {visible.map((request) => (
              <tr
                key={request.id}
                role="row"
                onClick={() => openDetails(request)}
                style={{ cursor: 'pointer' }}
                title="Click to inspect slot alternatives and approve or reject"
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
                <SlotChangeCell label="Action" className="sc-action-cell">
                  <button
                    type="button"
                    className={request.status === 'Pending' ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'}
                    onClick={(event) => {
                      event.stopPropagation();
                      openDetails(request);
                    }}
                  >
                    {request.status === 'Pending' ? 'Compare & Decide' : 'View details'}
                  </button>
                </SlotChangeCell>
              </tr>
            ))}
          </SlotChangeTable>
        </section>
      )}

      {/* Reqs 46, 47, 48: Request Details, Slot Comparison & Approval/Rejection Modal */}
      <Modal
        isOpen={Boolean(selectedRequest)}
        onClose={closeDetails}
        title={
          selectedRequest
            ? `${selectedRequest.courseCode} ${TYPE_LABEL[selectedRequest.componentType] || selectedRequest.componentType} Slot-Change Request`
            : 'Slot-Change Request Details'
        }
      >
        {selectedRequest && (
          <div style={{ display: 'grid', gap: '1.1rem' }}>
            {modalError && (
              <div className="sc-notice sc-notice-error" role="alert">
                {modalError}
              </div>
            )}

            <dl
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
                gap: '0.65rem',
                margin: 0,
              }}
            >
              <div className="student-details-item">
                <dt>Student</dt>
                <dd>{selectedRequest.student?.fullName || '—'} ({selectedRequest.student?.studentId || '—'})</dd>
              </div>
              <div className="student-details-item">
                <dt>Assigned Advisor</dt>
                <dd>{selectedRequest.student?.advisorName || 'Unassigned'}</dd>
              </div>
              <div className="student-details-item">
                <dt>Course &amp; Component</dt>
                <dd>
                  {selectedRequest.courseCode} — {selectedRequest.courseName || 'Course'} ({TYPE_LABEL[selectedRequest.componentType] || selectedRequest.componentType})
                </dd>
              </div>
              <div className="student-details-item">
                <dt>Current Assigned Slot</dt>
                <dd>{slotText(selectedRequest.currentSlot)}</dd>
              </div>
              <div className="student-details-item">
                <dt>Status</dt>
                <dd><Badge variant={STATUS_BADGE[selectedRequest.status] || 'core'}>{selectedRequest.status}</Badge></dd>
              </div>
              <div className="student-details-item">
                <dt>Submitted</dt>
                <dd>{formatDateTime(selectedRequest.submittedAt)}</dd>
              </div>
            </dl>

            <div className="student-details-item">
              <dt>Student Preference Note</dt>
              <dd>{selectedRequest.preferenceNote || 'No preference note provided.'}</dd>
            </div>

            {selectedRequest.response && (
              <div className="student-details-item">
                <dt>Recorded Decision Response</dt>
                <dd><SlotChangeResponse response={selectedRequest.response} /></dd>
              </div>
            )}

            {/* Req 47: Compare current slot with available alternatives, remaining seats and timetable clashes */}
            <section aria-label="Slot alternatives comparison" style={{ display: 'grid', gap: '0.6rem' }}>
              <h3 style={{ margin: 0, fontSize: '1rem' }}>
                Available {TYPE_LABEL[selectedRequest.componentType] || selectedRequest.componentType} Alternatives (Req 47)
              </h3>
              {loadingAlternatives ? (
                <LoadingState as="p" compact label="Comparing available slots and timetable clashes" />
              ) : !alternativesData?.alternatives?.length ? (
                <p style={{ margin: 0, color: 'var(--text-muted)' }}>
                  No published slots found for this course component in the term offering.
                </p>
              ) : (
                <div style={{ overflowX: 'auto', border: '1px solid var(--border-subtle)', borderRadius: '10px' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem', textAlign: 'left' }}>
                    <thead>
                      <tr style={{ background: 'var(--bg-tint)', borderBottom: '1px solid var(--border-subtle)' }}>
                        {selectedRequest.status === 'Pending' && <th style={{ padding: '0.55rem 0.65rem' }}>Select</th>}
                        <th style={{ padding: '0.55rem 0.65rem' }}>Group</th>
                        <th style={{ padding: '0.55rem 0.65rem' }}>Day &amp; Time</th>
                        <th style={{ padding: '0.55rem 0.65rem' }}>Room</th>
                        <th style={{ padding: '0.55rem 0.65rem' }}>Remaining Seats</th>
                        <th style={{ padding: '0.55rem 0.65rem' }}>Timetable Clash Check</th>
                      </tr>
                    </thead>
                    <tbody>
                      {alternativesData.alternatives.map((alt) => (
                        <tr
                          key={alt.slotId}
                          onClick={() => {
                            if (selectedRequest.status === 'Pending' && alt.eligible) {
                              setSelectedSlotId(alt.slotId);
                            }
                          }}
                          style={{
                            borderBottom: '1px solid var(--border-subtle)',
                            background:
                              selectedSlotId === alt.slotId
                                ? 'var(--info-bg)'
                                : alt.isCurrent
                                  ? 'var(--bg-tint)'
                                  : 'transparent',
                            cursor: selectedRequest.status === 'Pending' && alt.eligible ? 'pointer' : 'default',
                          }}
                        >
                          {selectedRequest.status === 'Pending' && (
                            <td style={{ padding: '0.55rem 0.65rem' }}>
                              <input
                                type="radio"
                                name="replacementSlot"
                                checked={selectedSlotId === alt.slotId}
                                disabled={!alt.eligible || deciding}
                                onChange={() => setSelectedSlotId(alt.slotId)}
                                aria-label={`Select group ${alt.groupNumber}`}
                              />
                            </td>
                          )}
                          <td style={{ padding: '0.55rem 0.65rem', fontWeight: 700 }}>
                            Group {alt.groupNumber}
                            {alt.isCurrent && (
                              <span style={{ marginLeft: '0.4rem', fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                                (Current)
                              </span>
                            )}
                          </td>
                          <td style={{ padding: '0.55rem 0.65rem' }}>
                            {alt.day} · {alt.startTime}–{alt.endTime}
                          </td>
                          <td style={{ padding: '0.55rem 0.65rem' }}>{alt.room || '—'}</td>
                          <td style={{ padding: '0.55rem 0.65rem' }}>
                            <Badge variant={alt.remainingSeats > 0 ? 'active' : 'elective'}>
                              {alt.remainingSeats} / {alt.capacity} seats left
                            </Badge>
                          </td>
                          <td style={{ padding: '0.55rem 0.65rem' }}>
                            {alt.isCurrent ? (
                              <span>Current assigned slot</span>
                            ) : alt.hasClash ? (
                              <Badge variant="upcoming">
                                Clashes with {alt.clashes.map((c) => `${c.courseCode} (${c.day} ${c.startTime}–${c.endTime})`).join(', ')}
                              </Badge>
                            ) : alt.remainingSeats <= 0 ? (
                              <Badge variant="upcoming">Full (0 seats)</Badge>
                            ) : (
                              <Badge variant="active">No clash · Eligible</Badge>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Req 48: Approve or Reject Decision Form */}
            {selectedRequest.status === 'Pending' && (
              <section aria-label="Approve or reject slot-change request" style={{ display: 'grid', gap: '0.75rem' }}>
                <label className="filter-field" htmlFor="scs-response-note">
                  <span>Optional response note (up to {SLOT_CHANGE_NOTE_MAX_LENGTH} characters)</span>
                  <textarea
                    id="scs-response-note"
                    rows={3}
                    maxLength={SLOT_CHANGE_NOTE_MAX_LENGTH}
                    className="filter-control"
                    placeholder="Provide an optional note explaining the approval or rejection…"
                    value={responseNote}
                    onChange={(event) => setResponseNote(event.target.value)}
                    disabled={deciding}
                  />
                </label>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={closeDetails}
                    disabled={deciding}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="btn-danger"
                    onClick={() => handleDecision('reject')}
                    disabled={deciding}
                  >
                    {deciding ? 'Saving…' : 'Reject Request'}
                  </button>
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => handleDecision('approve')}
                    disabled={deciding || !selectedSlotId}
                  >
                    {deciding ? 'Approving…' : 'Approve Replacement Slot'}
                  </button>
                </div>
              </section>
            )}
          </div>
        )}
      </Modal>
    </main>
  );
}
