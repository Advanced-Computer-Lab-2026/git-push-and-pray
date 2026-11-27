import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { assignStudent, getTemplate, listEligibleStudents } from '../../services/scheduleTemplateService';
import './ScheduleTemplates.css';
import PageHero from '../../components/common/PageHero';
import LoadingState from '../../components/common/LoadingState';

export default function AssignStudentsPage() {
  const { id } = useParams();
  const [template, setTemplate] = useState(null);
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState(null);
  const [assigningId, setAssigningId] = useState(null);

  async function loadStudents() {
    setStudents(await listEligibleStudents(id));
  }

  useEffect(() => {
    async function load() {
      try {
        setTemplate(await getTemplate(id));
        await loadStudents();
      } catch (error) {
        setMessage({ type: 'error', text: error.response?.data?.message || 'Could not load this group.' });
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [id]);

  async function handleAssign(student) {
    if (student.currentGroup && !window.confirm(`Move ${student.fullName} from group ${student.currentGroup.groupNumber} to group ${template.groupNumber}?`)) return;
    setMessage(null);
    setAssigningId(student._id);
    try {
      await assignStudent(id, student._id);
      setMessage({ type: 'success', text: `${student.fullName} is now in group ${template.groupNumber}.` });
      await loadStudents();
    } catch (error) {
      setMessage({ type: 'error', text: error.response?.data?.message || 'Could not assign the student.' });
    } finally {
      setAssigningId(null);
    }
  }

  if (loading) {
    return <section className="page template-page"><LoadingState as="p" className="hint" label="Loading eligible students" /></section>;
  }

  return (
    <section className="page template-page">
      <Link to="/catalogue/templates" className="back-link page-nav-control">← Back to templates</Link>
      <PageHero
        eyebrow="Schedule templates"
        title={template ? `Assign students: ${template.major} semester ${template.semester}, group ${template.groupNumber}` : 'Assign students'}
        subtitle="Move normal students onto this standard group schedule."
      />

      {message && <p className={`alert ${message.type}`}>{message.text}</p>}
      {template && !template.published && <p className="alert error">This template is a draft. Publish it before assigning students.</p>}
      {template && students.length === 0 && <p className="hint">No normal {template.major} semester {template.semester} students found.</p>}

      {template && students.length > 0 && (
        <table>
          <thead>
            <tr><th>Student ID</th><th>Name</th><th>Email</th><th>Current group</th><th></th></tr>
          </thead>
          <tbody>
            {students.map((student) => {
              const inThisGroup = student.currentGroup?._id === id;
              const inactive = student.accountStatus !== 'active';
              const label = inThisGroup ? 'In this group' : student.currentGroup ? 'Move here' : 'Assign';
              return (
                <tr key={student._id}>
                  <td>{student.studentId}</td>
                  <td>{student.fullName}</td>
                  <td>{student.email}</td>
                  <td>
                    {student.currentGroup ? `Group ${student.currentGroup.groupNumber}` : 'Not assigned'}{inactive && ' (inactive)'}
                    {student.currentGroup && <> · <Link to={`/schedules?student=${student._id}`} className="table-link">View schedule</Link></>}
                  </td>
                  <td>
                    <button type="button" className="btn-primary btn-small" disabled={!template.published || inThisGroup || inactive || assigningId !== null} onClick={() => handleAssign(student)}>
                      {assigningId === student._id ? 'Saving…' : label}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}
