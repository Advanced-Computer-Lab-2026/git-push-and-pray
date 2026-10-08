import { useState, useEffect } from 'react';
import Modal from '../common/Modal';

export default function TermModal({ isOpen, onClose, onSave, termToEdit }) {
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

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={termToEdit ? 'Edit Academic Term (Req 17.0)' : 'Create Academic Term (Req 16.0)'}
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </button>
          <button type="button" className="btn-primary" onClick={handleSubmit} disabled={isSubmitting}>
            {isSubmitting ? 'Saving...' : termToEdit ? 'Save Changes' : 'Create Term'}
          </button>
        </>
      }
    >
      <form onSubmit={handleSubmit}>
        {error && (
          <div style={{ padding: '0.75rem', background: '#ffebee', color: '#c62828', borderRadius: '8px', marginBottom: '1rem', fontSize: '0.9rem' }}>
            {error}
          </div>
        )}

        <div className="form-row">
          <div className="form-group">
            <label>Academic Year</label>
            <input
              type="text"
              className="form-control"
              placeholder="e.g. 2025/2026"
              value={formData.academicYear}
              onChange={(e) => handleInputChange('academicYear', e.target.value)}
              required
            />
          </div>

          <div className="form-group">
            <label>Season</label>
            <select
              className="form-control"
              value={formData.season}
              onChange={(e) => handleInputChange('season', e.target.value)}
            >
              <option value="Winter">Winter</option>
              <option value="Spring">Spring</option>
              <option value="Summer">Summer</option>
              <option value="Fall">Fall</option>
            </select>
          </div>
        </div>

        <div className="form-group">
          <label>Status</label>
          <select
            className="form-control"
            value={formData.status}
            onChange={(e) => handleInputChange('status', e.target.value)}
          >
            <option value="Active">Active</option>
            <option value="Upcoming">Upcoming</option>
            <option value="Archived">Archived</option>
          </select>
        </div>

        <h3 style={{ fontSize: '1rem', color: 'var(--text-primary)', margin: '1.25rem 0 0.75rem' }}>
          Term & Teaching Dates
        </h3>

        <div className="form-row">
          <div className="form-group">
            <label>Term Start Date</label>
            <input
              type="date"
              className="form-control"
              value={formData.dates.termStart}
              onChange={(e) => handleDateChange('termStart', e.target.value)}
              required
            />
          </div>

          <div className="form-group">
            <label>Term End Date</label>
            <input
              type="date"
              className="form-control"
              value={formData.dates.termEnd}
              onChange={(e) => handleDateChange('termEnd', e.target.value)}
              required
            />
          </div>
        </div>

        <div className="form-row">
          <div className="form-group">
            <label>Teaching Start Date</label>
            <input
              type="date"
              className="form-control"
              value={formData.dates.teachingStart}
              onChange={(e) => handleDateChange('teachingStart', e.target.value)}
              required
            />
          </div>

          <div className="form-group">
            <label>Teaching End Date</label>
            <input
              type="date"
              className="form-control"
              value={formData.dates.teachingEnd}
              onChange={(e) => handleDateChange('teachingEnd', e.target.value)}
              required
            />
          </div>
        </div>

        <h3 style={{ fontSize: '1rem', color: 'var(--text-primary)', margin: '1.25rem 0 0.75rem' }}>
          Advising & Registration Deadlines
        </h3>

        <div className="form-row">
          <div className="form-group">
            <label>Advising Season Deadline</label>
            <input
              type="date"
              className="form-control"
              value={formData.dates.advisingDeadline}
              onChange={(e) => handleDateChange('advisingDeadline', e.target.value)}
              required
            />
            <small style={{ color: 'var(--text-muted)', fontSize: '0.78rem' }}>
              Actions for advising schedules are blocked after this date.
            </small>
          </div>

          <div className="form-group">
            <label>Normal Student Swap Deadline</label>
            <input
              type="date"
              className="form-control"
              value={formData.dates.normalSwapDeadline}
              onChange={(e) => handleDateChange('normalSwapDeadline', e.target.value)}
              required
            />
            <small style={{ color: 'var(--text-muted)', fontSize: '0.78rem' }}>
              Whole-schedule swaps are blocked after this date.
            </small>
          </div>
        </div>
      </form>
    </Modal>
  );
}
