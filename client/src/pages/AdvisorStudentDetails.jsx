import React, { useState, useEffect } from 'react';
import { useParams, Link, useLocation, useSearchParams } from 'react-router-dom';
import apiClient from '../services/apiClient';
import AdvisingOverview from '../components/advising/AdvisingOverview';
import PageHero from '../components/common/PageHero';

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
        <div style={{ height: '400px', background: '#e4e7eb', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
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
        <Link to={backToList} style={{ color: '#111418' }}>Return to students list</Link>
      </div>
    );
  }

  if (!student) return null;

  // Reqs 54-55: the records pages link back to these details (keeping the list's filters).
  const recordsState = {
    back: { to: `${location.pathname}${location.search}`, label: 'Back to student details' },
  };

  return (
    <div className="page page-stack">
      <Link to={backToList} className="page-back-link">
        ← Back to students
      </Link>

      <PageHero title={student.fullName} subtitle={`Student ID: ${student.studentId}`}>
        {/* Reqs 54-56, 58: records available to Advisors for any advising student */}
        <nav className="page-hero-links" aria-label="Student records">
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
      </PageHero>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', gap: '2rem' }}>
        {/* Student Information Section */}
        <section style={{ backgroundColor: '#f7f8f9', padding: '1.5rem', borderRadius: '8px', border: '1px solid #d9dde2' }}>
          <h2 style={{ marginTop: 0, fontSize: '1.2rem', borderBottom: '1px solid #d9dde2', paddingBottom: '0.5rem', marginBottom: '1rem' }}>
            Student Information
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', overflowWrap: 'anywhere', gap: '1rem' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', color: '#5a616b' }}>Email</label>
              <div style={{ fontWeight: '500' }}>{student.email}</div>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', color: '#5a616b' }}>Major</label>
              <div style={{ fontWeight: '500' }}>{student.major}</div>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', color: '#5a616b' }}>Faculty</label>
              <div style={{ fontWeight: '500' }}>{student.faculty}</div>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', color: '#5a616b' }}>Current Semester</label>
              <div style={{ fontWeight: '500' }}>{student.currentSemester}</div>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', color: '#5a616b' }}>GPA</label>
              <div style={{ fontWeight: '500' }}>{student.gpa}</div>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', color: '#5a616b' }}>Academic Standing</label>
              <div style={{ fontWeight: '500' }}>{student.academicStanding}</div>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', color: '#5a616b' }}>Enrollment Status</label>
              <div style={{ fontWeight: '500' }}>{student.enrollmentStatus}</div>
            </div>
          </div>
        </section>

        {/* Advising Information Section */}
        <section style={{ backgroundColor: '#f7f8f9', padding: '1.5rem', borderRadius: '8px', border: '1px solid #d9dde2' }}>
          <h2 style={{ marginTop: 0, fontSize: '1.2rem', borderBottom: '1px solid #d9dde2', paddingBottom: '0.5rem', marginBottom: '1rem' }}>
            Advising Information
          </h2>
          {student.userId && <AdvisingOverview studentId={student.userId} />}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', overflowWrap: 'anywhere', gap: '1rem' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', color: '#5a616b' }}>Advisor</label>
              <div style={{ fontWeight: '500' }}>{student.advisor?.fullName || 'Unassigned'}</div>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', color: '#5a616b' }}>Last Updated</label>
              <div style={{ fontWeight: '500' }}>
                {student.lastUpdatedAt ? new Date(student.lastUpdatedAt).toLocaleDateString('en-GB') : 'Not updated'}
              </div>
            </div>
            <div style={{ gridColumn: 'span 2' }}>
              <label style={{ display: 'block', fontSize: '0.8rem', color: '#5a616b' }}>Pending Request Types</label>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: '4px' }}>
                {student.pendingRequestTypes?.length > 0 ? (
                  student.pendingRequestTypes.map((type, idx) => (
                    <span key={idx} style={{
                      backgroundColor: '#e4e7eb',
                      padding: '2px 8px',
                      borderRadius: '4px',
                      fontSize: '0.8rem',
                      border: '1px solid #d9dde2'
                    }}>
                      {type}
                    </span>
                  ))
                ) : (
                  <span style={{ fontSize: '0.85rem', color: '#7c838d' }}>None</span>
                )}
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
