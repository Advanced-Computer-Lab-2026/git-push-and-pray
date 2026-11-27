import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import WeeklySchedule from '../components/schedules/WeeklySchedule';
import ScheduleActions from '../components/schedules/ScheduleActions';
import { ROLES, distinctRoleLabel } from '../constants/roles';
import { useAuth } from '../context/AuthContext';
import { getMyWeeklySchedule, getStudentWeeklySchedule, searchStudentsForSchedule } from '../services/weeklyScheduleService';
import './catalogue/ScheduleTemplates.css';
import PageHero from '../components/common/PageHero';
import LoadingState from '../components/common/LoadingState';

const errorText = (error, fallback) => error.response?.data?.message || fallback;

// Req 31: why a schedule is not shown yet, per viewer.
function emptyHint(role, isStudent) {
  if (role === ROLES.ADVISING_STUDENT) return 'Your advisor\'s draft appears here once it is ready for your review.';
  if (isStudent) return 'Your schedule appears here once you are assigned to a standard schedule group.';
  return 'This student has no draft or processed schedule yet.';
}

export default function WeeklySchedulePage() {
  const { user } = useAuth();
  const role = user?.role?.toLowerCase();
  const isStudent = role === ROLES.NORMAL_STUDENT || role === ROLES.ADVISING_STUDENT;
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedId = searchParams.get('student');

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [results, setResults] = useState([]);

  useEffect(() => {
    if (!isStudent && !selectedId) {
      setData(null);
      return;
    }
    setLoading(true);
    setError('');
    const request = isStudent ? getMyWeeklySchedule() : getStudentWeeklySchedule(selectedId);
    request
      .then(setData)
      .catch((requestError) => {
        setData(null);
        setError(errorText(requestError, 'Could not load the schedule.'));
      })
      .finally(() => setLoading(false));
  }, [isStudent, selectedId]);

  useEffect(() => {
    if (isStudent || search.trim().length < 2) {
      setResults([]);
      return undefined;
    }
    const timer = setTimeout(() => {
      searchStudentsForSchedule(search.trim())
        .then(setResults)
        .catch((requestError) => setError(errorText(requestError, 'Could not search students.')));
    }, 300);
    return () => clearTimeout(timer);
  }, [isStudent, search]);

  const openStudent = (studentId) => {
    setSearch('');
    setResults([]);
    setSearchParams({ student: studentId });
  };

  const handleSearchSubmit = async (event) => {
    if (event) event.preventDefault();
    const query = search.trim();
    if (query.length < 2) return;
    setError('');
    try {
      const list = results.length > 0 ? results : await searchStudentsForSchedule(query);
      setResults(list || []);
      if (Array.isArray(list) && list.length > 0) {
        const lower = query.toLowerCase();
        const target =
          list.find(
            (s) =>
              String(s.studentId || '').toLowerCase() === lower ||
              String(s.email || '').toLowerCase() === lower ||
              String(s.fullName || '').toLowerCase() === lower,
          ) || list[0];
        if (target) {
          openStudent(target._id);
        }
      }
    } catch (requestError) {
      setError(errorText(requestError, 'Could not search students.'));
    }
  };

  const hasSchedule = !loading && Boolean(data?.schedule);
  // The PDF endpoint serves the student's own processed schedule only.
  const isProcessed = String(data?.schedule?.status || '').toLowerCase() === 'processed';

  return (
    <section className="page template-page weekly-page">
      <PageHero
        iconPath="/schedules"
        title={isStudent ? 'My weekly schedule' : 'Student weekly schedule'}
        eyebrow=""
      />

      {!isStudent && (
        <div className="weekly-search">
          <div className="field">
            <span>Find a student (ID, name or GUC email)</span>
            <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center', width: '100%' }}>
              <input
                type="search"
                style={{ flex: 1 }}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    handleSearchSubmit(event);
                  }
                }}
                placeholder="e.g. 58-30001 or Ahmed"
              />
              <button
                type="button"
                className="btn-primary"
                style={{ minHeight: '41px', padding: '0 1.35rem', flexShrink: 0 }}
                onClick={handleSearchSubmit}
              >
                Enter
              </button>
            </div>
          </div>
          {results.length > 0 && (
            <table>
              <thead>
                <tr><th>Student ID</th><th>Name</th><th>Type</th><th>Major</th><th>Semester</th><th></th></tr>
              </thead>
              <tbody>
                {results.map((student) => (
                  <tr key={student._id}>
                    <td>{student.studentId}</td>
                    <td>{student.fullName}</td>
                    <td>{student.studentType}</td>
                    <td>{student.major}</td>
                    <td>{student.currentSemester}</td>
                    <td><button type="button" className="btn-primary btn-small" onClick={() => openStudent(student._id)}>View schedule</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {search.trim().length >= 2 && results.length === 0 && <p className="hint">No matching students you are allowed to view.</p>}
          {!selectedId && search.trim().length < 2 && <p className="hint">Type at least 2 characters to search.</p>}
        </div>
      )}

      {error && <p className="alert error">{error}</p>}
      {loading && <LoadingState as="p" compact className="hint" label="Loading schedule" />}

      {!loading && data && (
        <>
          <div className="weekly-student">
            <div className="weekly-identity">
              <strong>{data.student.fullName}</strong>
              <div className="weekly-identity-meta">
                {[distinctRoleLabel(data.student.fullName, data.student.studentType), data.student.studentId, data.student.major,
                  data.student.currentSemester != null && `Semester ${data.student.currentSemester}`]
                  .filter(Boolean).map((value, index) => <span key={index}>{value}</span>)}
              </div>
            </div>
            {hasSchedule && <ScheduleActions showDownload={isStudent}
              downloadDisabledReason={isProcessed ? '' : 'available once your schedule is processed'} />}
          </div>

          {data.schedule
            ? <WeeklySchedule schedule={data.schedule} />
            : (
              // Req 31: a friendly empty state, never an error or a blank page.
              <div className="weekly-empty" role="status">
                <p><strong>No schedule available yet</strong></p>
                <p className="hint">{emptyHint(role, isStudent)}</p>
              </div>
            )}
        </>
      )}
    </section>
  );
}
