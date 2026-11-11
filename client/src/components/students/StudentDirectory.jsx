import { useEffect, useMemo, useState } from 'react';
import Icon from '../common/Icon';
import { getStudents, setStudentAccountStatus } from '../../services/studentService';
import StudentDetailsModal from './StudentDetailsModal';
import usePersistentState from '../../hooks/usePersistentState';
import { EmptyState, ErrorState, LoadingSkeleton } from '../common/States';
import './studentDirectory.css';

const formatDate = (value) => {
  if (!value) return '';

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString();
};

const filterFields = [
  { key: 'studentType', label: 'Student type' },
  { key: 'advisor', label: 'Assigned advisor' },
  { key: 'major', label: 'Major' },
  { key: 'currentSemester', label: 'Current semester' },
  { key: 'academicStanding', label: 'Academic standing' },
  { key: 'workflowStatus', label: 'Workflow status' },
  { key: 'blockingStep', label: 'Blocking step' },
  { key: 'accountStatus', label: 'Account status' },
];

const PAGE_SIZE = 25;
const UNASSIGNED = '__unassigned__';
// Reqs 4, 6, 14: only advising students have an advisor; a normal student's advisor cell is blank.
const ADVISING_STUDENT = 'Advising Student';
const hasAdvisorField = (student) => student.studentType === ADVISING_STUDENT;

const filterValue = (student, key) => {
  // Normal students are not "unassigned": they have no advisor field, so advisor filters skip them.
  if (key === 'advisor') return hasAdvisorField(student) ? student.advisorId || student.advisor || UNASSIGNED : '';
  if (key === 'blockingStep') return student.blockingStep || 'None';
  return student[key] == null ? '' : String(student[key]);
};

const filterLabel = (student, key, value) => {
  if (key === 'advisor' && value === UNASSIGNED) return 'Unassigned';
  if (key === 'advisor') return student.advisor || value;
  return value;
};

const COLUMNS = [
  { key: 'fullName', label: 'Full name' },
  { key: 'email', label: 'GUC email' },
  { key: 'studentId', label: 'Student ID' },
  { key: 'studentType', label: 'Student type' },
  { key: 'major', label: 'Major' },
  { key: 'currentSemester', label: 'Current semester' },
  { key: 'advisor', label: 'Assigned advisor' },
  { key: 'workflowStatus', label: 'Workflow status' },
  { key: 'blockingStep', label: 'Blocking step' },
  { key: 'accountStatus', label: 'Account status' },
  { key: 'lastUpdatedAt', label: 'Last updated' },
];

const sortValue = (student, key) => {
  if (key === 'currentSemester') return Number(student.currentSemester) || 0;
  if (key === 'lastUpdatedAt') return new Date(student.lastUpdatedAt || 0).getTime() || 0;
  return String(student[key] ?? '').toLowerCase();
};

