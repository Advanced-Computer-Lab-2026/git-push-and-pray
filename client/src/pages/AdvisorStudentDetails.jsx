import { useState, useEffect } from 'react';
import { useParams, Link, useNavigate, useLocation, useSearchParams } from 'react-router-dom';
import apiClient from '../services/apiClient';
import AdvisingOverview from '../components/advising/AdvisingOverview';
import PageHero from '../components/common/PageHero';
import LoadingState from '../components/common/LoadingState';
import ScheduleActivityHistoryPanel from '../components/students/ScheduleActivityHistoryPanel';
import StudentAccountActions from '../components/students/StudentAccountActions';
import { getStudentById, setStudentAccountStatus } from '../services/studentService';
import { getDraftCourseSelection } from '../services/mandatoryCourseSelectionService';
import './AdvisorStudents.css';

function ProfileField({ label, children, wide }) {
  return <div className={wide ? 'advisee-profile-wide' : undefined}><dt>{label}</dt><dd>{children ?? '—'}</dd></div>;
}

/**
 * Mirrors the server's Auto-Builder preconditions: a term exists, the draft schedule is still
 * editable (or not created yet), and there is at least one selected or mandatory course to place.
 */
export function canAutoBuild(selection) {
  if (!selection?.term?.id) return false;
  if (selection.schedule?.id && selection.schedule.editable === false) return false;
  const selected = selection.schedule?.selectedCourses?.length > 0;
  const mandatory = (selection.mandatoryCandidates || []).some((course) => !course.pendingRemoval);
  return selected || mandatory;
}

function useAutoBuildTarget(userId, enabled) {
  const [target, setTarget] = useState(null);
  useEffect(() => {
    setTarget(null);
    if (!enabled || !userId) return undefined;
    let active = true;
    getDraftCourseSelection(userId)
      .then((res) => {
        const selection = res?.data;
        if (active && canAutoBuild(selection)) setTarget({ termId: selection.term.id, termName: selection.term.name });
      })
      .catch(() => {}); // Not applicable (no draft data or no access): keep the button hidden.
    return () => { active = false; };
  }, [userId, enabled]);
  return target;
}

