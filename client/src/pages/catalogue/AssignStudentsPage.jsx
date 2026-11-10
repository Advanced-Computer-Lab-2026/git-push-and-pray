import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import DataTable from '../../components/common/DataTable';
import ConfirmDialog from '../../components/common/ConfirmDialog';
import { EmptyState, LoadingSkeleton } from '../../components/common/States';
import { useToast } from '../../components/common/Toast';
import { assignStudent, getTemplate, listEligibleStudents } from '../../services/scheduleTemplateService';
import './ScheduleTemplates.css';

export default function AssignStudentsPage() {
  const { id } = useParams();
  const [template, setTemplate] = useState(null);
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState(null);
  const [assigningId, setAssigningId] = useState(null);
  const [moving, setMoving] = useState(null); // student awaiting confirmation to move groups
  const { notify } = useToast();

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

  // Moving a student out of another group asks first; a first assignment is one click.
  function handleAssign(student) {
    if (student.currentGroup) {
      setMoving(student);
      return;
    }
    performAssign(student);
  }

  async function performAssign(student) {
    setMoving(null);
    setMessage(null);
    setAssigningId(student._id);
    try {
      await assignStudent(id, student._id);
      notify(`${student.fullName} is now in group ${template.groupNumber}.`);
      await loadStudents();
    } catch (error) {
      setMessage({ type: 'error', text: error.response?.data?.message || 'Could not assign the student.' });
    } finally {
      setAssigningId(null);
    }
  }

  if (loading) {
    return <section className="page template-page"><LoadingSkeleton lines={5} label="Loading group" /></section>;
  }

  return (
    <section className="page template-page">
      <Link to="/catalogue/templates" className="back-link">← Back to templates</Link>
      <h1>{template ? `Assign students: ${template.major} semester ${template.semester}, group ${template.groupNumber}` : 'Assign students'}</h1>

      {message && <p className={`alert ${message.type}`}>{message.text}</p>}
      {template && !template.published && <p className="alert error">This template is a draft. Publish it before assigning students.</p>}
      {template && students.length === 0 && (
        <EmptyState title="No students found" description={`No normal ${template.major} semester ${template.semester} students found.`} />
      )}

      {template && students.length > 0 && (
        <DataTable
          caption="Students eligible for this group"
          rows={students}
          getRowKey={(student) => student._id}
          pageSize={15}
          columns={[
            { key: 'studentId', header: 'Student ID' },
            { key: 'fullName', header: 'Name' },
            { key: 'email', header: 'Email' },
            {
              key: 'current',
              header: 'Current group',
              render: (student) => (
                <>
                  {student.currentGroup ? `Group ${student.currentGroup.groupNumber}` : 'Not assigned'}
                  {student.accountStatus !== 'active' && ' (inactive)'}
                  {student.currentGroup && <> · <Link to={`/schedules?student=${student._id}`} className="table-link">View schedule</Link></>}
                </>
              ),
            },
            {
              key: 'action',
              header: 'Action',
              render: (student) => {
                const inThisGroup = student.currentGroup?._id === id;
                const inactive = student.accountStatus !== 'active';
                const label = inThisGroup ? 'In this group' : student.currentGroup ? 'Move here' : 'Assign';
                return (
                  <button type="button" className="btn-primary btn-sm" disabled={!template.published || inThisGroup || inactive || assigningId !== null} onClick={() => handleAssign(student)}>
                    {assigningId === student._id ? 'Saving…' : label}
                  </button>
                );
              },
            },
          ]}
        />
      )}

      <ConfirmDialog
        isOpen={Boolean(moving)}
        title="Move student?"
        destructive={false}
        confirmLabel="Move student"
        onCancel={() => setMoving(null)}
        onConfirm={() => performAssign(moving)}
        message={moving ? `Move ${moving.fullName} from group ${moving.currentGroup.groupNumber} to group ${template?.groupNumber}?` : ''}
      />
    </section>
  );
}
