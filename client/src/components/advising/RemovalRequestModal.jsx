import { useState } from 'react';
import Modal from '../common/Modal';
import { createRemovalRequest } from '../../services/mandatoryRemovalService';
import './RemovalRequestModal.css';

// Req 64: form to request the removal of a mandatory course (category + required reason).
const REASON_MAX = 1000;
const CATEGORIES = [
  {
    value: 'makeup_eligibility',
    label: 'Incorrect mandatory designation',
    help: 'The course is mandatory by mistake because of first- or second-makeup eligibility.',
  },
  {
    value: 'deferral',
    label: 'Deferral',
    help: 'The student completed more than 157 hours, or would take restricted CS/Math/Physics courses in the same term.',
  },
];

export default function RemovalRequestModal({ studentId, course, onClose, onSubmitted }) {
  const [category, setCategory] = useState('makeup_eligibility');
  const [makeupType, setMakeupType] = useState('first-makeup');
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    const text = reason.trim();
    if (!text) {
      setReasonError('A reason is required.');
      return;
    }
    setReasonError('');
    setError('');
    setSubmitting(true);
    try {
      const payload = { courseId: course._id, category, reason: text };
      if (category === 'makeup_eligibility') payload.makeupType = makeupType;
      const response = await createRemovalRequest(studentId, payload);
      onSubmitted(response.data);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not submit the removal request. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={() => !submitting && onClose()}
      title={`Request removal of ${course.code}`}
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </button>
          <button type="submit" form="removal-request-form" className="btn-primary" disabled={submitting}>
            {submitting ? 'Submitting…' : 'Submit request'}
          </button>
        </>
      }
    >
      <form id="removal-request-form" className="removal-form" onSubmit={submit} noValidate>
        <fieldset className="removal-categories" disabled={submitting}>
          <legend>Category</legend>
          {CATEGORIES.map((item) => (
            <label key={item.value} className="removal-category">
              <input
                type="radio"
                name="category"
                value={item.value}
                checked={category === item.value}
                onChange={() => setCategory(item.value)}
              />
              <span>
                <strong>{item.label}</strong>
                <small>{item.help}</small>
              </span>
            </label>
          ))}
        </fieldset>

        {category === 'makeup_eligibility' && (
          <div className="form-group">
            <label htmlFor="removal-makeup-type">Makeup exam</label>
            <select
              id="removal-makeup-type"
              className="form-control"
              value={makeupType}
              disabled={submitting}
              onChange={(event) => setMakeupType(event.target.value)}
            >
              <option value="first-makeup">First makeup</option>
              <option value="second-makeup">Second makeup</option>
            </select>
          </div>
        )}

        <div className="form-group">
          <label htmlFor="removal-reason">Reason (required)</label>
          <textarea
            id="removal-reason"
            className="form-control"
            rows={4}
            value={reason}
            maxLength={REASON_MAX}
            required
            aria-required="true"
            aria-invalid={Boolean(reasonError)}
            aria-describedby={reasonError ? 'removal-reason-error' : undefined}
            disabled={submitting}
            onChange={(event) => setReason(event.target.value)}
          />
          {reasonError && (
            <p id="removal-reason-error" role="alert" className="removal-error">
              {reasonError}
            </p>
          )}
        </div>

        {error && (
          <p role="alert" className="removal-error removal-error-box">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}