// canChangeAccountStatus: only Administrators activate / deactivate accounts (Req 10).
// canViewRecords: Coordinators may open advising students' academic records (Reqs 54-56).
export default function StudentDirectory({ canChangeAccountStatus = false, canViewRecords = false }) {
  const [students, setStudents] = useState([]);
  // Search and filters are remembered between visits.
  const [search, setSearch] = usePersistentState('guc.studentDirectory.search', '');
  const [filters, setFilters] = usePersistentState('guc.studentDirectory.filters', {});
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [sort, setSort] = useState({ key: null, direction: 'asc' });
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [reloadKey, setReloadKey] = useState(0);
  const [selectedStudent, setSelectedStudent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;

    async function loadStudents() {
      setLoading(true);
      setError('');
      try {
        const response = await getStudents();
        if (!Array.isArray(response.data)) {
          throw new Error('The student directory response is invalid.');
        }
        if (active) setStudents(response.data);
      } catch {
        if (active) setError('Unable to load students.');
      } finally {
        if (active) setLoading(false);
      }
    }

    loadStudents();
    return () => {
      active = false;
    };
  }, [reloadKey]);

  const filteredStudents = useMemo(() => {
    const query = search.trim().toLowerCase();
    return students.filter((student) => {
      const matchesSearch = !query || [student.studentId, student.fullName, student.email]
        .some((value) => String(value || '').toLowerCase().includes(query));
      const matchesFilters = filterFields.every(({ key }) =>
        !filters[key] || filterValue(student, key) === filters[key],
      );
      return matchesSearch && matchesFilters;
    });
  }, [filters, search, students]);

  const sortedStudents = useMemo(() => {
    if (!sort.key) return filteredStudents;
    const factor = sort.direction === 'asc' ? 1 : -1;
    return [...filteredStudents].sort((first, second) => {
      const a = sortValue(first, sort.key);
      const b = sortValue(second, sort.key);
      return (a < b ? -1 : a > b ? 1 : 0) * factor;
    });
  }, [filteredStudents, sort]);

  const toggleSort = (key) => {
    setSort((current) => (current.key === key
      ? { key, direction: current.direction === 'asc' ? 'desc' : 'asc' }
      : { key, direction: 'asc' }));
  };
  const activeFilterCount = Object.values(filters).filter(Boolean).length;

  const filterOptions = useMemo(() => Object.fromEntries(
    filterFields.map(({ key }) => {
      const options = new Map();
      students.forEach((student) => {
        const value = filterValue(student, key);
        if (value) options.set(value, filterLabel(student, key, value));
      });
      return [key, [...options.entries()].sort((first, second) => first[1].localeCompare(second[1]))];
    }),
  ), [students]);

  const updateFilter = (key, value) => {
    setFilters((current) => ({ ...current, [key]: value }));
  };

  const resetFilters = () => {
    setSearch('');
    setFilters({});
  };

  const updateAccountStatus = async (student, accountStatus) => {
    const updated = await setStudentAccountStatus(student.id, accountStatus);
    setStudents((current) => current.map((entry) =>
      entry.id === updated.id ? { ...entry, accountStatus: updated.accountStatus } : entry,
    ));
    setSelectedStudent((current) => current?.id === updated.id
      ? { ...current, accountStatus: updated.accountStatus }
      : current);
  };

  const shown = sortedStudents.slice(0, visible);
  const remaining = sortedStudents.length - shown.length;

  return (
    <section className="page students-page">
      <header className="page-header-container">
        <div className="page-title-group">
          <h1>Student Directory</h1>
          <p className="page-subtitle">GUC students and their current scheduling workflow status.</p>
        </div>
      </header>

      <div className="directory-toolbar">
        <div className="directory-toolbar-main">
          <label className="visually-hidden" htmlFor="student-directory-search">
            Search students
          </label>
          <input
            id="student-directory-search"
            aria-label="Search students by student ID, full name, or GUC email"
            className="search-input"
            type="search"
            placeholder="Search by student ID, full name, or GUC email"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setVisible(PAGE_SIZE);
            }}
          />
          <button
            type="button"
            className="btn-secondary directory-filter-toggle"
            aria-expanded={filtersOpen}
            aria-controls="student-directory-filters"
            onClick={() => setFiltersOpen((open) => !open)}
          >
            Filters{activeFilterCount ? ` (${activeFilterCount})` : ''}
          </button>
          <button type="button" className="btn-ghost" onClick={resetFilters}>
            Reset
          </button>
        </div>
        <div id="student-directory-filters" className={`directory-filters${filtersOpen ? ' is-open' : ''}`}>
          {filterFields.map(({ key, label }) => (
            <label className="student-directory-filter" key={key}>
              <span>{label}</span>
              <select
                aria-label={`Filter by ${label}`}
                className="filter-select"
                value={filters[key] || ''}
                onChange={(event) => {
                  updateFilter(key, event.target.value);
                  setVisible(PAGE_SIZE);
                }}
              >
                <option value="">All</option>
                {filterOptions[key].map(([value, optionLabel]) => (
                  <option key={value} value={value}>{optionLabel}</option>
                ))}
              </select>
            </label>
          ))}
        </div>
      </div>

      {error && <ErrorState title="Students unavailable" message={error} onRetry={() => setReloadKey((key) => key + 1)} />}
      {loading && <LoadingSkeleton lines={6} label="Loading students" />}

      {!loading && !error && sortedStudents.length === 0 && (
        <EmptyState
          title={search.trim() || activeFilterCount ? 'No students match your search or filters.' : 'No students found.'}
          description={search.trim() || activeFilterCount ? 'Try a different search or reset the filters.' : undefined}
          action={search.trim() || activeFilterCount ? <button type="button" className="btn-secondary" onClick={resetFilters}>Reset filters</button> : undefined}
        />
      )}

      {!loading && !error && sortedStudents.length > 0 && (
        <div className="ui-table-wrap">
          <div className="ui-table-scroll">
            <table className="student-directory-table ui-table-el">
              <caption className="student-directory-caption">
                {sortedStudents.length} {sortedStudents.length === 1 ? 'student' : 'students'}
              </caption>
              <thead>
                <tr>
                  {COLUMNS.map(({ key, label }) => (
                    <th
                      key={key}
                      scope="col"
                      aria-sort={sort.key === key ? (sort.direction === 'asc' ? 'ascending' : 'descending') : undefined}
                    >
                      <button type="button" className="sort-btn" onClick={() => toggleSort(key)}>
                        {label}
                        <Icon
                          name={sort.key === key ? (sort.direction === 'asc' ? 'arrowUp' : 'arrowDown') : 'sort'}
                          size={14}
                          className={`sort-mark${sort.key === key ? ' is-active' : ''}`}
                        />
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.map((student) => (
                  <tr key={student.id} className="is-clickable" onClick={() => setSelectedStudent(student)}>
                    <td data-label="Full name">
                      <button
                        type="button"
                        className="student-directory-name"
                        aria-label={`View details for ${student.fullName}`}
                        onClick={(event) => {
                          event.stopPropagation();
                          setSelectedStudent(student);
                        }}
                      >
                        {student.fullName || 'Unnamed student'}
                      </button>
                    </td>
                    <td data-label="GUC email">{student.email || ''}</td>
                    <td data-label="Student ID">{student.studentId || ''}</td>
                    <td data-label="Student type">{student.studentType || ''}</td>
                    <td data-label="Major">{student.major || ''}</td>
                    <td data-label="Current semester">{student.currentSemester ?? ''}</td>
                    <td data-label="Assigned advisor">{hasAdvisorField(student) ? student.advisor || 'Unassigned' : ''}</td>
                    <td data-label="Workflow status">{student.workflowStatus || ''}</td>
                    <td data-label="Blocking step">{student.blockingStep || ''}</td>
                    <td data-label="Account status">
                      <span className={`student-account-status student-account-status-${student.accountStatus || 'unknown'}`}>
                        {student.accountStatus || 'Unknown'}
                      </span>
                    </td>
                    <td data-label="Last updated">
                      <time dateTime={student.lastUpdatedAt || undefined}>
                        {formatDate(student.lastUpdatedAt)}
                      </time>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {remaining > 0 && (
            <div className="ui-table-more">
              <button type="button" className="btn-secondary" onClick={() => setVisible((count) => count + PAGE_SIZE)}>
                View more ({remaining} remaining)
              </button>
            </div>
          )}
        </div>
      )}
      <StudentDetailsModal
        student={selectedStudent}
        onClose={() => setSelectedStudent(null)}
        onAccountStatusChange={canChangeAccountStatus ? updateAccountStatus : null}
        canViewRecords={canViewRecords}
      />
    </section>
  );
}
