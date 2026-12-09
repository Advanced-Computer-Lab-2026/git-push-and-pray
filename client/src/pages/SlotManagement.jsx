import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import Modal from '../components/common/Modal';
import Badge from '../components/common/Badge';
import {
  assignSlot,
  changeSlot,
  getCourseSlots,
  getDraftSchedule,
  removeSlot,
} from '../services/slotAssignmentService';
import './SlotManagement.css';
import PageHero from '../components/common/PageHero';
import LoadingState from '../components/common/LoadingState';
import AutoBuilderModal from '../components/advising/AutoBuilderModal';

// Reqs 75-78: view, assign, change and remove lecture/tutorial/lab slots in a student's draft schedule.
const SLOT_TYPES = ['lecture', 'tutorial', 'lab'];

const errorMessage = (error) =>
  error.response?.data?.message || error.message || 'Something went wrong. Please try again.';

const slotLabel = (slot) => `${slot.type} G${slot.groupNumber} (${slot.day} ${slot.startTime}–${slot.endTime})`;

export default function SlotManagement() {
  const { studentId } = useParams();
  const [params] = useSearchParams();
  const termId = params.get('termId');
  const termArgs = termId ? [termId] : [];
  const termSearch = termId ? '?' + params.toString() : '';
  const navigate = useNavigate();
  const [draft, setDraft] = useState(null);
  const [offeringId, setOfferingId] = useState('');
  const [course, setCourse] = useState(null);
  const [loading, setLoading] = useState(true);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [slotsError, setSlotsError] = useState('');
  const [notice, setNotice] = useState('');
  const [confirm, setConfirm] = useState(null); // { action: 'change' | 'remove', current, next }
  const [autoBuildOpen, setAutoBuildOpen] = useState(params.get('autobuild') === '1');

  const refreshDraft = useCallback(() => {
    setLoading(true);
    setError('');
    (termId ? getDraftSchedule(studentId, termId) : getDraftSchedule(studentId))
      .then((response) => setDraft(response.data))
      .catch((requestError) => setError(errorMessage(requestError)))
      .finally(() => setLoading(false));
  }, [studentId, termId]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    (termId ? getDraftSchedule(studentId, termId) : getDraftSchedule(studentId))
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
  }, [studentId, termId]);

  const loadCourse = useCallback(
    async (id) => {
      setSlotsLoading(true);
      setSlotsError('');
      setCourse(null);
      try {
        const response = termId ? await getCourseSlots(studentId, id, termId) : await getCourseSlots(studentId, id);
        setCourse(response.data);
      } catch (requestError) {
        setSlotsError(errorMessage(requestError));
      } finally {
        setSlotsLoading(false);
      }
    },
    [studentId, termId],
  );

  const selectCourse = (id) => {
    setOfferingId(id);
    setNotice('');
    loadCourse(id);
  };

  // Every write returns the refreshed draft + course slots, so the UI shows server state only.
  const runAction = async (request, successMessage) => {
    setBusy(true);
    setSlotsError('');
    setNotice('');
    try {
      const response = await request();
      const { course: freshCourse, ...freshDraft } = response.data;
      setDraft(freshDraft);
      setCourse(freshCourse);
      setNotice(successMessage);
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
      return runAction(() => changeSlot(studentId, offeringId, confirm.current.id, confirm.next.id, ...termArgs), 'Slot changed.');
    }
    return runAction(() => removeSlot(studentId, offeringId, confirm.current.id, ...termArgs), 'Slot removed. The seat was freed.');
  };

  const slots = course?.slots ?? [];
  const courses = draft?.courses ?? [];
  const editable = draft?.schedule?.editable !== false;

  return (
    <div className="slot-page">
      <button type="button" className="slot-back page-nav-control" onClick={() => navigate(-1)}>
        ← Back
      </button>

      <PageHero
        eyebrow="Scheduling"
        iconPath="/slot-management/schedule"
        title="Manage Slots"
        subtitle={draft ? `Draft schedule of ${draft.student.fullName}` : 'Assign, change or remove lecture, tutorial and lab slots.'}
        actions={draft ? (
          <>
            <button
              type="button"
              className="btn-primary"
              disabled={!draft?.schedule?.editable || busy}
              onClick={() => setAutoBuildOpen(true)}
            >
              Auto-build schedule
            </button>
            <Link to={`/draft-courses/${studentId}${termSearch}`} className="btn-secondary">
              Draft courses
            </Link>
            <Link to={`/schedule-validation/${studentId}${termSearch}`} className="btn-secondary">
              Validate &amp; status
            </Link>
          </>
        ) : null}
      />

      {!editable && (
        <p role="status" className="slot-feedback">
          This schedule is {draft.schedule.status.replace(/_/g, ' ')}, so its slots are read-only. Reopen it to make changes.
        </p>
      )}

      {loading && <LoadingState as="p" compact label="Loading draft schedule" />}
      {error && <p role="alert" className="slot-feedback is-error">{error}</p>}

      {!loading && !error && courses.length === 0 && (
        <p className="slot-feedback">This draft schedule has no courses yet.</p>
      )}

      {!loading && !error && courses.length > 0 && (
        <div className="slot-layout">
          <section className="slot-panel" aria-labelledby="slot-courses-title">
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
                    <strong>{item.courseCode}</strong> {item.courseName}
                    <small>
                      {item.assignedSlots.length === 0
                        ? 'No slots assigned'
                        : `${item.assignedSlots.length} slot(s) assigned`}
                      {!item.published && ' · not published'}
                    </small>
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <section className="slot-panel" aria-labelledby="slot-slots-title" aria-busy={slotsLoading || busy}>
            <h2 id="slot-slots-title">{course ? `${course.courseCode} slots` : 'Slots'}</h2>

            {!offeringId && <p className="slot-muted">Select a course to see its available slots.</p>}
            {slotsLoading && <LoadingState as="p" compact label="Loading slots" />}
            {slotsError && <p role="alert" className="slot-feedback is-error">{slotsError}</p>}
            {notice && <p role="status" className="slot-feedback is-success">{notice}</p>}

            {course && slots.length === 0 && <p className="slot-muted">This course has no published slots.</p>}

            {course &&
              SLOT_TYPES.map((type) => {
                const ofType = slots.filter((slot) => slot.type === type);
                if (ofType.length === 0) return null;
                const current = ofType.find((slot) => slot.assignedToStudent);
                return (
                  <div key={type}>
                    <h3 className="slot-type-title">{type}</h3>
                    <div className="slot-table-wrap">
                      <table className="slot-table">
                        <thead>
                          <tr>
                            <th scope="col">Group</th>
                            <th scope="col">Day</th>
                            <th scope="col">Time</th>
                            <th scope="col">Place</th>
                            <th scope="col">Remaining</th>
                            <th scope="col">Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {ofType.map((slot) => (
                            <tr key={slot.id} className={slot.assignedToStudent ? 'is-assigned' : undefined}>
                              <td>{slot.groupNumber}</td>
                              <td>{slot.day}</td>
                              <td>{slot.startTime}–{slot.endTime}</td>
                              <td>{slot.location}</td>
                              <td>
                                {slot.remaining} / {slot.capacity}{' '}
                                {slot.full && <Badge variant="elective">Full</Badge>}
                              </td>
                              <td>
                                <div className="slot-actions">
                                  {slot.assignedToStudent ? (
                                    <>
                                      <Badge variant="active">Assigned</Badge>
                                      <button
                                        type="button"
                                        className="btn-danger btn-sm"
                                        disabled={busy || !editable}
                                        onClick={() => setConfirm({ action: 'remove', current: slot })}
                                      >
                                        Remove
                                      </button>
                                    </>
                                  ) : current ? (
                                    <button
                                      type="button"
                                      className="btn-secondary btn-sm"
                                      disabled={busy || !editable || slot.full}
                                      onClick={() => setConfirm({ action: 'change', current, next: slot })}
                                    >
                                      Change to this
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      className="btn-primary btn-sm"
                                      disabled={busy || !editable || slot.full}
                                      onClick={() => runAction(() => assignSlot(studentId, offeringId, slot.id, ...termArgs), 'Slot assigned.')}
                                    >
                                      Assign
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })}
          </section>
        </div>
      )}

      <Modal
        isOpen={Boolean(confirm)}
        onClose={() => !busy && setConfirm(null)}
        title={confirm?.action === 'change' ? 'Change slot?' : 'Remove slot?'}
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setConfirm(null)} disabled={busy}>
              Cancel
            </button>
            <button
              type="button"
              className={confirm?.action === 'remove' ? 'btn-danger' : 'btn-primary'}
              onClick={confirmAction}
              disabled={busy}
            >
              {busy ? 'Working…' : confirm?.action === 'change' ? 'Confirm change' : 'Confirm removal'}
            </button>
          </>
        }
      >
        {confirm?.action === 'change' ? (
          <p>
            Move {draft?.student.fullName} from <strong>{slotLabel(confirm.current)}</strong> to{' '}
            <strong>{slotLabel(confirm.next)}</strong>?
          </p>
        ) : (
          confirm && (
            <p>
              Remove <strong>{slotLabel(confirm.current)}</strong> from {draft?.student.fullName}&apos;s draft schedule?
              The seat will be freed.
            </p>
          )
        )}
      </Modal>

      <AutoBuilderModal
        isOpen={Boolean(autoBuildOpen && studentId)}
        onClose={() => setAutoBuildOpen(false)}
        studentId={studentId}
        termId={termId}
        onAccepted={async () => {
          refreshDraft();
          if (offeringId) await loadCourse(offeringId);
          setNotice('Auto-built schedule saved to draft.');
        }}
      />
    </div>
  );
}
