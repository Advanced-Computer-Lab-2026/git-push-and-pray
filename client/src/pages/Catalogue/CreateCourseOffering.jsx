import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { offeringService } from '../../services/offeringService';
import './catalogue.css';

const GUC_STANDARD_SLOTS = [
  { label: 'Slot 1 (08:30 – 10:00)', startTime: '08:30', endTime: '10:00' },
  { label: 'Slot 2 (10:15 – 11:45)', startTime: '10:15', endTime: '11:45' },
  { label: 'Slot 3 (12:00 – 13:30)', startTime: '12:00', endTime: '13:30' },
  { label: 'Slot 4 (13:45 – 15:15)', startTime: '13:45', endTime: '15:15' },
  { label: 'Slot 5 (15:45 – 17:15)', startTime: '15:45', endTime: '17:15' },
];

const DAYS_OF_WEEK = [
  'Saturday',
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
];

export default function CreateCourseOffering() {
  const navigate = useNavigate();

  // Form options from DB
  const [courses, setCourses] = useState([]);
  const [terms, setTerms] = useState([]);
  const [instructorsList, setInstructorsList] = useState([]);
  const [loadingOptions, setLoadingOptions] = useState(true);

  // Form State
  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [selectedTermId, setSelectedTermId] = useState('');
  const [academicYear, setAcademicYear] = useState('');
  const [selectedInstructors, setSelectedInstructors] = useState([]);
  const [eligibleGroups, setEligibleGroups] = useState(['CS-G1']);
  const [newGroupInput, setNewGroupInput] = useState('');
  const [published, setPublished] = useState(false);

  // Slots State
  const [slots, setSlots] = useState([
    {
      id: Date.now(),
      componentType: 'lecture',
      groupNumber: 'G1',
      day: 'Saturday',
      startTime: '08:30',
      endTime: '10:00',
      location: 'Hall C1',
      capacity: 100,
      assignedStudentsCount: 0,
    },
  ]);

  // Submission & UI feedback
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  // Fetch real database options on load
  useEffect(() => {
    async function loadOptions() {
      try {
        setLoadingOptions(true);
        const data = await offeringService.getFormOptions();
        setCourses(data.courses || []);
        setTerms(data.terms || []);
        setInstructorsList(data.instructors || []);

        if (data.courses && data.courses.length > 0) {
          setSelectedCourseId(data.courses[0]._id);
        }
        if (data.terms && data.terms.length > 0) {
          setSelectedTermId(data.terms[0]._id);
          setAcademicYear(data.terms[0].academicYear || '');
        }
      } catch (err) {
        setErrorMessage(
          err.response?.data?.message || 'Failed to load courses and academic terms from database.',
        );
      } finally {
        setLoadingOptions(false);
      }
    }
    loadOptions();
  }, []);

  // When selected term changes, sync academic year
  const handleTermChange = (e) => {
    const termId = e.target.value;
    setSelectedTermId(termId);
    const found = terms.find((t) => t._id === termId);
    if (found && found.academicYear) {
      setAcademicYear(found.academicYear);
    }
  };

  // Add chip
  const handleAddGroupChip = () => {
    const trimmed = newGroupInput.trim();
    if (trimmed && !eligibleGroups.includes(trimmed)) {
      setEligibleGroups([...eligibleGroups, trimmed]);
      setNewGroupInput('');
    }
  };

  const handleRemoveGroupChip = (grpToRemove) => {
    setEligibleGroups(eligibleGroups.filter((g) => g !== grpToRemove));
  };

  // Slots handlers
  const handleAddSlot = (type = 'lecture') => {
    const defaultCapacity = type === 'lecture' ? 100 : type === 'lab' ? 25 : 30;
    const defaultLocation = type === 'lecture' ? 'Hall C1' : type === 'lab' ? 'Lab 1' : 'B4.101';
    setSlots([
      ...slots,
      {
        id: Date.now() + Math.random(),
        componentType: type,
        groupNumber: `G${slots.length + 1}`,
        day: 'Saturday',
        startTime: '08:30',
        endTime: '10:00',
        location: defaultLocation,
        capacity: defaultCapacity,
        assignedStudentsCount: 0,
      },
    ]);
  };

  const handleRemoveSlot = (slotId) => {
    setSlots(slots.filter((s) => s.id !== slotId));
  };

  const handleUpdateSlot = (slotId, field, value) => {
    setSlots(
      slots.map((s) => {
        if (s.id !== slotId) return s;
        return { ...s, [field]: value };
      }),
    );
  };

  const handleApplyGucTimePreset = (slotId, presetIndex) => {
    const preset = GUC_STANDARD_SLOTS[presetIndex];
    if (preset) {
      setSlots(
        slots.map((s) => {
          if (s.id !== slotId) return s;
          return {
            ...s,
            startTime: preset.startTime,
            endTime: preset.endTime,
          };
        }),
      );
    }
  };

  // Selected course details
  const currentCourse = courses.find((c) => c._id === selectedCourseId);

  // Submit Handler
  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage('');
    setSuccessMessage('');

    if (!selectedCourseId) {
      setErrorMessage('Please select a course from the catalogue.');
      return;
    }
    if (!selectedTermId) {
      setErrorMessage('Please select an academic term.');
      return;
    }
    if (slots.length === 0) {
      setErrorMessage('Please add at least one lecture, tutorial, or lab slot.');
      return;
    }

    const payload = {
      course: selectedCourseId,
      term: selectedTermId,
      academicYear: academicYear || undefined,
      instructors: selectedInstructors,
      eligibleGroups,
      published,
      slots: slots.map(({ componentType, groupNumber, day, startTime, endTime, location, capacity, assignedStudentsCount }) => ({
        componentType,
        groupNumber,
        day,
        startTime,
        endTime,
        location,
        capacity: Number(capacity),
        assignedStudentsCount: Number(assignedStudentsCount || 0),
      })),
    };

    try {
      setIsSubmitting(true);
      await offeringService.createOffering(payload);
      setSuccessMessage('Course offering and all slots created successfully!');
      setTimeout(() => {
        navigate('/catalogue');
      }, 1500);
    } catch (err) {
      setErrorMessage(
        err.response?.data?.message || 'An error occurred while creating the course offering.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="catalogue-container">
      {/* Header */}
      <div className="catalogue-header">
        <div>
          <Link to="/catalogue" className="btn-secondary" style={{ marginBottom: '0.75rem' }}>
            ← Back to Catalogue
          </Link>
          <h1>Create Course Offering</h1>
          <p>
            Configure a catalogue course offering for an academic term with assigned instructors,
            eligible groups, and lecture, tutorial, and lab slots.
          </p>
        </div>
      </div>

      {/* Curriculum Rule Banner from Screenshots */}
      <div className="curriculum-banner">
        <div className="curriculum-banner-icon">📘</div>
        <div className="curriculum-banner-content">
          <h4>GUC Curriculum Guide (MET & DMET)</h4>
          <p>
            <strong>Note:</strong> 2 hours = 1 lecture, 1 tutorial, or 1 lab slot. For example,{' '}
            <em>MATH 103</em> has 4 lecture hours and 4 tutorial hours, which means it requires 2
            lectures and 2 tutorials.
          </p>
          {currentCourse && (
            <p style={{ marginTop: '0.35rem', color: 'var(--guc-blue)', fontWeight: 600 }}>
              Current Course ({currentCourse.code}): {currentCourse.name} • Total Credit Hours:{' '}
              {currentCourse.creditHours || 'N/A'} • Recommended Semester:{' '}
              {currentCourse.recommendedSemester || 'N/A'}
            </p>
          )}
        </div>
      </div>

      {/* Feedback Messages */}
      {errorMessage && <div className="alert-box alert-error">⚠️ {errorMessage}</div>}
      {successMessage && <div className="alert-box alert-success">✅ {successMessage}</div>}

      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.75rem' }}>
        {/* Section 1: Offering Details */}
        <div className="form-card">
          <h2 className="form-section-title">1. Course & Term Details</h2>

          {loadingOptions ? (
            <p style={{ color: 'var(--muted)' }}>Loading database courses and terms...</p>
          ) : (
            <div className="grid-2">
              {/* Course Selection */}
              <div className="form-group">
                <label htmlFor="course-select">Course *</label>
                <select
                  id="course-select"
                  className="form-control"
                  value={selectedCourseId}
                  onChange={(e) => setSelectedCourseId(e.target.value)}
                  required
                >
                  {courses.map((course) => (
                    <option key={course._id} value={course._id}>
                      {course.code} — {course.name} ({course.creditHours} hrs)
                    </option>
                  ))}
                </select>
                <span className="form-hint">Referenced from course catalogue (Requirement 18)</span>
              </div>

              {/* Term Selection */}
              <div className="form-group">
                <label htmlFor="term-select">Academic Term *</label>
                <select
                  id="term-select"
                  className="form-control"
                  value={selectedTermId}
                  onChange={handleTermChange}
                  required
                >
                  {terms.map((term) => (
                    <option key={term._id} value={term._id}>
                      {term.season} {term.academicYear}
                    </option>
                  ))}
                </select>
                <span className="form-hint">Referenced from academic terms (Requirement 16)</span>
              </div>

              {/* Academic Year */}
              <div className="form-group">
                <label htmlFor="academic-year-input">Academic Year</label>
                <input
                  id="academic-year-input"
                  type="text"
                  className="form-control"
                  value={academicYear}
                  onChange={(e) => setAcademicYear(e.target.value)}
                  placeholder="e.g. 2026/2027"
                />
              </div>

              {/* Instructors Selection */}
              <div className="form-group">
                <label htmlFor="instructor-select">Assigned Instructor(s)</label>
                <select
                  id="instructor-select"
                  className="form-control"
                  value={selectedInstructors[0] || ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSelectedInstructors(val ? [val] : []);
                  }}
                >
                  <option value="">-- Optional: Select Instructor --</option>
                  {instructorsList.map((inst) => (
                    <option key={inst._id} value={inst._id}>
                      {inst.fullName} ({inst.role})
                    </option>
                  ))}
                </select>
                <span className="form-hint">
                  {instructorsList.length === 0
                    ? 'No instructor accounts registered yet.'
                    : 'Assign course coordinator or professor.'}
                </span>
              </div>

              {/* Publication Status */}
              <div className="form-group">
                <label>Publication Status</label>
                <div className="toggle-group">
                  <label className="toggle-switch">
                    <input
                      type="checkbox"
                      checked={published}
                      onChange={(e) => setPublished(e.target.checked)}
                    />
                    <span className="toggle-slider"></span>
                  </label>
                  <span style={{ fontSize: '0.9rem', fontWeight: 600 }}>
                    {published ? (
                      <span className="status-pill status-published">Published (Schedulable)</span>
                    ) : (
                      <span className="status-pill status-draft">Draft (Unpublished)</span>
                    )}
                  </span>
                </div>
                <span className="form-hint">
                  A course without a published offering cannot be scheduled.
                </span>
              </div>
            </div>
          )}

          {/* Eligible Groups */}
          <div className="form-group" style={{ marginTop: '1.25rem' }}>
            <label>Eligible Major / Semester Groups</label>
            <div className="chips-container">
              {eligibleGroups.map((grp) => (
                <span key={grp} className="chip">
                  {grp}
                  <button
                    type="button"
                    className="chip-remove"
                    onClick={() => handleRemoveGroupChip(grp)}
                    title={`Remove ${grp}`}
                  >
                    ×
                  </button>
                </span>
              ))}
              <input
                type="text"
                className="chip-input"
                placeholder="Type group (e.g. DMET-G2) and press Add or Enter..."
                value={newGroupInput}
                onChange={(e) => setNewGroupInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddGroupChip();
                  }
                }}
              />
              <button
                type="button"
                className="btn-secondary"
                style={{ padding: '0.3rem 0.75rem', fontSize: '0.8rem' }}
                onClick={handleAddGroupChip}
              >
                + Add
              </button>
            </div>
            <span className="form-hint">
              Specify groups eligible for this offering (e.g. CSEN-G1, DMET-G2).
            </span>
          </div>
        </div>

        {/* Section 2: Slot Builder */}
        <div className="form-card">
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '1rem',
              marginBottom: '1.25rem',
              borderBottom: '2px solid #f1f5f9',
              paddingBottom: '0.75rem',
            }}
          >
            <div>
              <h2 className="form-section-title" style={{ border: 'none', margin: 0, padding: 0 }}>
                2. Slots (Lectures, Tutorials, Labs)
              </h2>
              <span style={{ fontSize: '0.85rem', color: 'var(--muted)' }}>
                Total slots configured: {slots.length} ({slots.length * 2} hours total)
              </span>
            </div>

            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => handleAddSlot('lecture')}
              >
                + Add Lecture
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => handleAddSlot('tutorial')}
              >
                + Add Tutorial
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => handleAddSlot('lab')}
              >
                + Add Lab
              </button>
            </div>
          </div>

          {slots.length === 0 ? (
            <div className="empty-state">
              <div className="empty-state-icon">📅</div>
              <h3>No slots added yet</h3>
              <p>Add lecture, tutorial, and lab groups using the buttons above.</p>
            </div>
          ) : (
            slots.map((slot, index) => {
              const remainingCap = Math.max(0, (slot.capacity || 0) - (slot.assignedStudentsCount || 0));
              return (
                <div key={slot.id} className="slot-card">
                  <div className="slot-card-header">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                      <span className={`slot-badge badge-${slot.componentType}`}>
                        {slot.componentType}
                      </span>
                      <strong style={{ fontSize: '0.95rem', color: '#1e293b' }}>
                        Slot #{index + 1}: {slot.componentType.toUpperCase()} (Group {slot.groupNumber})
                      </strong>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                      {/* System-calculated remaining capacity metric */}
                      <span className="capacity-indicator">
                        Capacity: {slot.capacity} | Assigned: {slot.assignedStudentsCount} |{' '}
                        <strong>Remaining: {remainingCap}</strong>
                      </span>
                      <button
                        type="button"
                        className="btn-danger"
                        onClick={() => handleRemoveSlot(slot.id)}
                        title="Remove slot"
                      >
                        Remove
                      </button>
                    </div>
                  </div>

                  {/* Slot input fields */}
                  <div className="grid-3">
                    {/* Component Type */}
                    <div className="form-group">
                      <label>Type *</label>
                      <select
                        className="form-control"
                        value={slot.componentType}
                        onChange={(e) => handleUpdateSlot(slot.id, 'componentType', e.target.value)}
                        required
                      >
                        <option value="lecture">Lecture</option>
                        <option value="tutorial">Tutorial</option>
                        <option value="lab">Lab</option>
                      </select>
                    </div>

                    {/* Group Number */}
                    <div className="form-group">
                      <label>Group Number *</label>
                      <input
                        type="text"
                        className="form-control"
                        value={slot.groupNumber}
                        onChange={(e) => handleUpdateSlot(slot.id, 'groupNumber', e.target.value)}
                        placeholder="e.g. G1"
                        required
                      />
                    </div>

                    {/* Day of Week */}
                    <div className="form-group">
                      <label>Day *</label>
                      <select
                        className="form-control"
                        value={slot.day}
                        onChange={(e) => handleUpdateSlot(slot.id, 'day', e.target.value)}
                        required
                      >
                        {DAYS_OF_WEEK.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* GUC Standard Slot Preset */}
                    <div className="form-group">
                      <label>Timing Slot (GUC Presets)</label>
                      <select
                        className="form-control"
                        onChange={(e) => handleApplyGucTimePreset(slot.id, e.target.value)}
                        defaultValue=""
                      >
                        <option value="" disabled>
                          Select GUC standard slot...
                        </option>
                        {GUC_STANDARD_SLOTS.map((preset, pIdx) => (
                          <option key={preset.label} value={pIdx}>
                            {preset.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Start Time */}
                    <div className="form-group">
                      <label>Start Time *</label>
                      <input
                        type="text"
                        className="form-control"
                        value={slot.startTime}
                        onChange={(e) => handleUpdateSlot(slot.id, 'startTime', e.target.value)}
                        placeholder="08:30"
                        required
                      />
                    </div>

                    {/* End Time */}
                    <div className="form-group">
                      <label>End Time *</label>
                      <input
                        type="text"
                        className="form-control"
                        value={slot.endTime}
                        onChange={(e) => handleUpdateSlot(slot.id, 'endTime', e.target.value)}
                        placeholder="10:00"
                        required
                      />
                    </div>

                    {/* Location / Room */}
                    <div className="form-group">
                      <label>Room / Location *</label>
                      <input
                        type="text"
                        className="form-control"
                        value={slot.location}
                        onChange={(e) => handleUpdateSlot(slot.id, 'location', e.target.value)}
                        placeholder="e.g. Hall C1, Lab 3, B4.101"
                        required
                      />
                    </div>

                    {/* Max Capacity */}
                    <div className="form-group">
                      <label>Maximum Capacity *</label>
                      <input
                        type="number"
                        min="1"
                        className="form-control"
                        value={slot.capacity}
                        onChange={(e) => handleUpdateSlot(slot.id, 'capacity', e.target.value)}
                        required
                      />
                    </div>

                    {/* Assigned Students */}
                    <div className="form-group">
                      <label>Assigned Count (Initial)</label>
                      <input
                        type="number"
                        min="0"
                        className="form-control"
                        value={slot.assignedStudentsCount}
                        onChange={(e) =>
                          handleUpdateSlot(slot.id, 'assignedStudentsCount', e.target.value)
                        }
                      />
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Form Actions */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '1rem', marginTop: '0.5rem' }}>
          <Link to="/catalogue" className="btn-secondary">
            Cancel
          </Link>
          <button type="submit" className="btn-primary" disabled={isSubmitting}>
            {isSubmitting ? 'Saving Course Offering...' : '✓ Save Course Offering'}
          </button>
        </div>
      </form>
    </div>
  );
}
