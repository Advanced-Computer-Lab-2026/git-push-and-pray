import { useEffect, useMemo, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { ROLES } from '../constants/roles';
import { apiClient } from '../services/apiClient';

const DEFAULT_FILTERS = {
  studentType: 'all',
  assignedAdvisor: 'all',
  major: 'all',
  currentSemester: 'all',
  academicStanding: 'all',
  workflowStatus: 'all',
  blockingStep: 'all',
  accountStatus: 'all',
};

export default function StudentDirectoryPage() {
  const [currentUser] = useState(() => {
    try {
      const session = localStorage.getItem('guc-session');
      return session ? JSON.parse(session).user : null;
    } catch {
      return null;
    }
  });
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [students, setStudents] = useState([]);
  const [selectedStudent, setSelectedStudent] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const isAuthorized = currentUser && [ROLES.COORDINATOR, ROLES.ADMINISTRATOR].includes(currentUser.role);

  const filterOptions = useMemo(() => {
    const majors = [...new Set(students.map((student) => student.major).filter(Boolean))];
    const advisors = [...new Set(students.map((student) => student.assignedAdvisor).filter(Boolean))];
    const statuses = [...new Set(students.map((student) => student.workflowStatus).filter(Boolean))];
    const blockingSteps = [...new Set(students.map((student) => student.blockingStep).filter(Boolean))];
    return { majors, advisors, statuses, blockingSteps };
  }, [students]);

  useEffect(() => {
    if (!isAuthorized) {
      return;
    }

    async function fetchStudents() {
      setLoading(true);
      setError('');
      try {
        const params = {};
        if (search.trim()) params.search = search.trim();
        Object.entries(filters).forEach(([key, value]) => {
          if (value && value !== 'all') {
            params[key] = value;
          }
        });

        const response = await apiClient.get('/students', { params });
        const results = response.data?.data?.items || [];
        setStudents(results);
        if (!selectedStudent && results[0]) {
          setSelectedStudent(results[0]);
        }
      } catch (fetchError) {
        setError(fetchError.response?.data?.message || 'Failed to load the student directory.');
      } finally {
        setLoading(false);
      }
    }

    fetchStudents();
  }, [search, filters, isAuthorized, selectedStudent]);

  if (!isAuthorized) {
    return <Navigate to="/dashboard" replace />;
  }

  const handleAccountToggle = async (student) => {
    const action = student.accountStatus === 'active' ? 'deactivate' : 'activate';
    const confirmed = window.confirm(
      action === 'deactivate'
        ? 'Are you sure you want to deactivate this account? The user will no longer be able to log in, but their academic, scheduling, and audit history will be preserved.'
        : 'Are you sure you want to activate this account?'
    );

    if (!confirmed) {
      return;
    }

    try {
      setNotice('');
      await apiClient.patch(`/users/${student.userId}/account-status`, {
        accountStatus: action === 'deactivate' ? 'inactive' : 'active',
      });
      setNotice(`Account ${action}d successfully.`);
      const nextStudents = students.map((entry) =>
        entry.userId === student.userId
          ? { ...entry, accountStatus: action === 'deactivate' ? 'inactive' : 'active' }
          : entry
      );
      setStudents(nextStudents);
      setSelectedStudent((current) => (current && current.userId === student.userId ? { ...current, accountStatus: action === 'deactivate' ? 'inactive' : 'active' } : current));
    } catch (toggleError) {
      setError(toggleError.response?.data?.message || 'Unable to update the account status.');
    }
  };

  const handleResetFilters = () => {
    setFilters(DEFAULT_FILTERS);
    setSearch('');
  };

  const visibleStudent = selectedStudent || students[0] || null;

  return (
    <div className="students-page">
      <div className="page-header-container">
        <div className="page-title-group">
          <h1>Student Directory</h1>
          <p className="page-subtitle">Search, filter, and review workflow status for GUC students.</p>
        </div>
      </div>

      <section className="panel">
        <div className="search-row">
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search by student ID, full name, or GUC email"
            aria-label="Search students"
          />
          <button type="button" className="btn-secondary" onClick={handleResetFilters}>
            Clear filters
          </button>
        </div>

        <div className="filter-grid">
          <label>
            Student type
            <select value={filters.studentType} onChange={(event) => setFilters((prev) => ({ ...prev, studentType: event.target.value }))}>
              <option value="all">All</option>
              <option value="normal-student">Normal Student</option>
              <option value="advising-student">Advising Student</option>
            </select>
          </label>

          <label>
            Assigned Advisor
            <select value={filters.assignedAdvisor} onChange={(event) => setFilters((prev) => ({ ...prev, assignedAdvisor: event.target.value }))}>
              <option value="all">All</option>
              {filterOptions.advisors.map((advisor) => (
                <option key={advisor} value={advisor}>{advisor}</option>
              ))}
            </select>
          </label>

          <label>
            Major
            <select value={filters.major} onChange={(event) => setFilters((prev) => ({ ...prev, major: event.target.value }))}>
              <option value="all">All</option>
              {filterOptions.majors.map((major) => (
                <option key={major} value={major}>{major}</option>
              ))}
            </select>
          </label>

          <label>
            Current semester
            <select value={filters.currentSemester} onChange={(event) => setFilters((prev) => ({ ...prev, currentSemester: event.target.value }))}>
              <option value="all">All</option>
              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((semester) => (
                <option key={semester} value={semester}>{semester}</option>
              ))}
            </select>
          </label>

          <label>
            Academic standing
            <select value={filters.academicStanding} onChange={(event) => setFilters((prev) => ({ ...prev, academicStanding: event.target.value }))}>
              <option value="all">All</option>
              <option value="Good">Good</option>
              <option value="Probation">Probation</option>
              <option value="Warning">Warning</option>
            </select>
          </label>

          <label>
            Workflow status
            <select value={filters.workflowStatus} onChange={(event) => setFilters((prev) => ({ ...prev, workflowStatus: event.target.value }))}>
              <option value="all">All</option>
              {filterOptions.statuses.map((status) => (
                <option key={status} value={status}>{status}</option>
              ))}
            </select>
          </label>

          <label>
            Blocking step
            <select value={filters.blockingStep} onChange={(event) => setFilters((prev) => ({ ...prev, blockingStep: event.target.value }))}>
              <option value="all">All</option>
              {filterOptions.blockingSteps.map((step) => (
                <option key={step} value={step}>{step}</option>
              ))}
            </select>
          </label>

          <label>
            Account status
            <select value={filters.accountStatus} onChange={(event) => setFilters((prev) => ({ ...prev, accountStatus: event.target.value }))}>
              <option value="all">All</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </label>
        </div>
      </section>

      {error && <div className="alert error">{error}</div>}
      {notice && <div className="alert success">{notice}</div>}

      <section className="directory-layout">
        <div className="results-table-wrap">
          {loading ? (
            <div className="empty-state">Loading students…</div>
          ) : students.length === 0 ? (
            <div className="empty-state">No students match the current search or filter criteria.</div>
          ) : (
            <table className="directory-table">
              <thead>
                <tr>
                  <th>Full name</th>
                  <th>Student ID</th>
                  <th>Student type</th>
                  <th>Major</th>
                  <th>Semester</th>
                  <th>Advisor</th>
                  <th>Status</th>
                  <th>Account</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {students.map((student) => (
                  <tr key={student.userId || student._id} className={visibleStudent?.userId === student.userId ? 'selected-row' : ''}>
                    <td>{student.fullName}</td>
                    <td>{student.studentId}</td>
                    <td>{student.studentType}</td>
                    <td>{student.major}</td>
                    <td>{student.currentSemester}</td>
                    <td>{student.assignedAdvisor}</td>
                    <td>{student.workflowStatus}</td>
                    <td>{student.accountStatus}</td>
                    <td>
                      <button type="button" className="btn-secondary btn-sm" onClick={() => setSelectedStudent(student)}>
                        View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {visibleStudent && (
          <aside className="student-detail-card">
            <h2>{visibleStudent.fullName}</h2>
            <dl>
              <div><dt>GUC email</dt><dd>{visibleStudent.email}</dd></div>
              <div><dt>Student ID</dt><dd>{visibleStudent.studentId}</dd></div>
              <div><dt>Student type</dt><dd>{visibleStudent.studentType}</dd></div>
              <div><dt>Major</dt><dd>{visibleStudent.major}</dd></div>
              <div><dt>Current semester</dt><dd>{visibleStudent.currentSemester}</dd></div>
              <div><dt>Academic standing</dt><dd>{visibleStudent.academicStanding}</dd></div>
              <div><dt>Assigned Advisor</dt><dd>{visibleStudent.assignedAdvisor}</dd></div>
              <div><dt>Account status</dt><dd>{visibleStudent.accountStatus}</dd></div>
              <div><dt>Workflow status</dt><dd>{visibleStudent.workflowStatus}</dd></div>
              <div><dt>Blocking step</dt><dd>{visibleStudent.blockingStep}</dd></div>
              <div><dt>Last update time</dt><dd>{new Date(visibleStudent.lastUpdateTime).toLocaleString()}</dd></div>
            </dl>

            {currentUser.role === ROLES.ADMINISTRATOR && (
              <button
                type="button"
                className={visibleStudent.accountStatus === 'active' ? 'btn-danger' : 'btn-primary'}
                onClick={() => handleAccountToggle(visibleStudent)}
              >
                {visibleStudent.accountStatus === 'active' ? 'Deactivate account' : 'Activate account'}
              </button>
            )}
          </aside>
        )}
      </section>
    </div>
  );
}
