import { useState } from 'react';
import { Link } from 'react-router-dom';
import ExtraHoursStatusHistorySection from '../components/advising/ExtraHoursStatusHistorySection';
import ExtraHoursWithdrawPanel from '../components/advising/ExtraHoursWithdrawPanel';
import ExtraHoursReversalPanel from '../components/advising/ExtraHoursReversalPanel';
import { useAuth } from '../context/AuthContext';
import { ROLES } from '../constants/roles';
import './ApprovedExtraHoursRequests.css';

// Req 95: Advising Student / Advisor / Coordinator views the status and decision history
// of an extra-hours request.
// Req 96: Advisor withdraws an extra-hours request before Coordinator approval.
// Req 102: Coordinator / Administrator refunds a paid extra-hours charge or cancels an unpaid deferred charge.
export default function ExtraHoursStatusHistoryPage() {
  const { user } = useAuth();
  const [historyRefresh, setHistoryRefresh] = useState(0);
  const isAdvisor = user?.role === ROLES.ADVISOR;
  const isCoordinator = user?.role === ROLES.COORDINATOR;
  const isAdmin = user?.role === ROLES.ADMINISTRATOR;
  const isStaff = isAdvisor || isCoordinator;

  return (
    <section className="ehr-page">
      <header className="page-header-container">
        <div className="page-title-group">
          <p className="eyebrow">Advising</p>
          <h1>Extra-Hours Status &amp; Decision History</h1>
          <p className="page-subtitle">
            Track the Coordinator decision and settlement status across extra-hours requests (Awaiting Payment Choice,
            Paid, Deferred to Next Installment, Failed, Cancelled, or Refunded).
          </p>
        </div>
      </header>

      {isAdvisor && (
        <>
          <div style={{ marginBottom: '1.25rem', display: 'flex', justifyContent: 'flex-end' }}>
            <Link to="/extra-hours/request" className="btn-primary" style={{ textDecoration: 'none' }}>
              + Request Extra Hours
            </Link>
          </div>
          <ExtraHoursWithdrawPanel onWithdrawn={() => setHistoryRefresh((n) => n + 1)} />
        </>
      )}

      {isCoordinator && (
        <div style={{ marginBottom: '1.25rem', display: 'flex', justifyContent: 'flex-end' }}>
          <Link to="/coordinator/extra-hours" className="btn-primary" style={{ textDecoration: 'none' }}>
            ← Review Extra-Hours Requests (Reqs 84–87)
          </Link>
        </div>
      )}

      {(isCoordinator || isAdmin) && (
        <ExtraHoursReversalPanel onReversed={() => setHistoryRefresh((n) => n + 1)} />
      )}

      {!isAdmin && (
        <ExtraHoursStatusHistorySection
          showStudentSearch={isStaff}
          refreshTrigger={historyRefresh}
        />
      )}
    </section>
  );
}
