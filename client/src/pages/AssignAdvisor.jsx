import { useCallback, useEffect, useRef, useState } from 'react';
import LoadingState from '../components/common/LoadingState';
import { listAdvisors } from '../services/advisorService';
import { assignAdvisor, listStudents } from '../services/studentService';
import { AdvisorWorkspace, Directory } from './AdvisorManagement';
import PersonPicker, { advisorOption, matchesPerson } from './PersonPicker';

const statuses = [['all', 'All statuses'], ['unassigned', 'Unassigned'], ['assigned', 'Assigned']];
const apiMessage = (error, fallback) => error?.response?.data?.message || error?.message || fallback;
const advisorName = student => student.assignedAdvisor?.fullName || student.advisor || (student.advisorId ? 'Assigned' : 'Unassigned');
const studentOption = student => ({
  id: student.id,
  label: student.fullName || student.studentId,
  detail: [student.studentId, student.email].filter(Boolean).join(' · '),
  searchText: [student.fullName, student.studentId, student.email].filter(Boolean).join(' ').toLocaleLowerCase(),
});

export default function AssignAdvisor() {
  const advisorInput = useRef(null);
  const [students, setStudents] = useState([]);
  const [advisors, setAdvisors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [dataError, setDataError] = useState('');
  const [studentId, setStudentId] = useState('');
  const [advisorId, setAdvisorId] = useState('');
  const [studentQuery, setStudentQuery] = useState('');
  const [advisorQuery, setAdvisorQuery] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [success, setSuccess] = useState('');
  const [status, setStatus] = useState('all');
  const student = students.find(entry => entry.id === studentId || entry.studentId === studentId);
  const advisor = advisors.find(entry => entry._id === advisorId || entry.email === advisorId);
  const alreadyAssigned = Boolean(student?.advisorId && advisor && String(student.advisorId) === String(advisor._id));
  const reassigning = Boolean(student?.advisorId && advisor && !alreadyAssigned);

  const refresh = useCallback(async () => {
    setLoading(true);
    setDataError('');
    try {
      const [studentResponse, advisorResponse] = await Promise.all([
        listStudents({ studentType: 'advising-student' }),
        listAdvisors(),
      ]);
      setStudents((studentResponse?.data || []).filter(entry => entry.studentType === 'Advising Student'));
      setAdvisors((advisorResponse?.data || []).filter(entry =>
        (entry.advisingStatus || 'active') === 'active' && entry.accountStatus !== 'inactive'));
    } catch (error) {
      setDataError(apiMessage(error, 'Could not load students or advisors.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  function resetFeedback() {
    setConfirmed(false);
    setSubmitError('');
    setSuccess('');
  }

  function selectStudent(id) {
    setStudentId(id);
    setStudentQuery('');
    setAdvisorId('');
    setAdvisorQuery('');
    resetFeedback();
  }

  const matchesStatus = entry => status === 'all' || Boolean(entry.advisorId) === (status === 'assigned');

  function matchesStudent(entry, term) {
    return matchesStatus(entry) && matchesPerson(studentOption(entry), term);
  }

  async function submit(event) {
    event.preventDefault();
    if (!student || !advisor || !confirmed || alreadyAssigned || submitting || loading) return;
    setSubmitting(true);
    resetFeedback();
    try {
      await assignAdvisor(student.id, { advisorId: advisor._id, advisorEmail: advisor.email });
      const name = student.fullName || student.studentId;
      setSuccess(`${name} was ${reassigning ? 'reassigned' : 'assigned'} to ${advisor.fullName || advisor.email}.`);
      setAdvisorId('');
      setStudentId(student.id);
      await refresh();
    } catch (error) {
      setConfirmed(true);
      setSubmitError(apiMessage(error, 'Could not assign this advisor.'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AdvisorWorkspace task="assign">
      <section className="am-surface am-task" aria-labelledby="am-task-title">
        <div className="am-task-heading">
          <h2 id="am-task-title">Assign an advisor</h2>
        </div>
        <form className="am-task-form am-assignment-form" onSubmit={submit}>
          <div className="am-assignment-fields">
            <PersonPicker id="student-select" label="Student" placeholder="Name, ID or email"
              options={students.filter(matchesStatus).map(studentOption)} selected={student && studentOption(student)}
              inputValue={studentQuery} disabled={submitting || loading} onSelect={option => selectStudent(option.id)}
              onQueryChange={query => { selectStudent(''); setStudentQuery(query); }} />
            <PersonPicker id="advisor-select" inputRef={advisorInput} label="Advisor" placeholder="Name or email"
              options={advisors.map(advisorOption)} selected={advisor && advisorOption(advisor)}
              inputValue={advisorQuery} disabled={!student || submitting || loading}
              onSelect={option => { setAdvisorId(option.id); setAdvisorQuery(''); resetFeedback(); }}
              onQueryChange={query => { setAdvisorId(''); setAdvisorQuery(query); resetFeedback(); }} />
          </div>

          {loading && students.length === 0 && <LoadingState as="p" compact label="Loading students and advisors" />}
          {student && (
            <div className="am-review am-assignment-review">
              <div className="am-person">
                <strong>{student.fullName || student.studentId}</strong>
                <span>{[student.studentId, student.major, student.currentSemester != null && `Semester ${student.currentSemester}`].filter(Boolean).join(' · ')}</span>
                {student.email && <span>{student.email}</span>}
              </div>
              <div className="am-person">
                <strong>Current advisor</strong>
                <span>{advisorName(student)}</span>
                {student.assignedAdvisor?.email && <span>{student.assignedAdvisor.email}</span>}
              </div>
              {advisor && (
                <div className="am-assignment-confirm">
                  {alreadyAssigned ? <p role="status">This advisor is already assigned to the student.</p> : (
                    <>
                      {reassigning && <p>The current advisor will be replaced. The change will appear in the student’s advising history.</p>}
                      <label className="am-check">
                        <input type="checkbox" checked={confirmed} disabled={submitting}
                          onChange={event => setConfirmed(event.target.checked)} />
                        <span>Confirm {reassigning ? 'reassignment' : 'assignment'} to <strong>{advisor.fullName || advisor.email}</strong></span>
                      </label>
                    </>
                  )}
                </div>
              )}
            </div>
          )}
          <div className="am-task-actions">
            <button type="submit" id="submit-assign-advisor" className="am-button am-primary"
              disabled={!student || !advisor || !confirmed || alreadyAssigned || submitting || loading}>
              {submitting ? 'Saving…' : reassigning ? 'Reassign Advisor' : 'Assign Advisor'}
            </button>
            {(student || advisor) && <button type="button" className="am-button" disabled={submitting}
              onClick={() => selectStudent('')}>Clear selection</button>}
          </div>
          {submitError && <p role="alert" className="am-error">{submitError}</p>}
          {success && <p role="status" className="am-success">{success}</p>}
        </form>
      </section>

      <Directory key={studentQuery} title="Advising students" entries={students}
        matches={matchesStudent} externalQuery={studentQuery}
        statusFilter={{ value: status, options: statuses, onChange: setStatus }}
        loading={loading} error={dataError} onRefresh={refresh} refreshDisabled={submitting}>
        {rows => (
          <table className="am-student-table" role="table" aria-label="Advising students and their current advisors">
            <thead role="rowgroup">
              <tr role="row"><th scope="col" role="columnheader">Student</th><th scope="col" role="columnheader">Student ID</th><th scope="col" role="columnheader">Current advisor</th>
                <th scope="col" role="columnheader">Major</th><th scope="col" role="columnheader">Semester</th><th scope="col" role="columnheader"><span className="am-sr-only">Action</span></th></tr>
            </thead>
            <tbody role="rowgroup">
              {rows.map(entry => (
                <tr role="row" key={entry.id} className={entry.id === studentId ? 'am-selected' : undefined}>
                  <td role="cell" className="am-student-name"><div className="am-person"><strong>{entry.fullName || 'Unnamed student'}</strong><span>{entry.email}</span></div></td>
                  <td role="cell" className="am-student-id">{entry.studentId}</td>
                  <td role="cell" className="am-current-advisor"><span className="am-narrow-label" aria-hidden="true">Advisor </span>{advisorName(entry)}</td>
                  <td role="cell" className="am-student-major"><span className="am-narrow-label" aria-hidden="true">Major </span>{entry.major || '—'}</td>
                  <td role="cell" className="am-student-semester"><span className="am-narrow-label" aria-hidden="true">Semester </span>{entry.currentSemester ?? '—'}</td>
                  <td role="cell" className="am-student-action"><button type="button" className="am-button am-row-button" disabled={submitting || loading}
                    aria-label={`${entry.advisorId ? 'Reassign' : 'Assign'} ${entry.fullName || entry.studentId}`}
                    onClick={() => { selectStudent(entry.id); advisorInput.current?.scrollIntoView({ block: 'center' });
                      requestAnimationFrame(() => advisorInput.current?.focus({ preventScroll: true })); }}>
                    {entry.advisorId ? 'Reassign' : 'Assign'}
                  </button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Directory>
    </AdvisorWorkspace>
  );
}