export default function AdvisorStudentDetails({
  directory = false,
  canViewRecords = !directory,
  canViewScheduleHistory = canViewRecords,
  canChangeAccountStatus = false,
}) {
  const { studentId } = useParams();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const listPath = directory ? '/students' : '/advisor/students';
  const backToList = `${listPath}${searchParams.toString() ? '?' + searchParams.toString() : ''}`;
  const [student, setStudent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const autoBuild = useAutoBuildTarget(student?.userId, canViewRecords);

  useEffect(() => {
    let active = true;
    const fetchDetails = async () => {
      setLoading(true);
      setError(null);
      try {
        const response = directory
          ? await getStudentById(studentId)
          : (await apiClient.get(`/advisor/students/${encodeURIComponent(studentId)}`)).data;
        if (!active) return;
        if (!response.data || (directory && response.data.studentType !== 'Advising Student')) {
          setError('Advising student details are unavailable.');
          return;
        }
        setStudent(response.data);
      } catch (err) {
        if (active) setError(err.response?.data?.message || 'Failed to fetch student details');
      } finally {
        if (active) setLoading(false);
      }
    };

    fetchDetails();
    return () => { active = false; };
  }, [directory, studentId]);

  async function updateAccountStatus(record, status) {
    const updated = await setStudentAccountStatus(record.id, status);
    setStudent(current => current?.id === updated.id ? { ...current, accountStatus: updated.accountStatus } : current);
  }

  const backButton = (
    <button type="button" className="page-back-link advisee-back" onClick={() => navigate(backToList)}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M19 12H5m6 6-6-6 6-6" />
      </svg>
      Back to students
    </button>
  );

  if (loading) {
    return (
      <div className="page advisee-profile">
        {backButton}
        <LoadingState label="Loading student details" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="page advisee-profile">
        {backButton}
        <div className="advisee-panel" role="alert">
          <h2>Student details unavailable</h2>
          <p>{error}</p>
        </div>
      </div>
    );
  }

  if (!student) return null;

  // Reqs 54-55: the records pages link back to these details (keeping the list's filters).
  const recordsState = {
    back: { to: `${location.pathname}${location.search}`, label: 'Back to student details' },
  };

  return (
    <div className="page page-stack advisee-profile">
      {backButton}
      <PageHero
        title={student.fullName}
        subtitle={`Student ID ${student.studentId}`}
        actions={autoBuild && (
          <Link
            to={`/auto-builder/${student.userId}?termId=${encodeURIComponent(autoBuild.termId)}`}
            state={recordsState}
            className="btn-primary"
            title={autoBuild.termName ? `Build a conflict-free schedule for ${autoBuild.termName}` : undefined}
          >
            Auto-build schedule
          </Link>
        )}
      />

      {canViewRecords && (student.userId || !directory) && <section className="advisee-panel advisee-workspace">
        <h2>Records and scheduling</h2>
        <nav aria-label="Records and scheduling">
          {student.userId && (
            <>
              <Link to={`/academic-history/${student.userId}`} state={recordsState} className="advisee-button">Academic history</Link>
              <Link to={`/transcript/${student.userId}`} state={recordsState} className="advisee-button">Transcript</Link>
              <Link to={`/roadmap/${student.userId}`} state={recordsState} className="advisee-button">Degree roadmap</Link>
              <Link to={`/draft-courses/${student.userId}`} state={recordsState} className="advisee-button">Draft courses</Link>
              <Link to={`/slot-management/${student.userId}`} className="advisee-button">Manage slots</Link>
              <Link to={`/schedule-validation/${student.userId}`} className="advisee-button">Validate schedule</Link>
              {!directory && <Link
                to={`/extra-hours/request/${encodeURIComponent(student.studentId || student._id)}`}
                state={recordsState}
                className="advisee-button"
              >
                Request extra hours
              </Link>}
            </>
          )}
          {!directory && <Link to={`/advising?studentId=${encodeURIComponent(student.studentId)}`} className="advisee-button">
            Scheduling preferences
          </Link>}
        </nav>
      </section>}

      <div className="advisee-profile-grid">
        <section className="advisee-panel">
          <h2>Student information</h2>
          <dl className="advisee-fields">
            <ProfileField label="Email" wide>{student.email}</ProfileField>
            <ProfileField label="Major">{student.major}</ProfileField>
            <ProfileField label="Faculty">{student.faculty}</ProfileField>
            <ProfileField label="Current semester">{student.currentSemester}</ProfileField>
            <ProfileField label="GPA">{student.gpa}</ProfileField>
            <ProfileField label="Academic standing">{student.academicStanding}</ProfileField>
            {!directory && <ProfileField label="Enrollment status">{student.enrollmentStatus}</ProfileField>}
            {directory && <ProfileField label="Account status">
              <span className={`student-account-status student-account-status-${student.accountStatus || 'unknown'}`}>
                {student.accountStatus || 'Unknown'}
              </span>
            </ProfileField>}
            {!directory && <ProfileField label="Pending request types" wide>
              {student.pendingRequestTypes?.length ? (
                <ul className="advisee-requests">
                  {student.pendingRequestTypes.map((type, index) => <li key={index}>{type}</li>)}
                </ul>
              ) : 'None'}
            </ProfileField>}
          </dl>
          {canChangeAccountStatus && <StudentAccountActions key={student.id} student={student} onAccountStatusChange={updateAccountStatus} />}
        </section>

        <section className="advisee-panel advisee-advising">
          <h2>Advising</h2>
          <dl className="advisee-fields">
            <ProfileField label="Advisor">
              {student.advisor?.fullName || student.advisorName || (typeof student.advisor === 'string' && student.advisor) || 'Unassigned'}
              {directory && student.advisorEmail && <small className="advisee-contact">{student.advisorEmail}</small>}
            </ProfileField>
            <ProfileField label="Last updated">
              {student.lastUpdatedAt ? new Date(student.lastUpdatedAt).toLocaleDateString('en-GB') : 'Not updated'}
            </ProfileField>
          </dl>
          {student.userId && <AdvisingOverview studentId={student.userId} />}
        </section>
      </div>
      {directory && canViewScheduleHistory && (student.studentId || student.userId) && (
        <div className="advisee-panel"><ScheduleActivityHistoryPanel studentId={student.studentId || student.userId} /></div>
      )}
    </div>
  );
}
