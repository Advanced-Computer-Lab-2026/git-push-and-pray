import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { getStudents, setStudentAccountStatus } from '../../services/studentService';
import StudentDetailsModal from './StudentDetailsModal';
import './studentDirectory.css';
import PageHero from '../common/PageHero';
import StudentSearchFilters from './StudentSearchFilters';
import LoadingState from '../common/LoadingState';
import ExtraHoursPagination from '../common/ExtraHoursPagination';

const PAGE_SIZE = 20;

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
// canViewScheduleHistory: Coordinators and Administrators see recorded processing/reopening history (Req 123).
export default function StudentDirectory({
  canChangeAccountStatus = false,
  canViewRecords = false,
  canViewScheduleHistory = false,
}) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const openOnly = searchParams.get('openOnly') === 'true';
  const [students, setStudents] = useState([]);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState(() => searchParams.get('q') || '');
  const [filters, setFilters] = useState(() => Object.fromEntries(filterFields.map(({ key }) =>
    [key, searchParams.get(key) || ''],
  )));
  const [selectedStudent, setSelectedStudent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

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

  useEffect(() => {
    setPage(1);
  }, [search, filters, openOnly]);

  const totalPages = Math.max(1, Math.ceil(filteredStudents.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedStudents = useMemo(
    () => filteredStudents.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filteredStudents, safePage],
  );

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
  const activeFilterCount = Object.values(filters).filter(Boolean).length + (search.trim() ? 1 : 0);
  const returnParams = new URLSearchParams();
  if (openOnly) returnParams.set('openOnly', 'true');
  if (search.trim()) returnParams.set('q', search);
  for (const [key, value] of Object.entries(filters)) {
    if (value) returnParams.set(key, value);
  }
  const profileSearch = returnParams.size ? '?' + returnParams.toString() : '';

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

  return (
    <section className="page students-page student-directory" aria-busy={loading}>
      {openOnly && <Link to="/dashboard" className="page-back-link">← Back to dashboard</Link>}
      <PageHero
        iconPath="/students"
        title="Student Directory"
      />

      <StudentSearchFilters id="student-directory-search" value={search} onChange={setSearch}
        onReset={resetFilters} activeCount={activeFilterCount} balanced>
          {filterFields.map(({ key, label }) => (
            <label className="filter-field" key={key}>
              <span>{label}</span>
              <select
                aria-label={`Filter by ${label}`}
                className={filters[key] ? 'filter-control is-active' : 'filter-control'}
                value={filters[key] || ''}
                onChange={(event) => updateFilter(key, event.target.value)}
              >
                <option value="">All</option>
                {filterOptions[key].map(([value, optionLabel]) => (
                  <option key={value} value={value}>{optionLabel}</option>
                ))}
              </select>
            </label>
          ))}
      </StudentSearchFilters>

      {error && <p className="student-directory-message" role="alert">{error}</p>}
      {loading && <LoadingState className="student-directory-message" label="Loading student records" />}

      {!loading && !error && (
        <div className="student-directory-table-wrap" role="region" aria-label="Student results" tabIndex={0}>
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
              {pagedStudents.map((student) => {
                const openStudent = () => {
                  if (hasAdvisorField(student)) {
                    navigate(`/students/${encodeURIComponent(student.id || student.studentId)}${profileSearch}`);
                  } else {
                    setSelectedStudent(student);
                  }
                };
                return (
                  <tr
                    key={student.id}
                    className="student-directory-row"
                    onClick={openStudent}
                  >
                    <td>
                      {hasAdvisorField(student) ? (
                        <Link
                          className="student-directory-name"
                          to={`/students/${encodeURIComponent(student.id || student.studentId)}${profileSearch}`}
                          onClick={(event) => event.stopPropagation()}
                        >
                          {student.fullName || 'Student details'}
                        </Link>
                      ) : (
                        <button
                          type="button"
                          className="student-directory-name"
                          aria-label={`View details for ${student.fullName}`}
                          onClick={(event) => {
                            event.stopPropagation();
                            setSelectedStudent(student);
                          }}
                        >
                          {student.fullName || '—'}
                        </button>
                      )}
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
                );
              })}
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
          {filteredStudents.length > 0 && (
            <ExtraHoursPagination page={safePage} totalPages={totalPages} onPageChange={setPage} />
          )}
        </div>
      )}
      <StudentDetailsModal
        student={selectedStudent}
        onClose={() => setSelectedStudent(null)}
        onAccountStatusChange={canChangeAccountStatus ? updateAccountStatus : null}
        canViewRecords={canViewRecords}
        canViewScheduleHistory={canViewScheduleHistory}
      />
    </section>
  );
}
