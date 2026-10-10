import { useCallback, useEffect, useState } from 'react';
import Badge from '../common/Badge';
import Modal from '../common/Modal';
import CreateOfferingForm from './CreateOfferingForm';
import { offeringService } from '../../services/offeringService';
import './offerings.css';

function getErrorMessage(error, fallback) {
  return error.response?.data?.message || error.message || fallback;
}

function getTermLabel(term) {
  return `${term.season} ${term.academicYear}`;
}

function remainingCapacity(slot) {
  return slot.remainingCapacity ?? Math.max(0, slot.capacity - (slot.assignedStudentsCount || 0));
}

function assignedStudentCount(offering) {
  return (offering.slots || []).reduce(
    (total, slot) => total + Number(slot.assignedStudentsCount || 0),
    0,
  );
}

function OfferingDetails({ offering, onDeleteSlot, deleting }) {
  const slots = offering.slots || [];

  return (
    <div className="offering-details">
      <section className="offering-detail-section">
        <h3>Offering information</h3>
        <dl className="offering-info-grid">
          <div>
            <dt>Course</dt>
            <dd>{offering.course?.code} — {offering.course?.name}</dd>
          </div>
          <div>
            <dt>Academic term</dt>
            <dd>{offering.term ? getTermLabel(offering.term) : offering.academicYear}</dd>
          </div>
          <div>
            <dt>Instructors</dt>
            <dd>
              {offering.instructors?.length
                ? offering.instructors.map((instructor) => instructor.fullName).join(', ')
                : 'Not assigned'}
            </dd>
          </div>
          <div>
            <dt>Eligible groups</dt>
            <dd>{offering.eligibleGroups?.join(', ') || 'Not specified'}</dd>
          </div>
          <div>
            <dt>Publication</dt>
            <dd>
              <Badge variant={offering.published ? 'active' : 'upcoming'}>
                {offering.published ? 'Published' : 'Draft'}
              </Badge>
            </dd>
          </div>
          <div>
            <dt>Assigned students</dt>
            <dd>{assignedStudentCount(offering)}</dd>
          </div>
        </dl>
      </section>

      <section className="offering-detail-section">
        <div className="offering-section-heading">
          <div>
            <h3>Lecture, tutorial & lab groups</h3>
            <p>{slots.length} group{slots.length === 1 ? '' : 's'} configured</p>
          </div>
        </div>

        {slots.length === 0 ? (
          <p className="offering-empty-note">No groups have been added to this offering.</p>
        ) : (
          <div className="offering-slot-list">
            {slots.map((slot) => (
              <article className="offering-slot-card" key={slot._id}>
                <div className="offering-slot-heading">
                  <div>
                    <span className={`offering-type-badge offering-type-${slot.componentType}`}>
                      {slot.componentType}
                    </span>
                    <strong>Group {slot.groupNumber}</strong>
                  </div>
                  <span className="offering-capacity">
                    {remainingCapacity(slot)} / {slot.capacity} seats available
                  </span>
                </div>
                <dl className="offering-slot-info">
                  <div><dt>Day</dt><dd>{slot.day}</dd></div>
                  <div><dt>Time</dt><dd>{slot.startTime} – {slot.endTime}</dd></div>
                  <div><dt>Room</dt><dd>{slot.location || slot.room || 'Not assigned'}</dd></div>
                  <div><dt>Assigned</dt><dd>{slot.assignedStudentsCount || 0}</dd></div>
                </dl>
                <button
                  type="button"
                  className="btn-danger btn-sm offering-delete-slot"
                  onClick={() => onDeleteSlot(offering, slot)}
                  disabled={deleting}
                >
                  Delete group
                </button>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export default function OfferingManagement({ terms, termsLoading, onGoToTerms }) {
  const [selectedTermId, setSelectedTermId] = useState('');
  const [offerings, setOfferings] = useState([]);
  const [selectedOffering, setSelectedOffering] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [publicationTarget, setPublicationTarget] = useState(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [updatingPublication, setUpdatingPublication] = useState(false);
  const [error, setError] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const [publicationError, setPublicationError] = useState('');

  useEffect(() => {
    if (!selectedTermId && terms.length > 0) {
      setSelectedTermId(terms[0]._id);
    }
  }, [selectedTermId, terms]);

  const loadOfferings = useCallback(async (termId = selectedTermId) => {
    if (!termId) {
      setOfferings([]);
      return;
    }

    try {
      setLoading(true);
      setError('');
      const data = await offeringService.getOfferings({ term: termId });
      setOfferings(data || []);
    } catch (loadError) {
      setError(getErrorMessage(loadError, 'Failed to load course offerings.'));
      setOfferings([]);
    } finally {
      setLoading(false);
    }
  }, [selectedTermId]);

  useEffect(() => {
    loadOfferings();
  }, [loadOfferings]);

  async function viewOffering(offeringId) {
    try {
      setError('');
      setDetailsLoading(true);
      const offering = await offeringService.getOfferingById(offeringId);
      setSelectedOffering(offering);
    } catch (loadError) {
      setError(getErrorMessage(loadError, 'Failed to load offering details.'));
    } finally {
      setDetailsLoading(false);
    }
  }

  function confirmDeleteOffering(offering) {
    setDeleteError('');
    setDeleteTarget({ type: 'offering', offering });
  }

  function confirmDeleteSlot(offering, slot) {
    setDeleteError('');
    setDeleteTarget({ type: 'slot', offering, slot });
  }

  function confirmPublicationChange(offering) {
    setPublicationError('');
    setPublicationTarget(offering);
  }

  async function updatePublication() {
    if (!publicationTarget) return;

    const nextPublished = !publicationTarget.published;
    try {
      setUpdatingPublication(true);
      setPublicationError('');
      const updated = await offeringService.setOfferingPublished(
        publicationTarget._id,
        nextPublished,
      );

      setOfferings((current) => current.map((offering) => (
        offering._id === updated._id ? updated : offering
      )));
      setSelectedOffering((current) => (
        current?._id === updated._id ? updated : current
      ));
      setPublicationTarget(null);
    } catch (publicationFailure) {
      setPublicationError(
        getErrorMessage(publicationFailure, 'Failed to update offering publication status.'),
      );
    } finally {
      setUpdatingPublication(false);
    }
  }

  async function deleteSelected() {
    if (!deleteTarget) return;

    try {
      setDeleting(true);
      setDeleteError('');

      if (deleteTarget.type === 'offering') {
        await offeringService.deleteOffering(deleteTarget.offering._id);
        if (selectedOffering?._id === deleteTarget.offering._id) {
          setSelectedOffering(null);
        }
      } else {
        await offeringService.deleteSlot(
          deleteTarget.offering._id,
          deleteTarget.slot._id,
        );
        if (selectedOffering?._id === deleteTarget.offering._id) {
          setSelectedOffering((current) => ({
            ...current,
            slots: (current.slots || []).filter((slot) => slot._id !== deleteTarget.slot._id),
          }));
        }
      }

      setDeleteTarget(null);
      await loadOfferings();
    } catch (deleteFailure) {
      setDeleteError(getErrorMessage(deleteFailure, 'Failed to delete the selected item.'));
    } finally {
      setDeleting(false);
    }
  }

  async function handleOfferingCreated(offering) {
    const termId = offering.term?._id || selectedTermId;
    setSelectedTermId(termId);
    setCreateOpen(false);
    await loadOfferings(termId);
  }

  const currentTerm = terms.find((term) => term._id === selectedTermId);
  const deletingOffering = deleteTarget?.type === 'offering';
  const targetOffering = deleteTarget?.offering;
  const targetName = deletingOffering
    ? `${targetOffering?.course?.code || 'Course offering'}`
    : `${deleteTarget?.slot?.componentType || 'Teaching'} group ${deleteTarget?.slot?.groupNumber || ''}`;

  return (
    <section className="offering-browser">
      <header className="offering-browser-header">
        <div>
          <h2>Course Offerings</h2>
          <p>Choose an academic term to view, publish, or delete course offerings and teaching groups.</p>
        </div>
        <div className="offering-term-picker">
          <label htmlFor="delete-offering-term">Academic term</label>
          <select
            id="delete-offering-term"
            className="filter-select"
            value={selectedTermId}
            onChange={(event) => {
              setSelectedTermId(event.target.value);
              setSelectedOffering(null);
            }}
            disabled={termsLoading || terms.length === 0}
          >
            <option value="">Select a term</option>
            {terms.map((term) => (
              <option key={term._id} value={term._id}>{getTermLabel(term)}</option>
            ))}
          </select>
          <button
            type="button"
            className="btn-primary"
            onClick={() => setCreateOpen(true)}
            disabled={termsLoading || terms.length === 0}
          >
            + Create offering
          </button>
        </div>
      </header>

      <div className="offering-requirement-banner">
        <span aria-hidden="true">i</span>
        <p>
          Requirements 26–27: delete an offering or one of its lecture, tutorial, or lab groups,
          and publish or unpublish offerings. Deletion is blocked while students are assigned;
          unpublishing is blocked if an active or processed schedule depends on the offering.
        </p>
      </div>

      {error && <div className="offering-alert" role="alert">{error}</div>}

      <div className="card offering-list-card">
        {termsLoading || loading ? (
          <div className="offering-state" role="status">Loading course offerings…</div>
        ) : !terms.length ? (
          <div className="offering-state">
            <span className="offering-empty-icon" aria-hidden="true">▤</span>
            <h3>No academic terms available</h3>
            <p>Create an academic term before creating or managing its offerings.</p>
            <button type="button" className="btn-secondary" onClick={onGoToTerms}>
              Go to Academic Terms
            </button>
          </div>
        ) : offerings.length === 0 ? (
          <div className="offering-state">
            <span className="offering-empty-icon" aria-hidden="true">▤</span>
            <h3>No offerings for {currentTerm ? getTermLabel(currentTerm) : 'this term'}</h3>
            <p>There are no course offerings associated with this academic term.</p>
          </div>
        ) : (
          <div className="offering-table-scroll">
            <table className="offering-table">
              <thead>
                <tr>
                  <th scope="col">Course</th>
                  <th scope="col">Instructor(s)</th>
                  <th scope="col">Teaching groups</th>
                  <th scope="col">Assigned students</th>
                  <th scope="col">Status</th>
                  <th scope="col"><span className="visually-hidden">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {offerings.map((offering) => (
                  <tr key={offering._id}>
                    <td>
                      <strong>{offering.course?.code || 'Course'}</strong>
                      <span className="offering-cell-secondary">
                        {offering.course?.name || 'Course name unavailable'}
                      </span>
                    </td>
                    <td>
                      {offering.instructors?.length
                        ? offering.instructors.map((instructor) => instructor.fullName).join(', ')
                        : 'Not assigned'}
                    </td>
                    <td>{offering.slots?.length || 0}</td>
                    <td>{assignedStudentCount(offering)}</td>
                    <td>
                      <Badge variant={offering.published ? 'active' : 'upcoming'}>
                        {offering.published ? 'Published' : 'Draft'}
                      </Badge>
                    </td>
                    <td>
                      <div className="offering-row-actions">
                        <button
                          type="button"
                          className={offering.published ? 'btn-secondary btn-sm' : 'btn-primary btn-sm'}
                          onClick={() => confirmPublicationChange(offering)}
                          disabled={updatingPublication || deleting}
                        >
                          {offering.published ? 'Unpublish' : 'Publish'}
                        </button>
                        <button
                          type="button"
                          className="btn-secondary btn-sm"
                          onClick={() => viewOffering(offering._id)}
                          disabled={detailsLoading || deleting}
                        >
                          View details
                        </button>
                        <button
                          type="button"
                          className="btn-danger btn-sm"
                          onClick={() => confirmDeleteOffering(offering)}
                          disabled={deleting}
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal
        isOpen={Boolean(selectedOffering)}
        onClose={() => {
          if (!deleting) setSelectedOffering(null);
        }}
        title={`${selectedOffering?.course?.code || 'Course offering'} details`}
        footer={
          <>
            <button
              type="button"
              className={selectedOffering?.published ? 'btn-secondary' : 'btn-primary'}
              onClick={() => confirmPublicationChange(selectedOffering)}
              disabled={deleting || updatingPublication}
            >
              {selectedOffering?.published ? 'Unpublish offering' : 'Publish offering'}
            </button>
            <button
              type="button"
              className="btn-danger"
              onClick={() => confirmDeleteOffering(selectedOffering)}
              disabled={deleting || updatingPublication}
            >
              Delete offering
            </button>
          </>
        }
      >
        {selectedOffering && (
          <OfferingDetails
            offering={selectedOffering}
            onDeleteSlot={confirmDeleteSlot}
            deleting={deleting}
          />
        )}
      </Modal>

      <Modal
        isOpen={Boolean(publicationTarget)}
        onClose={() => {
          if (!updatingPublication) {
            setPublicationTarget(null);
            setPublicationError('');
          }
        }}
        title={`${publicationTarget?.published ? 'Unpublish' : 'Publish'} course offering?`}
        footer={
          <>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                setPublicationTarget(null);
                setPublicationError('');
              }}
              disabled={updatingPublication}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={updatePublication}
              disabled={updatingPublication}
            >
              {updatingPublication
                ? 'Updating…'
                : publicationTarget?.published
                  ? 'Unpublish offering'
                  : 'Publish offering'}
            </button>
          </>
        }
      >
        <div className="offering-delete-confirmation">
          {publicationError && <div className="offering-alert" role="alert">{publicationError}</div>}
          {publicationTarget?.published ? (
            <>
              <p>
                Unpublish <strong>{publicationTarget.course?.code || 'this course offering'}</strong>?
                It will no longer appear in schedule creation, graduation planning, or slot-change requests.
              </p>
              <p className="offering-delete-warning">
                The request will be rejected if an active or processed schedule depends on this offering.
              </p>
            </>
          ) : (
            <p>
              Publish <strong>{publicationTarget?.course?.code || 'this course offering'}</strong>?
              Published offerings can be selected in schedule creation, graduation planning, and
              slot-change requests.
            </p>
          )}
        </div>
      </Modal>

      <Modal
        isOpen={createOpen}
        onClose={() => {
          if (!deleting) setCreateOpen(false);
        }}
        title="Create course offering"
      >
        <CreateOfferingForm
          initialTermId={selectedTermId}
          onCreated={handleOfferingCreated}
          onCancel={() => setCreateOpen(false)}
        />
      </Modal>

      <Modal
        isOpen={Boolean(deleteTarget)}
        onClose={() => {
          if (!deleting) {
            setDeleteTarget(null);
            setDeleteError('');
          }
        }}
        title={`Delete ${deletingOffering ? 'course offering' : 'teaching group'}?`}
        footer={
          <>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                setDeleteTarget(null);
                setDeleteError('');
              }}
              disabled={deleting}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn-danger"
              onClick={deleteSelected}
              disabled={deleting}
            >
              {deleting ? 'Deleting…' : 'Delete permanently'}
            </button>
          </>
        }
      >
        <div className="offering-delete-confirmation">
          {deleteError && <div className="offering-alert" role="alert">{deleteError}</div>}
          <p>
            Are you sure you want to delete <strong>{targetName}</strong>
            {deletingOffering ? ' and all of its teaching groups' : ''}?
          </p>
          <p className="offering-delete-warning">
            This cannot be undone. Deletion will be rejected if students are assigned to this item;
            move or remove those assignments first.
          </p>
        </div>
      </Modal>
    </section>
  );
}
