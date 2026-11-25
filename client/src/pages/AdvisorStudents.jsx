import { useState, useEffect } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import apiClient from '../services/apiClient';
import PageHero from '../components/common/PageHero';

const Badge = ({ status }) => {
  const colors = {
    'Processed': '#e7f4ee',
    'Draft': '#fdf2df',
    'Pending Approval': '#eceef1',
    'Not Started': '#f3f4f6',
    'Ready for Student Review': '#fdf2df',
    'Reopened': '#fbecef',
  };
  return (
    <span style={{
      padding: '2px 8px',
      borderRadius: '12px',
      fontSize: '0.85rem',
      backgroundColor: colors[status] || '#f3f4f6',
      border: '1px solid #d9dde2'
    }}>
      {status}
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

  // Initialize state from URL
  useEffect(() => {
    setSearchQuery(searchParams.get('q') || '');
  }, []);

  const fetchStudents = async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams(searchParams);
      params.set('page', params.get('page') || '1');
      params.set('limit', '10');
      const res = await apiClient.get(`/advisor/students?${params.toString()}`);
      setData(res.data.data);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to fetch students');
    } finally {
      setLoading(false);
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

  const isFilterActive = () => {
    return searchParams.toString().length > 0;
  };

  const activeFilterCount = searchParams.toString().split('&').filter(p => {
    const [key] = p.split('=');
    return key !== 'page';
  }).length;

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
    <div className="page page-stack">
      <div className="page-filters-block">
        {searchParams.get('openOnly') === 'true' && (
          <Link to="/dashboard" className="page-back-link">
            ← Back to dashboard
          </Link>
        )}
        <PageHero
          title="Advising Students"
          subtitle="Your advising students, their workflow status and what they need next."
        />

        <div style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '1rem',
          backgroundColor: '#f7f8f9',
          padding: '1rem',
          borderRadius: '8px',
          border: '1px solid #d9dde2'
        }}>
          {/* Search Input */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            <label htmlFor="search-students">Search Students</label>
            <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
              <input
                id="search-students"
                type="text"
                placeholder="Student ID, name or email, e.g. 64-12345"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{ padding: '8px', width: '250px', border: '1px solid #d9dde2', borderRadius: '4px' }}
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  style={{
                    position: 'absolute',
                    right: '8px',
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    fontSize: '1.2rem',
                    color: '#7c838d'
                  }}
                >
                  ×
                </button>
              )}
            </div>
          </div>

          {/* Advisor Filter */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            <label htmlFor="filter-advisor">Advisor</label>
            <select
              id="filter-advisor"
              value={searchParams.get('advisorId') || 'All'}
              onChange={(e) => handleFilterChange('advisorId', e.target.value)}
              style={{ padding: '8px', border: '1px solid #d9dde2', borderRadius: '4px' }}
            >
              <option value="All">All</option>
              {filterOptions.advisors.map(adv => (
                <option key={adv.id} value={adv.id}>
                  {adv.isMe ? 'Me (My assigned students)' : adv.name}
                </option>
              ))}
            </select>
          </div>

          {/* Major Filter */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            <label htmlFor="filter-major">Major</label>
            <select
              id="filter-major"
              value={searchParams.get('major') || 'All'}
              onChange={(e) => handleFilterChange('major', e.target.value)}
              style={{ padding: '8px', border: '1px solid #d9dde2', borderRadius: '4px' }}
            >
              <option value="All">All</option>
              {filterOptions.majors.map(m => <option key={m} value={m}>{m}</option>)}
            </select>
          </div>

          {/* Advising Reason Filter */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            <label htmlFor="filter-reason">Advising Reason</label>
            <select
              id="filter-reason"
              value={searchParams.get('advisingReason') || 'All'}
              onChange={(e) => handleFilterChange('advisingReason', e.target.value)}
              style={{ padding: '8px', border: '1px solid #d9dde2', borderRadius: '4px' }}
            >
              <option value="All">All</option>
              {filterOptions.advisingReasons.map(r => <option key={r} value={r}>{r}</option>)}
            </select>
          </div>

          {/* Schedule Status Filter */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            <label htmlFor="filter-status">Schedule Status</label>
            <select
              id="filter-status"
              value={searchParams.get('scheduleStatus') || 'All'}
              onChange={(e) => handleFilterChange('scheduleStatus', e.target.value)}
              style={{ padding: '8px', border: '1px solid #d9dde2', borderRadius: '4px' }}
            >
              <option value="All">All</option>
              {filterOptions.scheduleStatuses.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>

          {/* Pending Request Type Filter */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            <label htmlFor="filter-request">Pending Request Type</label>
            <select
              id="filter-request"
              value={searchParams.get('pendingRequestType') || 'All'}
              onChange={(e) => handleFilterChange('pendingRequestType', e.target.value)}
              style={{ padding: '8px', border: '1px solid #d9dde2', borderRadius: '4px' }}
            >
              <option value="All">All</option>
              {filterOptions.pendingRequestTypes.map(rt => <option key={rt} value={rt}>{rt}</option>)}
            </select>
          </div>

          <div style={{ display: 'flex', alignItems: 'flex-end', gap: '1rem' }}>
            <button
              onClick={clearAllFilters}
              disabled={!isFilterActive()}
              style={{
                padding: '8px 16px',
                cursor: 'pointer',
                backgroundColor: '#fff',
                border: '1px solid #d9dde2',
                borderRadius: '4px'
              }}
            >
              Clear all ({activeFilterCount})
            </button>
          </div>
        </div>
      </div>

      {filterOptionsError && <p role="alert">{filterOptionsError}</p>}

      <div aria-live="polite" style={{ marginBottom: '1rem', fontWeight: 'bold' }}>
        {loading ? 'Loading students...' : `${data.pagination.total} students found`}
      </div>

      {loading ? (
        <div style={{ height: '400px', background: '#e4e7eb', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          Loading...
        </div>
      ) : data.students.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '3rem' }}>
          <p>No students match your search and filters</p>
          <button onClick={clearAllFilters} style={{ marginTop: '1rem', padding: '8px 16px', cursor: 'pointer' }}>
            Clear all
          </button>
        </div>
      ) : (
        <>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
              <thead style={{ backgroundColor: '#f3f4f6' }}>
                <tr style={{ borderBottom: '2px solid #d9dde2' }}>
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
                  <tr key={student.studentId} style={{ borderBottom: '1px solid #e4e7eb' }}>
                    <td style={{ padding: '10px' }}>{student.studentId}</td>
                    <td style={{ padding: '10px' }}>
                      {/* Req 53: the list's search/filters ride along so "Back to students" restores them */}
                      <Link to={`/advisor/students/${encodeURIComponent(student.studentId)}${searchParams.toString() ? `?${searchParams}` : ''}`} style={{ color: '#111418', textDecoration: 'none', fontWeight: 'bold' }}>
                        {student.fullName}
                      </Link>
                    </td>
                    <td style={{ padding: '10px' }}>{student.advisor?.fullName || 'Unassigned'}</td>
                    <td style={{ padding: '10px' }}><Badge status={student.workflowStatus} /></td>
                    <td style={{ padding: '10px' }}>{student.blockingStep}</td>
                    <td style={{ padding: '10px' }}>
                      {student.lastUpdatedAt ? new Date(student.lastUpdatedAt).toLocaleDateString('en-GB') : 'Not updated'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div style={{ marginTop: '1rem', display: 'flex', alignItems: 'center', gap: '1rem' }}>
            <button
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
            <button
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
    </div>
  );
}
