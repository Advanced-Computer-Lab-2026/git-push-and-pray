import { useState } from 'react';
import Modal from '../common/Modal';

export default function StudentAccountActions({ student, onAccountStatusChange }) {
  const [updating, setUpdating] = useState(false);
  const [confirmingDeactivation, setConfirmingDeactivation] = useState(false);
  const [error, setError] = useState('');

  function closeConfirmation() {
    if (updating) return;
    setError('');
    setConfirmingDeactivation(false);
  }

  async function updateAccountStatus(nextStatus) {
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
  }

  const active = student.accountStatus === 'active';

  return (
    <div className="student-account-actions">
      {error && !confirmingDeactivation && <p role="alert">{error}</p>}
      <button type="button" className={active ? 'btn-danger' : 'btn-primary'} disabled={updating}
        onClick={() => {
          if (active) {
            setError('');
            setConfirmingDeactivation(true);
          } else {
            updateAccountStatus('active');
          }
        }}
      >
        {updating ? 'Updating…' : active ? 'Deactivate account' : 'Activate account'}
      </button>
      <Modal isOpen={confirmingDeactivation} onClose={closeConfirmation} role="alertdialog" title="Confirm account deactivation"
        footer={(
          <>
            <button type="button" className="btn-secondary" onClick={closeConfirmation} disabled={updating}>Cancel</button>
            <button type="button" className="btn-danger" onClick={() => updateAccountStatus('inactive')} disabled={updating}>
              {updating ? 'Updating…' : 'Confirm deactivation'}
            </button>
          </>
        )}
      >
        <p>Deactivate {student.fullName}&apos;s account?</p>
        {error && <p role="alert" className="modal-error">{error}</p>}
      </Modal>
    </div>
  );
}
