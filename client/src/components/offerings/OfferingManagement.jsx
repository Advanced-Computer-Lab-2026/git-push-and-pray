import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import Badge from '../common/Badge';
import LoadingState from '../common/LoadingState';
import Modal from '../common/Modal';
import ExtraHoursPagination from '../common/ExtraHoursPagination';
import CreateOfferingForm from './CreateOfferingForm';

const PAGE_SIZE = 10;
import DuplicateOfferingsForm from './DuplicateOfferingsForm';
import { offeringService } from '../../services/offeringService';
import './offerings.css';

function getErrorMessage(error, fallback) {
  return error.response?.data?.message || error.message || fallback;
}

function getTermLabel(term) {
  return `${term.season} ${term.academicYear}`;
}

function getRemainingCapacity(slot) {
  return slot.remainingCapacity ?? Math.max(0, slot.capacity - (slot.assignedStudentsCount || 0));
}

function splitGroups(value) {
  return value
    .split(/[\n,]/)
    .map((group) => group.trim())
    .filter(Boolean);
}

function OfferingForm({ offering, terms, courses, instructors, onCancel, onSave }) {
  const [form, setForm] = useState({
    course: offering.course?._id || offering.course || '',
    term: offering.term?._id || offering.term || '',
    academicYear: offering.academicYear || offering.term?.academicYear || '',
    eligibleGroups: (offering.eligibleGroups || []).join(', '),
    instructors: (offering.instructors || []).map((instructor) =>
      typeof instructor === 'string' ? instructor : instructor._id,
    ),
    published: Boolean(offering.published),
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const selectableInstructors = useMemo(() => {
    const options = new Map();
    [...instructors, ...(offering.instructors || [])].forEach((instructor) => {
      if (instructor?._id) options.set(instructor._id, instructor);
    });
    return [...options.values()].sort((first, second) =>
      first.fullName.localeCompare(second.fullName),
    );
  }, [instructors, offering.instructors]);

  function updateField(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  function updateTerm(termId) {
    const term = terms.find((option) => option._id === termId);
    setForm((current) => ({
      ...current,
      term: termId,
      academicYear: term?.academicYear || current.academicYear,
    }));
  }

  function toggleInstructor(instructorId) {
    setForm((current) => ({
      ...current,
      instructors: current.instructors.includes(instructorId)
        ? current.instructors.filter((id) => id !== instructorId)
        : [...current.instructors, instructorId],
    }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setSaving(true);
    setError('');

    try {
      await onSave({
        course: form.course,
        term: form.term,
        academicYear: form.academicYear.trim(),
        eligibleGroups: splitGroups(form.eligibleGroups),
        instructors: form.instructors,
        published: form.published,
      });
    } catch (saveError) {
      setError(getErrorMessage(saveError, 'Failed to update course offering.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      {error && (
        <div className="offering-alert" role="alert">
          {error}
        </div>
      )}

      <div className="offering-form-grid">
        <div className="offering-form-field">
          <label htmlFor="edit-offering-course">Catalogue course</label>
          <select
            id="edit-offering-course"
            className="form-control"
            value={form.course}
            onChange={(event) => updateField('course', event.target.value)}
            required
          >
            <option value="">Select a course</option>
            {courses.map((course) => (
              <option key={course._id} value={course._id}>
                {course.code} — {course.name}
              </option>
            ))}
          </select>
        </div>

        <div className="offering-form-field">
          <label htmlFor="edit-offering-term">Academic term</label>
          <select
            id="edit-offering-term"
            className="form-control"
            value={form.term}
            onChange={(event) => updateTerm(event.target.value)}
            required
          >
            <option value="">Select a term</option>
            {terms.map((term) => (
              <option key={term._id} value={term._id}>
                {getTermLabel(term)}
              </option>
            ))}
          </select>
        </div>

        <div className="offering-form-field">
          <label htmlFor="edit-offering-year">Academic year</label>
          <input
            id="edit-offering-year"
            className="form-control"
            value={form.academicYear}
            onChange={(event) => updateField('academicYear', event.target.value)}
            required
          />
        </div>

        <div className="offering-form-field">
          <label htmlFor="edit-offering-groups">Eligible major/semester groups</label>
          <textarea
            id="edit-offering-groups"
            className="form-control offering-groups-input"
            value={form.eligibleGroups}
            onChange={(event) => updateField('eligibleGroups', event.target.value)}
            placeholder="e.g. CS-Semester-3, DMET-Semester-3"
            rows="3"
          />
          <span className="offering-form-hint">Separate groups with commas or new lines.</span>
        </div>
      </div>

      <fieldset className="offering-instructor-fieldset">
        <legend>Assigned instructors</legend>
        {selectableInstructors.length ? (
          <div className="offering-instructor-list">
            {selectableInstructors.map((instructor) => (
              <label className="offering-instructor-option" key={instructor._id}>
                <input
                  type="checkbox"
                  checked={form.instructors.includes(instructor._id)}
                  onChange={() => toggleInstructor(instructor._id)}
                />
                <span>{instructor.fullName}</span>
                <small>{instructor.email}</small>
              </label>
            ))}
          </div>
        ) : (
          <p className="offering-form-hint">No instructor options are available.</p>
        )}
      </fieldset>

      <label className="offering-publish-option">
        <input
          type="checkbox"
          checked={form.published}
          onChange={(event) => updateField('published', event.target.checked)}
        />
        <span>
          <strong>Published offering</strong>
          <small>Only published offerings are available to schedule.</small>
        </span>
      </label>

      <div className="offering-form-actions">
        <button type="button" className="btn-secondary" onClick={onCancel} disabled={saving}>
          Cancel
        </button>
        <button type="submit" className="btn-primary" disabled={saving}>
          {saving ? 'Saving…' : 'Save offering'}
        </button>
      </div>
    </form>
  );
}

function SlotForm({ slot, onCancel, onSave }) {
  const [form, setForm] = useState({
    componentType: slot.componentType || 'lecture',
    groupNumber: slot.groupNumber || '',
    day: slot.day || 'Monday',
    startTime: slot.startTime || '',
    endTime: slot.endTime || '',
    location: slot.location || slot.room || '',
    capacity: slot.capacity ?? slot.maxCapacity ?? '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  function updateField(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setSaving(true);
    setError('');

    try {
      await onSave({
        ...form,
        capacity: Number(form.capacity),
      });
    } catch (saveError) {
      setError(getErrorMessage(saveError, 'Failed to update teaching group.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      {error && (
        <div className="offering-alert" role="alert">
          {error}
        </div>
      )}

      <div className="offering-form-grid offering-slot-form-grid">
        <div className="offering-form-field">
          <label htmlFor="edit-slot-type">Group type</label>
          <select
            id="edit-slot-type"
            className="form-control"
            value={form.componentType}
            onChange={(event) => updateField('componentType', event.target.value)}
            required
          >
            <option value="lecture">Lecture</option>
            <option value="tutorial">Tutorial</option>
            <option value="lab">Lab</option>
          </select>
        </div>

        <div className="offering-form-field">
          <label htmlFor="edit-slot-group">Group number</label>
          <input
            id="edit-slot-group"
            className="form-control"
            value={form.groupNumber}
            onChange={(event) => updateField('groupNumber', event.target.value)}
            required
          />
        </div>

        <div className="offering-form-field">
          <label htmlFor="edit-slot-day">Day</label>
          <select
            id="edit-slot-day"
            className="form-control"
            value={form.day}
            onChange={(event) => updateField('day', event.target.value)}
            required
          >
            {['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'].map(
              (day) => (
                <option key={day} value={day}>
                  {day}
                </option>
              ),
            )}
          </select>
        </div>

        <div className="offering-form-field">
          <label htmlFor="edit-slot-start">Start time</label>
          <input
            id="edit-slot-start"
            type="time"
            className="form-control"
            value={form.startTime}
            onChange={(event) => updateField('startTime', event.target.value)}
            required
          />
        </div>

        <div className="offering-form-field">
          <label htmlFor="edit-slot-end">End time</label>
          <input
            id="edit-slot-end"
            type="time"
            className="form-control"
            value={form.endTime}
            onChange={(event) => updateField('endTime', event.target.value)}
            required
          />
        </div>

        <div className="offering-form-field">
          <label htmlFor="edit-slot-room">Room</label>
          <input
            id="edit-slot-room"
            className="form-control"
            value={form.location}
            onChange={(event) => updateField('location', event.target.value)}
            required
          />
        </div>

        <div className="offering-form-field">
          <label htmlFor="edit-slot-capacity">Maximum capacity</label>
          <input
            id="edit-slot-capacity"
            type="number"
            min={slot.assignedStudentsCount || 1}
            className="form-control"
            value={form.capacity}
            onChange={(event) => updateField('capacity', event.target.value)}
            required
          />
          <span className="offering-form-hint">
            {slot.assignedStudentsCount || 0} students currently assigned; capacity cannot be lower.
          </span>
        </div>

        <div className="offering-form-field">
          <label>Assigned students</label>
          <div className="offering-readonly-value">{slot.assignedStudentsCount || 0}</div>
          <span className="offering-form-hint">Managed by the system; not editable here.</span>
        </div>
      </div>

      <div className="offering-form-actions">
        <button type="button" className="btn-secondary" onClick={onCancel} disabled={saving}>
          Cancel
        </button>
        <button type="submit" className="btn-primary" disabled={saving}>
          {saving ? 'Saving…' : 'Save group'}
        </button>
      </div>
    </form>
  );
}

export default function OfferingManagement({ terms, termsLoading }) {
  const { user } = useAuth();
  const canManageOfferings = user?.role === 'administrator';
  const [offerings, setOfferings] = useState([]);
  const [page, setPage] = useState(1);
  const [courses, setCourses] = useState([]);
  const [instructors, setInstructors] = useState([]);
  const [selectedTermId, setSelectedTermId] = useState('');
  const [selectedOffering, setSelectedOffering] = useState(null);
  const [editingOffering, setEditingOffering] = useState(null);
  const [editingSlot, setEditingSlot] = useState(null);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [showDuplicateForm, setShowDuplicateForm] = useState(false);
  const [deleteCandidate, setDeleteCandidate] = useState(null);
  const [deleteError, setDeleteError] = useState('');
  const [slotDeleteCandidate, setSlotDeleteCandidate] = useState(null);
  const [slotDeleteError, setSlotDeleteError] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deletingSlot, setDeletingSlot] = useState(false);
  const [error, setError] = useState('');
  const [editorError, setEditorError] = useState('');

  useEffect(() => {
    if (!selectedTermId && terms.length) {
      setSelectedTermId(terms[0]._id);
    }
  }, [selectedTermId, terms]);

  const loadOfferings = useCallback(async () => {
    if (!canManageOfferings || !selectedTermId) {
      setOfferings([]);
      return;
    }

    try {
      setLoading(true);
      setError('');
      const data = await offeringService.getOfferings({ term: selectedTermId });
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

  useEffect(() => {
    if (!canManageOfferings) return undefined;

    let isCurrent = true;

    async function loadOptions() {
      try {
        const options = await offeringService.getFormOptions();
        if (!isCurrent) return;
        setCourses(options.courses || []);
        setInstructors(options.instructors || []);
      } catch (loadError) {
        if (isCurrent) {
          setEditorError(
            getErrorMessage(loadError, 'Failed to load course and instructor options.'),
          );
        }
      }
    }

    loadOptions();
    return () => {
      isCurrent = false;
    };
  }, [canManageOfferings]);

  async function loadOfferingDetails(offeringId) {
    try {
      setError('');
      const offering = await offeringService.getOfferingById(offeringId);
      setSelectedOffering(offering);
    } catch (loadError) {
      setError(getErrorMessage(loadError, 'Failed to load course offering details.'));
    }
  }

  async function saveOffering(payload) {
    setSaving(true);
    setEditorError('');
    try {
      const updated = await offeringService.updateOffering(editingOffering._id, payload);
      setEditingOffering(null);
      await loadOfferings();
      setSelectedOffering(updated);
    } finally {
      setSaving(false);
    }
  }

  async function saveSlot(payload) {
    setSaving(true);
    setEditorError('');
    try {
      const updated = await offeringService.updateSlot(
        editingSlot.offeringId,
        editingSlot.slot._id,
        payload,
      );
      setEditingSlot(null);
      await loadOfferings();
      setSelectedOffering(updated);
    } finally {
      setSaving(false);
    }
  }

  async function handleCreatedOffering(created) {
    const createdTermId = created.term?._id || created.term || selectedTermId;
    setShowCreateForm(false);
    if (String(createdTermId) !== String(selectedTermId)) {
      setSelectedTermId(createdTermId);
    } else {
      await loadOfferings();
    }
  }

  async function handleDuplicatedOfferings(targetTermId) {
    if (String(targetTermId) !== String(selectedTermId)) {
      setSelectedTermId(targetTermId);
    } else {
      await loadOfferings();
    }
  }

  async function handleDeleteOffering() {
    if (!deleteCandidate) return;

    setDeleting(true);
    setDeleteError('');
    try {
      await offeringService.deleteOffering(deleteCandidate._id);
      setDeleteCandidate(null);
      if (selectedOffering?._id === deleteCandidate._id) setSelectedOffering(null);
      await loadOfferings();
    } catch (deleteOfferingError) {
      setDeleteError(getErrorMessage(deleteOfferingError, 'Failed to delete course offering.'));
    } finally {
      setDeleting(false);
    }
  }

  async function handleDeleteSlot() {
    if (!slotDeleteCandidate) return;

    setDeletingSlot(true);
    setSlotDeleteError('');
    try {
      await offeringService.deleteSlot(
        slotDeleteCandidate.offeringId,
        slotDeleteCandidate.slot._id,
      );
      const offeringId = slotDeleteCandidate.offeringId;
      setSlotDeleteCandidate(null);
      await Promise.all([loadOfferings(), loadOfferingDetails(offeringId)]);
    } catch (deleteSlotError) {
      setSlotDeleteError(getErrorMessage(deleteSlotError, 'Failed to delete teaching group.'));
    } finally {
      setDeletingSlot(false);
    }
  }

  useEffect(() => {
    setPage(1);
  }, [selectedTermId, offerings.length]);

  const totalPages = Math.max(1, Math.ceil(offerings.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedOfferings = offerings.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const currentTerm = terms.find((term) => term._id === selectedTermId);

  if (!canManageOfferings) {
    return (
      <section className="offering-browser">
        <div className="offering-alert" role="status">
          Only administrators can manage course offerings.
        </div>
      </section>
    );
  }

  return (
    <section className="offering-browser">
      <header className="offering-browser-header">
        <div>
          <h2>Course Offerings</h2>
          <p>Choose a term to view and update its offerings or teaching groups.</p>
        </div>
        <div className="offering-header-actions">
          <div className="offering-term-picker">
            <label htmlFor="offering-term">Academic term</label>
            <select
              id="offering-term"
              className="filter-select"
              value={selectedTermId}
              onChange={(event) => setSelectedTermId(event.target.value)}
              disabled={termsLoading || terms.length === 0}
            >
              <option value="">Select a term</option>
              {terms.map((term) => (
                <option key={term._id} value={term._id}>
                  {getTermLabel(term)}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => setShowDuplicateForm(true)}
            disabled={termsLoading || terms.length === 0}
          >
            Duplicate offerings
          </button>
          <button
            type="button"
            className="btn-primary"
            onClick={() => setShowCreateForm(true)}
            disabled={termsLoading || terms.length === 0}
          >
            + Create offering
          </button>
        </div>
      </header>

      <div className="offering-requirement-banner">
        <span aria-hidden="true">i</span>
        <p>
          Update an offering&apos;s course, term, instructors, eligible groups, or
          publication status, and edit its lecture, tutorial, or lab groups. Schedule conflicts and
          capacity below assigned students are rejected.
        </p>
      </div>

      {editorError && (
        <div className="offering-alert" role="alert">
          {editorError}
        </div>
      )}
      {error && (
        <div className="offering-alert" role="alert">
          {error}
        </div>
      )}

      <div className="card offering-list-card">
        {termsLoading || loading ? (
          <LoadingState className="offering-state" label="Loading course offerings" />
        ) : !terms.length ? (
          <div className="offering-state">
            <span className="offering-empty-icon" aria-hidden="true">
              ▤
            </span>
            <h3>No academic terms available</h3>
            <p>Create an academic term before updating offerings.</p>
          </div>
        ) : !offerings.length ? (
          <div className="offering-state">
            <span className="offering-empty-icon" aria-hidden="true">
              ▤
            </span>
            <h3>No offerings for {currentTerm ? getTermLabel(currentTerm) : 'this term'}</h3>
            <p>There are no course offerings associated with the selected academic term.</p>
          </div>
        ) : (
          <div className="offering-table-scroll">
            <table className="offering-table">
              <thead>
                <tr>
                  <th scope="col">Course</th>
                  <th scope="col">Instructor(s)</th>
                  <th scope="col">Eligible groups</th>
                  <th scope="col">Teaching groups</th>
                  <th scope="col">Status</th>
                  <th scope="col">
                    <span className="visually-hidden">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {pagedOfferings.map((offering) => (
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
                    <td>
                      {offering.eligibleGroups?.length
                        ? offering.eligibleGroups.join(', ')
                        : 'Not specified'}
                    </td>
                    <td>{offering.slots?.length || 0}</td>
                    <td>
                      <Badge variant={offering.published ? 'published' : 'draft'}>
                        {offering.published ? 'Published' : 'Draft'}
                      </Badge>
                    </td>
                    <td>
                      <div className="offering-row-actions">
                        <button
                          type="button"
                          className="btn-secondary btn-sm"
                          onClick={() => loadOfferingDetails(offering._id)}
                        >
                          View
                        </button>
                        <button
                          type="button"
                          className="btn-primary btn-sm"
                          onClick={() => {
                            setEditorError('');
                            setEditingOffering(offering);
                          }}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="btn-danger btn-sm"
                          aria-label={`Delete ${offering.course?.code || 'course offering'} offering`}
                          onClick={() => {
                            setDeleteError('');
                            setDeleteCandidate(offering);
                          }}
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <ExtraHoursPagination page={safePage} totalPages={totalPages} onPageChange={setPage} />
          </div>
        )}
      </div>

      <Modal
        isOpen={Boolean(selectedOffering)}
        onClose={() => setSelectedOffering(null)}
        title={`${selectedOffering?.course?.code || 'Course offering'} details`}
        footer={
          <button
            type="button"
            className="btn-primary"
            onClick={() => {
              setEditingOffering(selectedOffering);
              setSelectedOffering(null);
            }}
          >
            Edit offering
          </button>
        }
      >
        {selectedOffering && (
          <div className="offering-details">
            <section className="offering-detail-section">
              <h3>Offering information</h3>
              <dl className="offering-info-grid">
                <div>
                  <dt>Course</dt>
                  <dd>
                    {selectedOffering.course?.code} — {selectedOffering.course?.name}
                  </dd>
                </div>
                <div>
                  <dt>Academic term</dt>
                  <dd>
                    {selectedOffering.term
                      ? getTermLabel(selectedOffering.term)
                      : selectedOffering.academicYear}
                  </dd>
                </div>
                <div>
                  <dt>Instructors</dt>
                  <dd>
                    {selectedOffering.instructors
                      ?.map((instructor) => instructor.fullName)
                      .join(', ') || 'Not assigned'}
                  </dd>
                </div>
                <div>
                  <dt>Eligible groups</dt>
                  <dd>{selectedOffering.eligibleGroups?.join(', ') || 'Not specified'}</dd>
                </div>
                <div>
                  <dt>Publication</dt>
                  <dd>
                    <Badge variant={selectedOffering.published ? 'published' : 'draft'}>
                      {selectedOffering.published ? 'Published' : 'Draft'}
                    </Badge>
                  </dd>
                </div>
              </dl>
            </section>

            <section className="offering-detail-section">
              <div className="offering-section-heading">
                <div>
                  <h3>Lecture, tutorial & lab groups</h3>
                  <p>{selectedOffering.slots?.length || 0} groups configured</p>
                </div>
              </div>
              {selectedOffering.slots?.length ? (
                <div className="offering-slot-list">
                  {selectedOffering.slots.map((slot) => (
                    <article className="offering-slot-card" key={slot._id}>
                      <div className="offering-slot-heading">
                        <div>
                          <span
                            className={`offering-type-badge offering-type-${slot.componentType}`}
                          >
                            {slot.componentType}
                          </span>
                          <strong>Group {slot.groupNumber}</strong>
                        </div>
                        <span className="offering-capacity">
                          {getRemainingCapacity(slot)} / {slot.capacity} seats available
                        </span>
                      </div>
                      <dl className="offering-slot-info">
                        <div>
                          <dt>Day</dt>
                          <dd>{slot.day}</dd>
                        </div>
                        <div>
                          <dt>Time</dt>
                          <dd>
                            {slot.startTime} – {slot.endTime}
                          </dd>
                        </div>
                        <div>
                          <dt>Room</dt>
                          <dd>{slot.location || slot.room || 'Not assigned'}</dd>
                        </div>
                        <div>
                          <dt>Assigned</dt>
                          <dd>{slot.assignedStudentsCount || 0}</dd>
                        </div>
                      </dl>
                      <div className="offering-slot-actions">
                        <button
                          type="button"
                          className="btn-secondary btn-sm"
                          onClick={() => setEditingSlot({ offeringId: selectedOffering._id, slot })}
                        >
                          Edit group
                        </button>
                        <button
                          type="button"
                          className="btn-danger btn-sm"
                          aria-label={`Delete ${slot.componentType} group ${slot.groupNumber}`}
                          onClick={() => {
                            setSlotDeleteError('');
                            setSlotDeleteCandidate({ offeringId: selectedOffering._id, slot });
                          }}
                        >
                          Delete group
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                <p className="offering-empty-note">No groups have been added to this offering.</p>
              )}
            </section>
          </div>
        )}
      </Modal>

      <Modal
        isOpen={showCreateForm}
        onClose={() => setShowCreateForm(false)}
        title="Create course offering"
      >
        <CreateOfferingForm
          initialTermId={selectedTermId}
          onCreated={handleCreatedOffering}
          onCancel={() => setShowCreateForm(false)}
        />
      </Modal>

      <Modal
        isOpen={showDuplicateForm}
        onClose={() => setShowDuplicateForm(false)}
        title="Duplicate course offerings"
      >
        <DuplicateOfferingsForm
          terms={terms}
          initialTargetTermId={selectedTermId}
          onCompleted={handleDuplicatedOfferings}
          onCancel={() => setShowDuplicateForm(false)}
        />
      </Modal>

      <Modal
        isOpen={Boolean(slotDeleteCandidate)}
        onClose={() => {
          if (!deletingSlot) setSlotDeleteCandidate(null);
        }}
        title={`Delete ${slotDeleteCandidate?.slot.componentType || 'teaching'} group`}
        footer={
          <>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setSlotDeleteCandidate(null)}
              disabled={deletingSlot}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn-danger"
              onClick={handleDeleteSlot}
              disabled={deletingSlot}
            >
              {deletingSlot ? 'Deleting…' : 'Delete group'}
            </button>
          </>
        }
      >
        {slotDeleteError && (
          <div className="offering-alert" role="alert">
            {slotDeleteError}
          </div>
        )}
        <p>
          Delete the {slotDeleteCandidate?.slot.componentType} group{' '}
          <strong>{slotDeleteCandidate?.slot.groupNumber}</strong> from{' '}
          <strong>{selectedOffering?.course?.code || 'this offering'}</strong>?
        </p>
        <p className="offering-delete-warning">
          A group cannot be deleted while students are assigned to it or have it in their schedules.
        </p>
      </Modal>

      <Modal
        isOpen={Boolean(deleteCandidate)}
        onClose={() => {
          if (!deleting) setDeleteCandidate(null);
        }}
        title="Delete course offering"
        footer={
          <>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setDeleteCandidate(null)}
              disabled={deleting}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn-danger"
              onClick={handleDeleteOffering}
              disabled={deleting}
            >
              {deleting ? 'Deleting…' : 'Delete permanently'}
            </button>
          </>
        }
      >
        {deleteError && (
          <div className="offering-alert" role="alert">
            {deleteError}
          </div>
        )}
        <p>
          Delete the offering for{' '}
          <strong>{deleteCandidate?.course?.code || 'this course'}?</strong>
        </p>
        <p className="offering-delete-warning">
          Offerings cannot be deleted while students are assigned to their groups or have them in
          their schedules.
        </p>
      </Modal>

      <Modal
        isOpen={Boolean(editingOffering)}
        onClose={() => {
          if (!saving) setEditingOffering(null);
        }}
        title="Update course offering"
        className="offering-edit-modal"
      >
        {editingOffering && (
          <OfferingForm
            offering={editingOffering}
            terms={terms}
            courses={courses}
            instructors={instructors}
            onCancel={() => setEditingOffering(null)}
            onSave={saveOffering}
          />
        )}
      </Modal>

      <Modal
        isOpen={Boolean(editingSlot)}
        onClose={() => {
          if (!saving) setEditingSlot(null);
        }}
        title={`Update ${editingSlot?.slot.componentType || 'teaching'} group`}
      >
        {editingSlot && (
          <SlotForm
            slot={editingSlot.slot}
            onCancel={() => setEditingSlot(null)}
            onSave={saveSlot}
          />
        )}
      </Modal>
    </section>
  );
}
