import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import ConfirmDialog from '../components/common/ConfirmDialog';
import StatusChip from '../components/common/StatusChip';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/common/States';
import { useToast } from '../components/common/Toast';
import MiniCalendar from '../components/schedules/MiniCalendar';
import { slotsClash } from '../components/schedules/gridLayout';
import {
  assignSlot,
  changeSlot,
  getCourseSlots,
  getDraftSchedule,
  removeSlot,
} from '../services/slotAssignmentService';
import './SlotManagement.css';

// Reqs 75-78: view, assign, change and remove lecture/tutorial/lab slots in a student's draft schedule.
const SLOT_TYPES = ['lecture', 'tutorial', 'lab'];

const errorMessage = (error) =>
  error.response?.data?.message || error.message || 'Something went wrong. Please try again.';

const slotLabel = (slot) => `${slot.type} G${slot.groupNumber} (${slot.day} ${slot.startTime}–${slot.endTime})`;

function SeatBar({ slot }) {
  const percent = slot.capacity ? Math.round((slot.assigned / slot.capacity) * 100) : 100;
  const tone = slot.full ? 'is-full' : percent >= 85 ? 'is-low' : '';
  return (
    <div className="seat-cell">
      <div
        className={`seat-bar ${tone}`}
        role="meter"
        aria-label="Seats taken"
        aria-valuemin={0}
        aria-valuemax={slot.capacity}
        aria-valuenow={slot.assigned}
      >
        <span style={{ width: `${percent}%` }} />
      </div>
      <span className="seat-text">{slot.remaining} / {slot.capacity} left</span>
    </div>
  );
}

