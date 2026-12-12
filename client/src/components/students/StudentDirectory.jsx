import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { getStudents, setStudentAccountStatus } from '../../services/studentService';
import { directoryOptions, filterFields, filterValue, hasAdvisorField } from './directoryFilters';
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

// canChangeAccountStatus: only Administrators activate / deactivate accounts (Req 10).
// canViewRecords: Coordinators may open advising students' academic records (Reqs 54-56).
// canViewScheduleHistory: Coordinators and Administrators see recorded processing/reopening history (Req 123).
export default function StudentDirectory({
  canChangeAccountStatus = false,
  canViewRecords = false,
  canViewScheduleHistory = false,
}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const openOnly = searchParams.get('openOnly') === 'true';
  const [students, setStudents] = useState([]);
  const [page, setPage] = useState(1);
  const search = searchParams.get('q') || '';
  const filters = useMemo(() => Object.fromEntries(filterFields.map(({ key }) => [key, searchParams.get(key) || ''])), [searchParams]);
  const detailId = searchParams.get('details');
  const selectedStudent = students.find((entry) => String(entry.id || entry.studentId) === detailId);
  const setCriterion = (key, value) => {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value);
    else next.delete(key);
    setSearchParams(next, { replace: true });
  };
  const setSelectedStudent = (student) => setCriterion('details', student?.id || student?.studentId);
  const navigate = useNavigate();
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
        (hasAdvisorField(student) && student.workflowStatus !== 'Processed');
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

  const filterOptions = useMemo(() => directoryOptions(students), [students]);
  const activeFilterCount = Object.values(filters).filter(Boolean).length + (search.trim() ? 1 : 0);
  const returnParams = new URLSearchParams();
  if (openOnly) returnParams.set('openOnly', 'true');
  if (search.trim()) returnParams.set('q', search);
  for (const [key, value] of Object.entries(filters)) {
    if (value) returnParams.set(key, value);
  }
  const profileSearch = returnParams.size ? '?' + returnParams.toString() : '';
  const openStudent = (event, student) => {
    if (event.target.closest('a, button')) return;
    if (hasAdvisorField(student)) {
      navigate(`/students/${encodeURIComponent(student.id || student.studentId)}${profileSearch}`);
    } else {
      setSelectedStudent(student);
    }
  };

  const updateFilter = (key, value) => {
    setCriterion(key, value);
  };

  const resetFilters = () => {
    setSearchParams(openOnly ? { openOnly: 'true' } : {});
  };

  const updateAccountStatus = async (student, accountStatus) => {
    const updated = await setStudentAccountStatus(student.id, accountStatus);
    setStudents((current) => current.map((entry) =>
      entry.id === updated.id ? { ...entry, accountStatus: updated.accountStatus } : entry,
    ));

  };

  return (
    <section className="page students-page student-directory" aria-busy={loading}>
      {openOnly && <Link to="/dashboard" className="page-back-link">← Back to dashboard</Link>}
      <PageHero
        iconPath="/students"
        title="Student Directory"
      />

      <StudentSearchFilters id="student-directory-search" value={search} onChange={(value) => setCriterion('q', value)}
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
              {pagedStudents.map((student) => (
                <tr key={student.id} className="student-directory-row" onClick={(event) => openStudent(event, student)}>
                  <td>
                    {hasAdvisorField(student) ? (
                      <Link className="student-directory-name"
                        to={`/students/${encodeURIComponent(student.id || student.studentId)}${profileSearch}`}>
                        {student.fullName || 'Student details'}
                      </Link>
                    ) : <button
                      type="button"
                      className="student-directory-name"
                      aria-label={`View details for ${student.fullName}`}
                      onClick={() => setSelectedStudent(student)}
                    >
                      {student.fullName || '—'}
                    </button>}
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
