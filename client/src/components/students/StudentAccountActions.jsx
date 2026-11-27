import { useState } from 'react';

export default function StudentAccountActions({ student, onAccountStatusChange }) {
  const [updating, setUpdating] = useState(false);
  const [confirmingDeactivation, setConfirmingDeactivation] = useState(false);
  const [error, setError] = useState('');

  const updateAccountStatus = async (nextStatus) => {
    setUpdating(true);
    setError('');
    try {
      await onAccountStatusChange(student, nextStatus);
      setConfirmingDeactivation(false);
    } catch {
      setError('Unable to update account status.');
    } finally {
      setUpdating(false);
    }
  };

  return (
    <div className="student-account-actions">
      {error && <p role="alert">{error}</p>}
      {confirmingDeactivation ? (
        <div role="alertdialog" aria-label="Confirm account deactivation">
          <p>Deactivate {student.fullName}&apos;s account?</p>
          <button
            type="button"
            className="btn-danger"
            onClick={() => updateAccountStatus('inactive')}
            disabled={updating}
          >
            {updating ? 'Updating…' : 'Confirm deactivation'}
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => setConfirmingDeactivation(false)}
            disabled={updating}
          >
            Cancel
          </button>
        </div>
      ) : (
        <button
          type="button"
          className={student.accountStatus === 'active' ? 'btn-danger' : 'btn-primary'}
          onClick={() => student.accountStatus === 'active'
            ? setConfirmingDeactivation(true)
            : updateAccountStatus('active')}
          disabled={updating}
        >
          {updating ? 'Updating…' : student.accountStatus === 'active' ? 'Deactivate account' : 'Activate account'}
        </button>
      )}
    </div>
  );
}
