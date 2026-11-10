import { useState, useEffect } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import apiClient from '../services/apiClient';
import StatusChip from '../components/common/StatusChip';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/common/States';
import '../components/students/studentDirectory.css';

const STATUS_TONES = {
  Processed: 'success',
  Draft: 'warning',
  'Pending Approval': 'info',
  'Ready for Student Review': 'info',
  Reopened: 'error',
};
const Badge = ({ status }) => <StatusChip tone={STATUS_TONES[status] || 'neutral'}>{status}</StatusChip>;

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
  const [filtersOpen, setFiltersOpen] = useState(false);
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

  useEffect(() => {
    document.title = 'Advising students · GUC Schedule';
  }, []);

  const page = Number(searchParams.get('page') || 1);
  const goToPage = (next) => {
    const newParams = new URLSearchParams(searchParams);
    newParams.set('page', String(next));
    setSearchParams(newParams);
  };
  const filterSelect = (id, label, param, options, getValue = (o) => o, getLabel = (o) => o) => (
    <div className="field-stack">
      <label htmlFor={id}>{label}</label>
      <select
        id={id}
        className="form-control"
        value={searchParams.get(param) || 'All'}
        onChange={(e) => handleFilterChange(param, e.target.value)}
      >
        <option value="All">All</option>
        {(options || []).map((option) => (
          <option key={getValue(option)} value={getValue(option)}>{getLabel(option)}</option>
        ))}
      </select>
    </div>
  );

  if (error) {
    return (
      <section className="page">
        <ErrorState title="Students unavailable" message={error} onRetry={fetchStudents} />
      </section>
    );
  }

  return (
    <section className="page advisor-students-page">
      <header className="page-header-container">
        <div className="page-title-group">
          <h1>Advising Students</h1>
          <p className="page-subtitle">Open a student to review their schedule workflow.</p>
        </div>
      </header>

      <div className="directory-toolbar">
        <div className="directory-toolbar-main">
          <label className="visually-hidden" htmlFor="search-students">Search Students</label>
          <input
            id="search-students"
            type="search"
            className="search-input"
            placeholder="Student ID, name or email, e.g. 64-12345"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          <button
            type="button"
            className="btn-secondary directory-filter-toggle"
            aria-expanded={filtersOpen}
            aria-controls="advisor-students-filters"
            onClick={() => setFiltersOpen((open) => !open)}
          >
            Filters{activeFilterCount ? ` (${activeFilterCount})` : ''}
          </button>
          <button type="button" className="btn-ghost" onClick={clearAllFilters} disabled={!isFilterActive()}>
            Clear all ({activeFilterCount})
          </button>
        </div>
        <div id="advisor-students-filters" className={`directory-filters${filtersOpen ? ' is-open' : ''}`}>
          {filterSelect('filter-advisor', 'Advisor', 'advisorId', filterOptions.advisors, (adv) => adv.id, (adv) => (adv.isMe ? 'Me (My assigned students)' : adv.name))}
          {filterSelect('filter-major', 'Major', 'major', filterOptions.majors)}
          {filterSelect('filter-reason', 'Advising Reason', 'advisingReason', filterOptions.advisingReasons)}
          {filterSelect('filter-status', 'Schedule Status', 'scheduleStatus', filterOptions.scheduleStatuses)}
          {filterSelect('filter-request', 'Pending Request Type', 'pendingRequestType', filterOptions.pendingRequestTypes)}
        </div>
      </div>

      {filterOptionsError && <p role="alert" className="alert-inline">{filterOptionsError}</p>}

      <p aria-live="polite" className="muted">
        {loading ? 'Loading students...' : `${data.pagination.total} students found`}
      </p>

      {loading ? (
        <LoadingSkeleton lines={6} label="Loading students" />
      ) : data.students.length === 0 ? (
        <EmptyState
          title="No students match your search and filters"
          action={<button type="button" className="btn-secondary" onClick={clearAllFilters}>Clear all</button>}
        />
      ) : (
        <>
          <div className="ui-table-wrap">
            <div className="ui-table-scroll">
              <table className="ui-table-el">
                <caption className="visually-hidden">Advising students</caption>
                <thead>
                  <tr>
                    <th scope="col">Student ID</th>
                    <th scope="col">Name</th>
                    <th scope="col">Assigned Advisor</th>
                    <th scope="col">Workflow Status</th>
                    <th scope="col">Blocking Step</th>
                    <th scope="col">Last Updated</th>
                  </tr>
                </thead>
                <tbody>
                  {data.students.map((student) => (
                    <tr key={student.studentId}>
                      <td data-label="Student ID">{student.studentId}</td>
                      <td data-label="Name">
                        {/* Req 53: the list's search/filters ride along so "Back to students" restores them */}
                        <Link
                          className="student-directory-name"
                          to={`/advisor/students/${encodeURIComponent(student.studentId)}${searchParams.toString() ? `?${searchParams}` : ''}`}
                        >
                          {student.fullName}
                        </Link>
                      </td>
                      <td data-label="Assigned Advisor">{student.advisor?.fullName || 'Unassigned'}</td>
                      <td data-label="Workflow Status"><Badge status={student.workflowStatus} /></td>
                      <td data-label="Blocking Step">{student.blockingStep}</td>
                      <td data-label="Last Updated">
                        {student.lastUpdatedAt ? new Date(student.lastUpdatedAt).toLocaleDateString('en-GB') : 'Not updated'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <nav className="pager" aria-label="Pagination">
            <button type="button" className="btn-secondary" disabled={page === 1} onClick={() => goToPage(page - 1)}>
              Previous
            </button>
            <span>Page {page} of {data.pagination.totalPages}</span>
            <button type="button" className="btn-secondary" disabled={page >= data.pagination.totalPages} onClick={() => goToPage(page + 1)}>
              Next
            </button>
          </nav>
        </>
      )}
    </section>
  );
}