export default function SlotManagement() {
  const { studentId } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { notify } = useToast();
  const [draft, setDraft] = useState(null);
  const [offeringId, setOfferingId] = useState('');
  const [course, setCourse] = useState(null);
  const [loading, setLoading] = useState(true);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [slotsError, setSlotsError] = useState('');
  const [confirm, setConfirm] = useState(null); // { action: 'change' | 'remove', current, next }
  const [pane, setPane] = useState('slots'); // narrow screens: 'slots' | 'preview'
  const [reloadKey, setReloadKey] = useState(0);
  const preselected = useRef(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    getDraftSchedule(studentId)
      .then((response) => {
        if (!cancelled) setDraft(response.data);
      })
      .catch((requestError) => {
        if (!cancelled) setError(errorMessage(requestError));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [studentId, reloadKey]);

  const loadCourse = useCallback(
    async (id) => {
      setSlotsLoading(true);
      setSlotsError('');
      setCourse(null);
      try {
        const response = await getCourseSlots(studentId, id);
        setCourse(response.data);
      } catch (requestError) {
        setSlotsError(errorMessage(requestError));
      } finally {
        setSlotsLoading(false);
      }
    },
    [studentId],
  );

  const selectCourse = (id) => {
    setOfferingId(id);
    loadCourse(id);
  };

  // Open on the course named by ?course= (a "fix" link from validation), else the first course still missing slots.
  useEffect(() => {
    if (!draft || preselected.current || draft.courses.length === 0) return;
    preselected.current = true;
    const wanted = searchParams.get('course');
    const target =
      draft.courses.find((item) => item.offeringId === wanted || item.courseCode === wanted) ||
      draft.courses.find((item) => item.assignedSlots.length === 0) ||
      draft.courses[0];
    selectCourse(target.offeringId);
  });

  // Every write returns the refreshed draft + course slots, so the UI shows server state only.
  const runAction = async (request, successMessage) => {
    setBusy(true);
    setSlotsError('');
    try {
      const response = await request();
      const { course: freshCourse, ...freshDraft } = response.data;
      setDraft(freshDraft);
      setCourse(freshCourse);
      notify(successMessage);
    } catch (requestError) {
      setSlotsError(errorMessage(requestError));
      await loadCourse(offeringId); // another user may have changed the seats
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  };

  const confirmAction = () => {
    if (!confirm) return;
    if (confirm.action === 'change') {
      return runAction(() => changeSlot(studentId, offeringId, confirm.current.id, confirm.next.id), 'Slot changed.');
    }
    return runAction(() => removeSlot(studentId, offeringId, confirm.current.id), 'Slot removed. The seat was freed.');
  };

  const slots = course?.slots ?? [];
  const courses = draft?.courses ?? [];
  const editable = draft?.schedule?.editable !== false;

  // Everything the student already holds, flat, for the calendar preview and clash hints.
  const held = useMemo(
    () =>
      courses.flatMap((item) =>
        item.assignedSlots.map((slot) => ({
          ...slot,
          offeringId: item.offeringId,
          courseCode: item.courseCode,
          courseName: item.courseName,
          room: slot.location,
        })),
      ),
    [courses],
  );

  // A slot clashes when it overlaps something held in another course, or in another component of this course
  // (the same component is the one being replaced, so it does not count).
  const clashOf = (slot) =>
    held.find((other) => !(other.offeringId === offeringId && other.type === slot.type) && slotsClash(slot, other));

  return (
    <div className="slot-page">
      <button type="button" className="slot-back" onClick={() => navigate(-1)}>
        ← Back
      </button>

      <header className="page-header-container">
        <div className="page-title-group">
          <h1>Manage Slots</h1>
          <p className="page-subtitle">
            {draft ? `Draft schedule of ${draft.student.fullName}` : 'Assign, change or remove lecture, tutorial and lab slots.'}
          </p>
        </div>
        {draft && (
          <Link to={`/schedule-validation/${studentId}`} className="btn-primary">
            Validate &amp; status
          </Link>
        )}
      </header>

      {!editable && (
        <p role="status" className="slot-feedback">
          This schedule is {draft.schedule.status.replace(/_/g, ' ')}, so its slots are read-only. Reopen it to make changes.
        </p>
      )}

      {loading && <LoadingSkeleton lines={5} label="Loading draft schedule" />}
      {error && <ErrorState title="Draft schedule unavailable" message={error} onRetry={() => setReloadKey((key) => key + 1)} />}

      {!loading && !error && courses.length === 0 && (
        <EmptyState title="No courses in this draft" description="This draft schedule has no courses yet." />
      )}

      {!loading && !error && courses.length > 0 && (
        <>
          <div className="slot-panes tab-bar" role="group" aria-label="Page section">
            <button type="button" className={`tab-btn${pane === 'slots' ? ' active' : ''}`} aria-pressed={pane === 'slots'} onClick={() => setPane('slots')}>
              Pick slots
            </button>
            <button type="button" className={`tab-btn${pane === 'preview' ? ' active' : ''}`} aria-pressed={pane === 'preview'} onClick={() => setPane('preview')}>
              Calendar preview{held.length ? ` (${held.length})` : ''}
            </button>
          </div>

          <div className={`slot-layout pane-${pane}`}>
            <section className="slot-col slot-col-courses" aria-labelledby="slot-courses-title">
              <h2 id="slot-courses-title">Draft courses</h2>
              <ul className="slot-course-list">
                {courses.map((item) => (
                  <li key={item.offeringId}>
                    <button
                      type="button"
                      className="slot-course-btn"
                      aria-current={item.offeringId === offeringId}
                      onClick={() => selectCourse(item.offeringId)}
                    >
                      <strong>{item.courseCode}</strong>
                      <span className="slot-course-name">{item.courseName}</span>
                      <small>
                        {item.assignedSlots.length === 0 ? 'No slots assigned' : `${item.assignedSlots.length} slot(s) assigned`}
                        {!item.published && ' · not published'}
                      </small>
                    </button>
                  </li>
                ))}
              </ul>
            </section>

            <section className="slot-col slot-col-slots" aria-labelledby="slot-slots-title" aria-busy={slotsLoading || busy}>
              <h2 id="slot-slots-title">{course ? `${course.courseCode} slots` : 'Slots'}</h2>

              {!offeringId && <p className="slot-muted">Select a course to see its available slots.</p>}
              {slotsLoading && <LoadingSkeleton lines={4} label="Loading slots" />}
              {slotsError && <p role="alert" className="slot-feedback is-error">{slotsError}</p>}

              {course && slots.length === 0 && <EmptyState title="No published slots" description="This course has no published slots yet." />}

              {course &&
                SLOT_TYPES.map((type) => {
                  const ofType = slots.filter((slot) => slot.type === type);
                  if (ofType.length === 0) return null;
                  const current = ofType.find((slot) => slot.assignedToStudent);
                  return (
                    <div key={type} className="slot-type-block">
                      <h3 className="slot-type-title">
                        {type}
                        <span className="slot-type-state">
                          {current ? `Assigned: G${current.groupNumber}, ${current.day} ${current.startTime}` : 'Not assigned'}
                        </span>
                      </h3>
                      <div className="slot-table-wrap">
                        <table className="slot-table ui-table-el">
                          <thead>
                            <tr>
                              <th scope="col">Group</th>
                              <th scope="col">When</th>
                              <th scope="col">Place</th>
                              <th scope="col">Seats</th>
                              <th scope="col">Action</th>
                            </tr>
                          </thead>
                          <tbody>
                            {ofType.map((slot) => {
                              const clash = !slot.assignedToStudent && clashOf(slot);
                              return (
                                <tr key={slot.id} className={slot.assignedToStudent ? 'is-assigned' : slot.full ? 'is-full' : undefined}>
                                  <td data-label="Group">{slot.groupNumber}</td>
                                  <td data-label="When">
                                    {slot.day} {slot.startTime}–{slot.endTime}
                                    {clash && (
                                      <div className="slot-flag">
                                        <StatusChip tone="error">Clash with {clash.courseCode}</StatusChip>
                                      </div>
                                    )}
                                  </td>
                                  <td data-label="Place">{slot.location}</td>
                                  <td data-label="Seats">
                                    <SeatBar slot={slot} />
                                    {slot.full && <StatusChip tone="error">Full</StatusChip>}
                                  </td>
                                  <td data-label="Action">
                                    <div className="slot-actions">
                                      {slot.assignedToStudent ? (
                                        <>
                                          <StatusChip tone="success">Assigned</StatusChip>
                                          {editable && (
                                            <button
                                              type="button"
                                              className="btn-danger btn-sm"
                                              disabled={busy}
                                              onClick={() => setConfirm({ action: 'remove', current: slot })}
                                            >
                                              Remove
                                            </button>
                                          )}
                                        </>
                                      ) : !editable ? (
                                        <span className="slot-muted">Read-only</span>
                                      ) : current ? (
                                        <button
                                          type="button"
                                          className="btn-secondary btn-sm"
                                          disabled={busy || slot.full}
                                          onClick={() => setConfirm({ action: 'change', current, next: slot })}
                                        >
                                          Change to this
                                        </button>
                                      ) : (
                                        <button
                                          type="button"
                                          className="btn-primary btn-sm"
                                          disabled={busy || slot.full}
                                          onClick={() => runAction(() => assignSlot(studentId, offeringId, slot.id), 'Slot assigned.')}
                                        >
                                          Assign
                                        </button>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  );
                })}
            </section>

            <section className="slot-col slot-col-preview" aria-labelledby="slot-preview-title">
              <h2 id="slot-preview-title">Draft calendar</h2>
              <MiniCalendar
                sessions={held}
                label={`Draft schedule of ${draft.student.fullName}`}
                emptyText="No slots assigned yet. Assigned slots appear here."
              />
            </section>
          </div>
        </>
      )}

      <ConfirmDialog
        isOpen={Boolean(confirm)}
        onCancel={() => !busy && setConfirm(null)}
        onConfirm={confirmAction}
        loading={busy}
        destructive={confirm?.action === 'remove'}
        title={confirm?.action === 'change' ? 'Change slot?' : 'Remove slot?'}
        confirmLabel={confirm?.action === 'change' ? 'Confirm change' : 'Confirm removal'}
        message={
          confirm?.action === 'change' ? (
            <>
              Move {draft?.student.fullName} from <strong>{slotLabel(confirm.current)}</strong> to{' '}
              <strong>{slotLabel(confirm.next)}</strong>?
            </>
          ) : (
            confirm && (
              <>
                Remove <strong>{slotLabel(confirm.current)}</strong> from {draft?.student.fullName}&apos;s draft schedule?
                The seat will be freed.
              </>
            )
          )
        }
      />
    </div>
  );
}
