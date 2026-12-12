import { useState, useEffect, useRef } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import apiClient from '../services/apiClient';
import PageHero from '../components/common/PageHero';
import LoadingState from '../components/common/LoadingState';
import StudentSearchFilters from '../components/students/StudentSearchFilters';
import './AdvisorStudents.css';

const Badge = ({ status }) => {
  const colors = {
    'Processed': '#e7f4ee',
    'Draft': '#fdf2df',
    'Pending Approval': '#eceef1',
    'Not Started': '#f3f4f6',
    'Ready for Student Review': '#fdf2df',
    'Reopened': '#fbecef',
  };
  const labels = {
    'Ready for Student Review': 'Ready for Review',
  };
  return (
    <span style={{
      padding: '2px 8px',
      borderRadius: '12px',
      fontSize: '0.85rem',
      color: '#252a31',
      backgroundColor: colors[status] || '#f3f4f6',
      border: '1px solid #d9dde2',
      whiteSpace: 'nowrap',
    }}>
      {labels[status] || status}
    </span>
  );
};

export default function AdvisorStudents() {
  const [data, setData] = useState({ students: [], pagination: {} });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [filterOptionsError, setFilterOptionsError] = useState(null);
  const [filterOptions, setFilterOptions] = useState({
    advisors: [],
    majors: [],
    advisingReasons: [],
    scheduleStatuses: [],
    pendingRequestTypes: []
  });

  const [searchQuery, setSearchQuery] = useState('');
  const [searchParams, setSearchParams] = useSearchParams();

  const requestId = useRef(0);
  // Keep the input aligned with assistant navigation and browser history.
  useEffect(() => {
    setSearchQuery(searchParams.get('q') || '');
  }, [searchParams]);

  const fetchStudents = async () => {
    const id = ++requestId.current;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams(searchParams);
      params.set('page', params.get('page') || '1');
      params.set('limit', '10');
      const res = await apiClient.get(`/advisor/students?${params.toString()}`);
      if (requestId.current === id) setData(res.data.data);
    } catch (err) {
      if (requestId.current === id) setError(err.response?.data?.message || 'Failed to fetch students');
    } finally {
      if (requestId.current === id) setLoading(false);
    }
  };

  const fetchFilterOptions = async () => {
    try {
      const res = await apiClient.get('/advisor/students/filter-options');
      setFilterOptions(res.data.data);
      setFilterOptionsError(null);
    } catch (err) {
      setFilterOptionsError(err.response?.data?.message || 'Failed to load filter options.');
    }
  };

  useEffect(() => {
    fetchFilterOptions();
  }, []);

  useEffect(() => {
    fetchStudents();
    return () => { requestId.current += 1; };
  }, [searchParams]);

  // Debounced search handler
  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchQuery !== (searchParams.get('q') || '')) {
        const newParams = new URLSearchParams(searchParams);
        if (searchQuery) {
          newParams.set('q', searchQuery);
        } else {
          newParams.delete('q');
        }
        newParams.set('page', '1');
        setSearchParams(newParams);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery, searchParams, setSearchParams]);

  const handleFilterChange = (key, value) => {
    const newParams = new URLSearchParams(searchParams);
    if (value && value !== 'All') {
      newParams.set(key, value);
    } else {
      newParams.delete(key);
    }
    newParams.set('page', '1');
    setSearchParams(newParams);
  };

  const clearAllFilters = () => {
    setSearchParams({});
    setSearchQuery('');
  };

  const activeFilterCount = [...searchParams.keys()].filter(key => key !== 'page').length;

  if (error) {
    return (
      <div style={{ padding: '2rem', textAlign: 'center' }} aria-live="assertive">
        <h2>Error</h2>
        <p>{error}</p>
        <button onClick={fetchStudents}>Retry</button>
      </div>
    );
  }

  return (
    <div className="page page-stack advisor-directory">
      <div className="page-filters-block advisor-directory-header">
        {searchParams.get('openOnly') === 'true' && (
          <Link to="/dashboard" className="page-back-link">
            ← Back to dashboard
          </Link>
        )}
        <PageHero
          title="Advising Students"
        />

        <StudentSearchFilters id="search-students" value={searchQuery} onChange={setSearchQuery}
          onReset={clearAllFilters} activeCount={activeFilterCount}>
            <div className="filter-field">
              <label htmlFor="filter-advisor">Advisor</label>
              <select
                id="filter-advisor"
                className="filter-control"
                value={searchParams.get('advisorId') || 'All'}
                onChange={(e) => handleFilterChange('advisorId', e.target.value)}
              >
                <option value="All">All advisors</option>
                {filterOptions.advisors.map(adv => (
                  <option key={adv.id} value={adv.id}>
                    {adv.isMe ? 'Me (My assigned students)' : adv.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Major Filter */}
            <div className="filter-field">
              <label htmlFor="filter-major">Major</label>
              <select
                id="filter-major"
                className="filter-control"
                value={searchParams.get('major') || 'All'}
                onChange={(e) => handleFilterChange('major', e.target.value)}
              >
                <option value="All">All majors</option>
                {filterOptions.majors.map(m => <option key={m} value={m}>{m}</option>)}
              </select>
            </div>

            {/* Advising Reason Filter */}
            <div className="filter-field">
              <label htmlFor="filter-reason">Advising Reason</label>
              <select
                id="filter-reason"
                className="filter-control"
                value={searchParams.get('advisingReason') || 'All'}
                onChange={(e) => handleFilterChange('advisingReason', e.target.value)}
              >
                <option value="All">All reasons</option>
                {filterOptions.advisingReasons.map(r => <option key={r} value={r}>{r}</option>)}
              </select>
            </div>

            {/* Schedule Status Filter */}
            <div className="filter-field">
              <label htmlFor="filter-status">Schedule Status</label>
              <select
                id="filter-status"
                className="filter-control"
                value={searchParams.get('scheduleStatus') || 'All'}
                onChange={(e) => handleFilterChange('scheduleStatus', e.target.value)}
              >
                <option value="All">All statuses</option>
                {filterOptions.scheduleStatuses.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>

            {/* Pending Request Type Filter */}
            <div className="filter-field">
              <label htmlFor="filter-request">Pending Request Type</label>
              <select
                id="filter-request"
                className="filter-control"
                value={searchParams.get('pendingRequestType') || 'All'}
                onChange={(e) => handleFilterChange('pendingRequestType', e.target.value)}
              >
                <option value="All">All requests</option>
                {filterOptions.pendingRequestTypes.map(rt => <option key={rt} value={rt}>{rt}</option>)}
              </select>
            </div>
        </StudentSearchFilters>
      </div>

      {filterOptionsError && <p role="alert">{filterOptionsError}</p>}

      <section className="advisee-results" aria-label="Student results" aria-busy={loading}>
        <div className="advisee-results-heading">
          <h2>Students</h2>
          <span role="status">{loading ? 'Loading…' : `${data.pagination.total} found`}</span>
        </div>
        {loading ? (
          <LoadingState className="advisor-students-loading" label="Loading student records" />
        ) : data.students.length === 0 ? (
          <div className="advisee-empty">
            <p>No students match your search and filters</p>
            <button className="advisee-button" onClick={clearAllFilters}>
              Clear all
            </button>
          </div>
        ) : (
          <>
            <div className="advisee-table-scroll" role="region" aria-label="Advisee list" tabIndex={0}>
              <table className="advisee-table">
                <thead>
                  <tr>
                    <th scope="col">Student</th>
                    <th scope="col">Student ID</th>
                    <th scope="col">Assigned Advisor</th>
                    <th scope="col">Workflow Status</th>
                    <th scope="col">Blocking Step</th>
                    <th scope="col">Last Updated</th>
                  </tr>
                </thead>
                <tbody>
                  {data.students.map(student => (
                    <tr key={student.studentId}>
                      <td>
                        {/* Req 53: the list's search/filters ride along so "Back to students" restores them */}
                        <Link to={`/advisor/students/${encodeURIComponent(student.studentId)}${searchParams.toString() ? `?${searchParams}` : ''}`} className="advisee-student-link">
                          {student.fullName}
                        </Link>
                      </td>
                      <td className="advisee-student-id">{student.studentId}</td>
                      <td>{student.advisor?.fullName || 'Unassigned'}</td>
                      <td><Badge status={student.workflowStatus} /></td>
                      <td>{student.blockingStep}</td>
                      <td>
                        {student.lastUpdatedAt ? new Date(student.lastUpdatedAt).toLocaleDateString('en-GB') : 'Not updated'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="advisee-pagination">
              <button className="advisee-button"
                disabled={Number(searchParams.get('page') || 1) === 1}
                onClick={() => {
                  const newParams = new URLSearchParams(searchParams);
                  newParams.set('page', String(Number(searchParams.get('page') || 1) - 1));
                  setSearchParams(newParams);
                }}
              >
                Previous
              </button>
              <span>Page {searchParams.get('page') || 1} of {data.pagination.totalPages}</span>
              <button className="advisee-button"
                disabled={Number(searchParams.get('page') || 1) >= data.pagination.totalPages}
                onClick={() => {
                  const newParams = new URLSearchParams(searchParams);
                  newParams.set('page', String(Number(searchParams.get('page') || 1) + 1));
                  setSearchParams(newParams);
                }}
              >
                Next
              </button>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
