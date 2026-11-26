import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { getStudents, setStudentAccountStatus } from '../../services/studentService';
import StudentDetailsModal from './StudentDetailsModal';
import './studentDirectory.css';
import PageHero from '../common/PageHero';

const formatDate = (value) => {
  if (!value) return '—';

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString();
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

// canChangeAccountStatus: only Administrators activate / deactivate accounts (Req 10).
// canViewRecords: Coordinators may open advising students' academic records (Reqs 54-56).
export default function StudentDirectory({ canChangeAccountStatus = false, canViewRecords = false }) {
  const [searchParams] = useSearchParams();
  const openOnly = searchParams.get('openOnly') === 'true';
  const [students, setStudents] = useState([]);
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState({});
  const [selectedStudent, setSelectedStudent] = useState(null);
  const [openFilter, setOpenFilter] = useState(null);
  const [visibleCount, setVisibleCount] = useState(10);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!openFilter) return undefined;
    const handleOutside = (event) => {
      if (!event.target.closest('.student-directory-filter')) {
        setOpenFilter(null);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [openFilter]);

  useEffect(() => {
    let active = true;

    async function loadStudents() {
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
  }, []);

  const filteredStudents = useMemo(() => {
    const query = search.trim().toLowerCase();
    return students.filter((student) => {
      const matchesSearch = !query || [student.studentId, student.fullName, student.email]
        .some((value) => String(value || '').toLowerCase().includes(query));
      const matchesFilters = filterFields.every(({ key }) =>
        !filters[key] || filterValue(student, key) === filters[key],
      );
      const matchesOpen = !openOnly ||
        (student.studentType === ADVISING_STUDENT && student.workflowStatus !== 'Processed');
      return matchesSearch && matchesFilters && matchesOpen;
    });
  }, [filters, openOnly, search, students]);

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
    setVisibleCount(10);
  };

  const resetFilters = () => {
    setSearch('');
    setFilters({});
    setVisibleCount(10);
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

  return (
    <section className="page students-page">
      {openOnly && <Link to="/dashboard" className="page-back-link">← Back to dashboard</Link>}
      <PageHero
        iconPath="/students"
        title="Student Directory"
      />

      <div className="filters-bar">
        <label className="student-search-label" htmlFor="student-directory-search">
          Search students
        </label>
        <input
          id="student-directory-search"
          aria-label="Search students by student ID, full name, or GUC email"
          className="search-input"
          type="search"
          placeholder="Search by student ID, full name, or GUC email"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        {filterFields.map(({ key, label }) => (
          <div className="student-directory-filter" key={key}>
            <span>{label}</span>
            <select
              aria-label={`Filter by ${label}`}
              className="filter-select"
              value={filters[key] || ''}
              onChange={(event) => updateFilter(key, event.target.value)}
            >
              <option value="">All</option>
              {filterOptions[key].map(([value, optionLabel]) => (
                <option key={value} value={value}>{optionLabel}</option>
              ))}
            </select>
          </div>
        ))}
        <button type="button" className="btn-primary btn-sm" onClick={resetFilters}>
          Reset
        </button>
      </div>

      {error && <p className="student-directory-message" role="alert">{error}</p>}
      {loading && <p className="student-directory-message" role="status">Loading students…</p>}

      {!loading && !error && (
        <div className="student-directory-table-wrap">
          <table className="student-directory-table">
            <caption className="student-directory-caption">
              {filteredStudents.length} {filteredStudents.length === 1 ? 'student' : 'students'}
            </caption>
            <thead>
              <tr>
                <th scope="col">Full name</th>
                <th scope="col">GUC email</th>
                <th scope="col">Student ID</th>
                <th scope="col">Student type</th>
                <th scope="col">Major</th>
                <th scope="col">Current semester</th>
                <th scope="col">Assigned advisor</th>
                <th scope="col">Workflow status</th>
                <th scope="col">Blocking step</th>
                <th scope="col">Account status</th>
                <th scope="col">Last updated</th>
              </tr>
            </thead>
            <tbody>
              {filteredStudents.slice(0, visibleCount).map((student) => (
                <tr key={student.id}>
                  <td>
                    <button
                      type="button"
                      className="student-directory-name"
                      aria-label={`View details for ${student.fullName}`}
                      onClick={() => setSelectedStudent(student)}
                    >
                      {student.fullName || '—'}
                    </button>
                  </td>
                  <td>{student.email || '—'}</td>
                  <td>{student.studentId || '—'}</td>
                  <td>{student.studentType || '—'}</td>
                  <td>{student.major || '—'}</td>
                  <td>{student.currentSemester ?? '—'}</td>
                  <td>{hasAdvisorField(student) ? student.advisor || 'Unassigned' : ''}</td>
                  <td>{student.workflowStatus || '—'}</td>
                  <td>{student.blockingStep || '—'}</td>
                  <td>
                    <span className={`student-account-status student-account-status-${student.accountStatus || 'unknown'}`}>
                      {student.accountStatus || 'Unknown'}
                    </span>
                  </td>
                  <td>
                    <time dateTime={student.lastUpdatedAt || undefined}>
                      {formatDate(student.lastUpdatedAt)}
                    </time>
                  </td>
                </tr>
              ))}
              {filteredStudents.length === 0 && (
                <tr>
                  <td className="student-directory-empty" colSpan="11">
                    {search.trim() || Object.values(filters).some(Boolean)
                      ? 'No students match your search or filters.'
                      : 'No students found.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          {filteredStudents.length > 10 && (
            <div className="student-directory-more-bar">
              <span className="student-directory-more-count">
                Showing {Math.min(visibleCount, filteredStudents.length)} of {filteredStudents.length} students
              </span>
              <div className="student-directory-more-actions">
                {visibleCount < filteredStudents.length && (
                  <button
                    type="button"
                    className="btn-primary btn-sm"
                    onClick={() => setVisibleCount((count) => count + 15)}
                  >
                    Show more
                  </button>
                )}
                {visibleCount > 10 && (
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    onClick={() => setVisibleCount(10)}
                  >
                    Show less
                  </button>
                )}
              </div>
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
