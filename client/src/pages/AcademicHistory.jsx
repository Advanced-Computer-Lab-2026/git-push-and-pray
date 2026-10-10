// client/src/pages/AcademicHistoryPage.jsx
import { useEffect, useState } from 'react';
import { getAcademicHistory } from '../services/academicRecordsService';

export default function AcademicHistoryPage() {
  // Testing dropdowns. Real app: the logged-in user decides these.
  const [viewerId, setViewerId] = useState('6ac7de58425a7a55158e0f4e');
  const [studentId, setStudentId] = useState('6ac7de58425a7a55158e0f4e');

  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setError('');
    getAcademicHistory(studentId, viewerId)
      .then(setData)
      .catch((err) => {
        setData(null);
        setError(err.message);
      });
  }, [studentId, viewerId]);

  return (
    <div style={{ padding: '1.5rem' }}>
      <h2>Academic History (Req 54)</h2>

      <div style={{ display: 'flex', gap: '1rem', marginBottom: '1rem' }}>
        <label>
          Logged in as:{' '}
          <select value={viewerId} onChange={(e) => setViewerId(e.target.value)}>
            <option value="6ac7de58425a7a55158e0f4e">Student 64-15686</option>
            <option value="6ac7de58425a7a55158e0f50">Student 64-82255</option>
            <option value="6ac7de58425a7a55158e0f52">Student 64-12708</option>
            <option value="6ac7de58425a7a55158e0f4c">Advisor (coordinator)</option>
          </select>
        </label>

        <label>
          Viewing student:{' '}
          <select value={studentId} onChange={(e) => setStudentId(e.target.value)}>
            <option value="6ac7de58425a7a55158e0f4e">Student 64-15686</option>
            <option value="6ac7de58425a7a55158e0f50">Student 64-82255</option>
            <option value="6ac7de58425a7a55158e0f52">Student 64-12708</option>
          </select>
        </label>
      </div>

      {error && <p style={{ color: 'red' }}>{error}</p>}

      {data && (
        <>
          <p>
            <strong>Advisor:</strong> {data.advisor?.fullName || 'None'} &nbsp;|&nbsp;
            <strong>Major:</strong> {data.major} &nbsp;|&nbsp;
            <strong>GPA:</strong> {data.gpa} &nbsp;|&nbsp;
            <strong>Completed hours:</strong> {data.completedHours} &nbsp;|&nbsp;
            <strong>Current semester:</strong> {data.currentSemester}
          </p>

          <h3>Completed courses</h3>
          <Table rows={data.completed} showGrade />

          <h3>Current courses</h3>
          <Table rows={data.current} />

          <h3>Remaining courses</h3>
          <Table rows={data.remaining} showTerm={false} />
        </>
      )}
    </div>
  );
}

// Small table used for all three lists
function Table({ rows, showGrade = false, showTerm = true }) {
  if (!rows || rows.length === 0) return <p>None</p>;
  return (
    <table border="1" cellPadding="6" style={{ borderCollapse: 'collapse', marginBottom: '1rem' }}>
      <thead>
        <tr>
          <th>Code</th>
          <th>Name</th>
          <th>Credit hours</th>
          {showGrade && <th>Grade</th>}
          {showTerm && <th>Term</th>}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={`${r.code}-${r.term || ''}`}>
            <td>{r.code}</td>
            <td>{r.name}</td>
            <td>{r.creditHours}</td>
            {showGrade && <td>{r.grade}</td>}
            {showTerm && <td>{r.term}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  );
}