import { useState, useEffect, useId } from 'react';
import Modal from '../common/Modal';
import './TermModal.css';

export default function TermModal({ isOpen, onClose, onSave, termToEdit }) {
  const formId = useId();
  const [formData, setFormData] = useState({
    academicYear: '2025/2026',
    season: 'Spring',
    status: 'Active',
    dates: {
      termStart: '',
      teachingStart: '',
      advisingDeadline: '',
      normalSwapDeadline: '',
      teachingEnd: '',
      termEnd: '',
    },
  });
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (termToEdit) {
      setFormData({
        academicYear: termToEdit.academicYear || '',
        season: termToEdit.season || 'Spring',
        status: termToEdit.status || 'Upcoming',
        dates: {
          termStart: termToEdit.dates?.termStart ? new Date(termToEdit.dates.termStart).toISOString().split('T')[0] : '',
          teachingStart: termToEdit.dates?.teachingStart ? new Date(termToEdit.dates.teachingStart).toISOString().split('T')[0] : '',
          advisingDeadline: termToEdit.dates?.advisingDeadline ? new Date(termToEdit.dates.advisingDeadline).toISOString().split('T')[0] : '',
          normalSwapDeadline: termToEdit.dates?.normalSwapDeadline ? new Date(termToEdit.dates.normalSwapDeadline).toISOString().split('T')[0] : '',
          teachingEnd: termToEdit.dates?.teachingEnd ? new Date(termToEdit.dates.teachingEnd).toISOString().split('T')[0] : '',
          termEnd: termToEdit.dates?.termEnd ? new Date(termToEdit.dates.termEnd).toISOString().split('T')[0] : '',
        },
      });
    } else {
      setFormData({
        academicYear: '2025/2026',
        season: 'Spring',
        status: 'Active',
        dates: {
          termStart: '',
          teachingStart: '',
          advisingDeadline: '',
          normalSwapDeadline: '',
          teachingEnd: '',
          termEnd: '',
        },
      });
    }
    setError('');
  }, [termToEdit, isOpen]);

  const handleInputChange = (field, value) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const handleDateChange = (dateField, value) => {
    setFormData((prev) => ({
      ...prev,
      dates: { ...prev.dates, [dateField]: value },
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    setError('');

    const { dates, academicYear, season } = formData;
    if (!academicYear || !season) {
      setError('Academic year and season are required.');
      return;
    }

    if (!dates.termStart || !dates.termEnd || !dates.teachingStart || !dates.teachingEnd || !dates.advisingDeadline || !dates.normalSwapDeadline) {
      setError('All 6 dates (Term Start/End, Teaching Start/End, Advising Deadline, and Swap Deadline) are required.');
      return;
    }

    if (new Date(dates.termStart) >= new Date(dates.termEnd)) {
      setError('Term Start must be before Term End.');
      return;
    }

    if (new Date(dates.teachingStart) >= new Date(dates.teachingEnd)) {
      setError('Teaching Start must be before Teaching End.');
      return;
    }

    try {
      setIsSubmitting(true);
      await onSave(formData);
      onClose();
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Failed to save academic term.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const termDates = [
    ['termStart', 'Term Start Date'],
    ['termEnd', 'Term End Date'],
    ['teachingStart', 'Teaching Start Date'],
    ['teachingEnd', 'Teaching End Date'],
  ];
  const deadlines = [
    ['advisingDeadline', 'Advising Season Deadline', 'Students can submit scheduling preferences and slot-change requests until this deadline.'],
    ['normalSwapDeadline', 'Normal Student Swap Deadline', 'Whole-schedule swaps close after this date.'],
  ];

  const dateField = ([name, label, hint]) => {
    const id = `${formId}-${name}`;
    return (
      <div key={name} className="form-group">
        <label htmlFor={id}>{label}</label>
        <input
          id={id}
          type="date"
          className="form-control"
          value={formData.dates[name]}
          onChange={(event) => handleDateChange(name, event.target.value)}
          aria-describedby={hint ? `${id}-hint` : undefined}
          required
        />
        {hint && <small id={`${id}-hint`} className="term-modal-hint">{hint}</small>}
      </div>
    );
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => { if (!isSubmitting) onClose(); }}
      title={termToEdit ? 'Edit Academic Term' : 'Create Academic Term'}
      className="term-modal"
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </button>
          <button type="submit" form={formId} className="btn-primary" disabled={isSubmitting}>
            {isSubmitting ? 'Saving...' : termToEdit ? 'Save Changes' : 'Create Term'}
          </button>
        </>
      }
    >
      <form id={formId} onSubmit={handleSubmit} className="term-modal-form" noValidate>
        {error && <p className="modal-error" role="alert">{error}</p>}

        <div className="term-modal-grid term-modal-grid--identity">
          <div className="form-group">
            <label htmlFor={`${formId}-academicYear`}>Academic Year</label>
            <input
              id={`${formId}-academicYear`}
              className="form-control"
              placeholder="e.g. 2025/2026"
              value={formData.academicYear}
              onChange={(event) => handleInputChange('academicYear', event.target.value)}
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor={`${formId}-season`}>Season</label>
            <select
              id={`${formId}-season`}
              className="form-control"
              value={formData.season}
              onChange={(event) => handleInputChange('season', event.target.value)}
            >
              <option value="Winter">Winter</option>
              <option value="Spring">Spring</option>
              <option value="Summer">Summer</option>
              <option value="Fall">Fall</option>
            </select>
          </div>

          <div className="form-group">
            <label htmlFor={`${formId}-status`}>Status</label>
            <select
              id={`${formId}-status`}
              className="form-control"
              value={formData.status}
              onChange={(event) => handleInputChange('status', event.target.value)}
            >
              <option value="Active">Active</option>
              <option value="Upcoming">Upcoming</option>
              <option value="Completed">Completed</option>
            </select>
          </div>
        </div>

        <section className="term-modal-section" aria-labelledby={`${formId}-dates`}>
          <h3 id={`${formId}-dates`}>Term &amp; Teaching Dates</h3>
          <div className="term-modal-grid term-modal-grid--dates">
            {termDates.map(dateField)}
          </div>
        </section>

        <section className="term-modal-section" aria-labelledby={`${formId}-deadlines`}>
          <h3 id={`${formId}-deadlines`}>Advising &amp; Registration Deadlines</h3>
          <div className="term-modal-grid">
            {deadlines.map(dateField)}
          </div>
        </section>
      </form>
    </Modal>
  );
}
