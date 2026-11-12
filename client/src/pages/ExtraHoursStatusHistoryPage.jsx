import ExtraHoursStatusHistorySection from '../components/advising/ExtraHoursStatusHistorySection';
import { useAuth } from '../context/AuthContext';
import { ROLES } from '../constants/roles';
import './ApprovedExtraHoursRequests.css';

// Req 95: Advising Student / Advisor / Coordinator views the status and decision history
// of an extra-hours request.
export default function ExtraHoursStatusHistoryPage() {
  const { user } = useAuth();
  const isStaff = user?.role === ROLES.ADVISOR || user?.role === ROLES.COORDINATOR;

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

      <ExtraHoursStatusHistorySection showStudentSearch={isStaff} />
    </section>
  );
}
