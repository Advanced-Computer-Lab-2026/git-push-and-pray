import React, { useState, useEffect } from 'react';
import { useParams, Link, useLocation, useSearchParams } from 'react-router-dom';
import apiClient from '../services/apiClient';

const Badge = ({ status }) => {
  const colors = {
    'Processed': '#dcfce7',
    'Draft': '#fef9c3',
    'Pending Approval': '#dbeafe',
    'Not Started': '#f3f4f6',
    'Ready for Student Review': '#fef3c7',
    'Reopened': '#fee2e2',
  };
  return (
    <span style={{
      padding: '2px 8px',
      borderRadius: '12px',
      fontSize: '0.85rem',
      backgroundColor: colors[status] || '#f3f4f6',
      border: '1px solid #ccc'
    }}>
      {status}
    </span>
  );
};

export default function AdvisorStudentDetails() {
  const { studentId } = useParams();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const backToList = `/advisor/students${searchParams.toString() ? '?' + searchParams.toString() : ''}`;
  const [student, setStudent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const fetchDetails = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await apiClient.get(`/advisor/students/${studentId}`);
        setStudent(res.data.data);
      } catch (err) {
        setError(err.response?.data?.message || 'Failed to fetch student details');
      } finally {
        setLoading(false);
      }
    };

    fetchDetails();
  }, [studentId]);

  if (loading) {
    return (
      <div style={{ padding: '2rem', textAlign: 'center' }}>
        <div style={{ height: '400px', background: '#eee', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          Loading student details...
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ padding: '2rem', textAlign: 'center' }}>
        <h2>Error</h2>
        <p>{error}</p>
        {/* Every error (not only "Student not found") offers a way back */}
        <Link to={backToList} style={{ color: '#0066cc' }}>Return to students list</Link>
      </div>
    );
  }

  if (!student) return null;

  // Reqs 54-55: the records pages link back to these details (keeping the list's filters).
  const recordsState = {
    back: { to: `${location.pathname}${location.search}`, label: 'Back to student details' },
  };

  return (
    <div style={{ padding: '2rem' }}>
      <div style={{ marginBottom: '2rem', display: 'flex', alignItems: 'center', gap: '1rem' }}>
        <Link
          to={backToList}
          style={{ color: '#0066cc', textDecoration: 'none', fontSize: '0.9rem' }}
        >
          ← Back to students
        </Link>
      </div>

      <header style={{ marginBottom: '2rem', borderBottom: '2px solid #eee', paddingBottom: '1rem' }}>
        <h1 style={{ margin: 0, fontSize: '1.8rem' }}>{student.fullName}</h1>
        <p style={{ margin: '0.5rem 0 0 0', color: '#666' }}>Student ID: {student.studentId}</p>
        {/* Reqs 54-56, 58: records available to Advisors for any advising student */}
        <nav style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', marginTop: '1rem' }} aria-label="Student records">
          {student.userId && (
            <>
              <Link to={`/academic-history/${student.userId}`} state={recordsState} className="btn-secondary">Academic history</Link>
              <Link to={`/transcript/${student.userId}`} state={recordsState} className="btn-secondary">Transcript</Link>
              <Link to={`/draft-courses/${student.userId}`} state={recordsState} className="btn-secondary">Draft courses</Link>
              <Link to={`/slot-management/${student.userId}`} className="btn-secondary">Manage slots</Link>
              <Link to={`/schedule-validation/${student.userId}`} className="btn-secondary">Validate schedule</Link>
              <Link
                to={`/extra-hours/request/${encodeURIComponent(student.studentId || student._id)}`}
                state={recordsState}
                className="btn-secondary"
              >
                Request extra hours
              </Link>
            </>
          )}
          <Link to={`/advising?studentId=${encodeURIComponent(student.studentId)}`} className="btn-secondary">
            Scheduling preferences
          </Link>
        </nav>
      </header>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '2rem' }}>
        {/* Student Information Section */}
        <section style={{ backgroundColor: '#f9f9f9', padding: '1.5rem', borderRadius: '8px', border: '1px solid #ddd' }}>
          <h2 style={{ marginTop: 0, fontSize: '1.2rem', borderBottom: '1px solid #ddd', paddingBottom: '0.5rem', marginBottom: '1rem' }}>
            Student Information
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', color: '#666' }}>Email</label>
              <div style={{ fontWeight: '500' }}>{student.email}</div>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', color: '#666' }}>Major</label>
              <div style={{ fontWeight: '500' }}>{student.major}</div>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', color: '#666' }}>Faculty</label>
              <div style={{ fontWeight: '500' }}>{student.faculty}</div>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', color: '#666' }}>Current Semester</label>
              <div style={{ fontWeight: '500' }}>{student.currentSemester}</div>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', color: '#666' }}>GPA</label>
              <div style={{ fontWeight: '500' }}>{student.gpa}</div>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', color: '#666' }}>Academic Standing</label>
              <div style={{ fontWeight: '500' }}>{student.academicStanding}</div>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', color: '#666' }}>Enrollment Status</label>
              <div style={{ fontWeight: '500' }}>{student.enrollmentStatus}</div>
            </div>
          </div>
        </section>

        {/* Advising Information Section */}
        <section style={{ backgroundColor: '#f9f9f9', padding: '1.5rem', borderRadius: '8px', border: '1px solid #ddd' }}>
          <h2 style={{ marginTop: 0, fontSize: '1.2rem', borderBottom: '1px solid #ddd', paddingBottom: '0.5rem', marginBottom: '1rem' }}>
            Advising Information
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', color: '#666' }}>Advisor</label>
              <div style={{ fontWeight: '500' }}>{student.advisor?.fullName || 'Unassigned'}</div>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', color: '#666' }}>Schedule Status</label>
              <div style={{ marginTop: '4px' }}><Badge status={student.scheduleStatus} /></div>
            </div>
            <div style={{ gridColumn: 'span 2' }}>
              <label style={{ display: 'block', fontSize: '0.8rem', color: '#666' }}>Advising Reason</label>
              <div style={{ fontWeight: '500' }}>{student.advisingReason || 'N/A'}</div>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', color: '#666' }}>Blocking Step</label>
              <div style={{ fontWeight: '500' }}>{student.blockingStep || 'None'}</div>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', color: '#666' }}>Last Updated</label>
              <div style={{ fontWeight: '500' }}>
                {student.lastUpdatedAt ? new Date(student.lastUpdatedAt).toLocaleDateString('en-GB') : 'Not updated'}
              </div>
            </div>
            <div style={{ gridColumn: 'span 2' }}>
              <label style={{ display: 'block', fontSize: '0.8rem', color: '#666' }}>Pending Request Types</label>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: '4px' }}>
                {student.pendingRequestTypes?.length > 0 ? (
                  student.pendingRequestTypes.map((type, idx) => (
                    <span key={idx} style={{
                      backgroundColor: '#eee',
                      padding: '2px 8px',
                      borderRadius: '4px',
                      fontSize: '0.8rem',
                      border: '1px solid #ccc'
                    }}>
                      {type}
                    </span>
                  ))
                ) : (
                  <span style={{ fontSize: '0.85rem', color: '#999' }}>None</span>
                )}
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
