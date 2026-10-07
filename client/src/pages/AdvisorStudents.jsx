import React, { useState, useEffect } from 'react';
import { apiClient } from '../services/apiClient';
import { useAuth } from '../context/AuthContext';

const Badge = ({ status }) => {
  const colors = {
    'Processed': '#dcfce7',
    'Draft': '#fef9c3',
    'Pending Approval': '#dbeafe',
    'Not Started': '#f3f4f6',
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

export default function AdvisorStudents() {
  const [data, setData] = useState({ students: [], pagination: {} });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [page, setPage] = useState(1);

  const fetchStudents = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.get(`/advisor/students?page=${page}&limit=10`);
      setData(res.data.data);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to fetch students');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStudents();
  }, [page]);

  if (loading) {
    return (
      <div aria-live="polite">
        <h2>Advising Students</h2>
        <div style={{ height: '400px', background: '#eee' }}>Loading...</div>
      </div>
    );
  }

  if (error) {
    return (
      <div aria-live="assertive">
        <h2>Error</h2>
        <p>{error}</p>
        <button onClick={fetchStudents}>Retry</button>
      </div>
    );
  }

  return (
    <div style={{ padding: '2rem' }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
        <h1>Advising Students ({data.pagination.total})</h1>
      </header>

      {data.students.length === 0 ? (
        <p>No students found.</p>
      ) : (
        <>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
              <thead>
                <tr style={{ borderBottom: '2px solid #ddd' }}>
                  <th style={{ padding: '10px' }}>Student ID</th>
                  <th style={{ padding: '10px' }}>Name</th>
                  <th style={{ padding: '10px' }}>Assigned Advisor</th>
                  <th style={{ padding: '10px' }}>Workflow Status</th>
                  <th style={{ padding: '10px' }}>Blocking Step</th>
                  <th style={{ padding: '10px' }}>Last Updated</th>
                </tr>
              </thead>
              <tbody>
                {data.students.map(student => (
                  <tr key={student.studentId} style={{ borderBottom: '1px solid #eee' }}>
                    <td style={{ padding: '10px' }}>{student.studentId}</td>
                    <td style={{ padding: '10px' }}>{student.fullName}</td>
                    <td style={{ padding: '10px' }}>{student.advisor?.fullName || 'Unassigned'}</td>
                    <td style={{ padding: '10px' }}><Badge status={student.workflowStatus} /></td>
                    <td style={{ padding: '10px' }}>{student.blockingStep}</td>
                    <td style={{ padding: '10px' }}>{new Date(student.lastUpdatedAt).toLocaleDateString('en-GB')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div style={{ marginTop: '1rem', display: 'flex', alignItems: 'center', gap: '1rem' }}>
            <button disabled={page === 1} onClick={() => setPage(p => p - 1)}>Previous</button>
            <span>Page {page} of {data.pagination.totalPages}</span>
            <button disabled={page >= data.pagination.totalPages} onClick={() => setPage(p => p + 1)}>Next</button>
          </div>
        </>
      )}
    </div>
  );
}
