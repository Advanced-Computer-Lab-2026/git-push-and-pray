import { useEffect, useState } from 'react';
import { offeringService } from '../../services/offeringService';
import LoadingState from '../common/LoadingState';

const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];

const emptySlot = (index = 1, componentType = 'lecture') => ({
  id: `${Date.now()}-${index}`,
  componentType,
  groupNumber: `G${index}`,
  day: 'Saturday',
  startTime: '08:30',
  endTime: '10:00',
  location: '',
  capacity: componentType === 'lecture' ? 100 : componentType === 'lab' ? 25 : 30,
});

function termLabel(term) {
  return `${term.season} ${term.academicYear}`;
}

function getErrorMessage(error) {
  return error.response?.data?.message || error.message || 'Failed to create the course offering.';
}

export default function CreateOfferingForm({ initialTermId, onCreated, onCancel }) {
  const [options, setOptions] = useState({ courses: [], terms: [], instructors: [] });
  const [loadingOptions, setLoadingOptions] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [courseId, setCourseId] = useState('');
  const [termId, setTermId] = useState(initialTermId || '');
  const [instructors, setInstructors] = useState([]);
  const [eligibleGroupsText, setEligibleGroupsText] = useState('');
  const [published, setPublished] = useState(false);
  const [slots, setSlots] = useState([emptySlot()]);

  useEffect(() => {
    let active = true;

    async function loadOptions() {
      try {
        setLoadingOptions(true);
        setError('');
        const formOptions = await offeringService.getFormOptions();
        if (!active) return;

        const loaded = {
          courses: formOptions.courses || [],
          terms: formOptions.terms || [],
          instructors: formOptions.instructors || [],
        };
        setOptions(loaded);
        setCourseId(loaded.courses[0]?._id || '');
        setTermId(
          loaded.terms.some((term) => term._id === initialTermId)
            ? initialTermId
            : loaded.terms[0]?._id || '',
        );
      } catch (loadError) {
        if (active) setError(getErrorMessage(loadError));
      } finally {
        if (active) setLoadingOptions(false);
      }
    }

    loadOptions();
    return () => {
      active = false;
    };
  }, [initialTermId]);

  function updateSlot(slotId, field, value) {
    setSlots((current) => current.map((slot) => (
      slot.id === slotId ? { ...slot, [field]: value } : slot
    )));
  }

  function addSlot(componentType) {
    setSlots((current) => [...current, emptySlot(current.length + 1, componentType)]);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');

    if (!courseId || !termId) {
      setError('Select a course and an academic term before creating an offering.');
      return;
    }
    if (!slots.length) {
      setError('Add at least one lecture, tutorial, or lab group.');
      return;
    }

    try {
      setSaving(true);
      const created = await offeringService.createOffering({
        course: courseId,
        term: termId,
        instructors,
        eligibleGroups: eligibleGroupsText.split(',').map((group) => group.trim()).filter(Boolean),
        published,
        slots: slots.map(({ componentType, groupNumber, day, startTime, endTime, location, capacity }) => ({
          componentType,
          groupNumber,
          day,
          startTime,
          endTime,
          location,
          capacity: Number(capacity),
        })),
      });
      await onCreated(created);
    } catch (createError) {
      setError(getErrorMessage(createError));
    } finally {
      setSaving(false);
    }
  }

  if (loadingOptions) {
    return <LoadingState as="p" label="Loading course, term, and instructor options" />;
  }

  if (!options.courses.length || !options.terms.length) {
    return (
      <div className="offering-create-empty">
        {!options.courses.length && <p>No catalogue courses are available. Add a course first.</p>}
        {!options.terms.length && <p>No academic terms are available. Create a term in Academic Terms first.</p>}
        {error && <div className="offering-alert" role="alert">{error}</div>}
      </div>
    );
  }

  return (
    <form className="offering-create-form" onSubmit={handleSubmit}>
      {error && <div className="offering-alert" role="alert">{error}</div>}

      <div className="offering-form-grid">
        <div className="form-group">
          <label htmlFor="offering-course">Catalogue course</label>
          <select
            id="offering-course"
            className="form-control"
            value={courseId}
            onChange={(event) => setCourseId(event.target.value)}
            required
          >
            {options.courses.map((course) => (
              <option key={course._id} value={course._id}>
                {course.code} — {course.name}
              </option>
            ))}
          </select>
        </div>
        <div className="form-group">
          <label htmlFor="offering-term">Academic term</label>
          <select
            id="offering-term"
            className="form-control"
            value={termId}
            onChange={(event) => setTermId(event.target.value)}
            required
          >
            {options.terms.map((term) => (
              <option key={term._id} value={term._id}>{termLabel(term)}</option>
            ))}
          </select>
        </div>
      </div>

      {options.instructors.length > 0 && (
        <div className="form-group">
          <label htmlFor="offering-instructors">Instructor(s), optional</label>
          <select
            id="offering-instructors"
            className="form-control"
            value={instructors}
            onChange={(event) => setInstructors(
              Array.from(event.target.selectedOptions, (option) => option.value),
            )}
            multiple
            size={Math.min(options.instructors.length, 4)}
          >
            {options.instructors.map((instructor) => (
              <option key={instructor._id} value={instructor._id}>
                {instructor.fullName} ({instructor.email})
              </option>
            ))}
          </select>
          <span className="offering-form-hint">Use Ctrl (Windows) or Command (Mac) to select multiple instructors.</span>
        </div>
      )}

      <div className="form-group">
        <label htmlFor="offering-groups">Eligible major/semester groups</label>
        <input
          id="offering-groups"
          className="form-control"
          value={eligibleGroupsText}
          onChange={(event) => setEligibleGroupsText(event.target.value)}
          placeholder="For example: MET-Semester-1, DMET-Semester-2"
        />
      </div>

      <label className="offering-publish-toggle">
        <input
          type="checkbox"
          checked={published}
          onChange={(event) => setPublished(event.target.checked)}
        />
        Publish this offering
      </label>

      <div className="offering-create-slots">
        <div className="offering-section-heading">
          <div>
            <h3>Lecture, tutorial & lab groups</h3>
            <p>New groups start with zero assigned students.</p>
          </div>
          <div className="offering-add-slot-actions">
            <button type="button" className="btn-secondary btn-sm" onClick={() => addSlot('lecture')}>+ Lecture</button>
            <button type="button" className="btn-secondary btn-sm" onClick={() => addSlot('tutorial')}>+ Tutorial</button>
            <button type="button" className="btn-secondary btn-sm" onClick={() => addSlot('lab')}>+ Lab</button>
          </div>
        </div>

        {slots.map((slot, index) => (
          <fieldset className="offering-create-slot" key={slot.id}>
            <legend>Group {index + 1}</legend>
            <div className="offering-slot-form-grid">
              <div className="form-group">
                <label htmlFor={`offering-slot-type-${slot.id}`}>Type</label>
                <select
                  id={`offering-slot-type-${slot.id}`}
                  className="form-control"
                  value={slot.componentType}
                  onChange={(event) => updateSlot(slot.id, 'componentType', event.target.value)}
                >
                  <option value="lecture">Lecture</option>
                  <option value="tutorial">Tutorial</option>
                  <option value="lab">Lab</option>
                </select>
              </div>
              <div className="form-group">
                <label htmlFor={`offering-slot-number-${slot.id}`}>Group number</label>
                <input
                  id={`offering-slot-number-${slot.id}`}
                  className="form-control"
                  value={slot.groupNumber}
                  onChange={(event) => updateSlot(slot.id, 'groupNumber', event.target.value)}
                  required
                />
              </div>
              <div className="form-group">
                <label htmlFor={`offering-slot-day-${slot.id}`}>Day</label>
                <select
                  id={`offering-slot-day-${slot.id}`}
                  className="form-control"
                  value={slot.day}
                  onChange={(event) => updateSlot(slot.id, 'day', event.target.value)}
                >
                  {DAYS.map((day) => <option key={day} value={day}>{day}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label htmlFor={`offering-slot-start-${slot.id}`}>Start time</label>
                <input
                  id={`offering-slot-start-${slot.id}`}
                  className="form-control"
                  type="time"
                  value={slot.startTime}
                  onChange={(event) => updateSlot(slot.id, 'startTime', event.target.value)}
                  required
                />
              </div>
              <div className="form-group">
                <label htmlFor={`offering-slot-end-${slot.id}`}>End time</label>
                <input
                  id={`offering-slot-end-${slot.id}`}
                  className="form-control"
                  type="time"
                  value={slot.endTime}
                  onChange={(event) => updateSlot(slot.id, 'endTime', event.target.value)}
                  required
                />
              </div>
              <div className="form-group">
                <label htmlFor={`offering-slot-room-${slot.id}`}>Room</label>
                <input
                  id={`offering-slot-room-${slot.id}`}
                  className="form-control"
                  value={slot.location}
                  onChange={(event) => updateSlot(slot.id, 'location', event.target.value)}
                  required
                />
              </div>
              <div className="form-group">
                <label htmlFor={`offering-slot-capacity-${slot.id}`}>Maximum capacity</label>
                <input
                  id={`offering-slot-capacity-${slot.id}`}
                  className="form-control"
                  type="number"
                  min="1"
                  step="1"
                  value={slot.capacity}
                  onChange={(event) => updateSlot(slot.id, 'capacity', event.target.value)}
                  required
                />
              </div>
              {slots.length > 1 && (
                <button
                  type="button"
                  className="btn-danger btn-sm"
                  onClick={() => setSlots((current) => current.filter((item) => item.id !== slot.id))}
                  aria-label={`Remove group ${index + 1}`}
                >
                  Remove
                </button>
              )}
            </div>
          </fieldset>
        ))}
      </div>

      <div className="offering-create-footer">
        <button type="button" className="btn-secondary" onClick={onCancel} disabled={saving}>Cancel</button>
        <button type="submit" className="btn-primary" disabled={saving}>
          {saving ? 'Creating…' : 'Create offering'}
        </button>
      </div>
    </form>
  );
}
