import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import WeeklySchedule from '../components/schedules/WeeklySchedule';
import ScheduleActions from '../components/schedules/ScheduleActions';
import { ROLES } from '../constants/roles';
import { useAuth } from '../context/AuthContext';
import { getMyWeeklySchedule, getStudentWeeklySchedule, searchStudentsForSchedule } from '../services/weeklyScheduleService';
import './catalogue/ScheduleTemplates.css';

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

  const hasSchedule = !loading && Boolean(data?.schedule);
  // The PDF endpoint serves the student's own processed schedule only.
  const isProcessed = String(data?.schedule?.status || '').toLowerCase() === 'processed';

  return (
    <section className="page template-page weekly-page">
      <header className="weekly-page-header">
        <div className="weekly-page-titles">
          <h1>{isStudent ? 'My weekly schedule' : 'Student weekly schedule'}</h1>
          <p className="weekly-page-subtitle">
            {isStudent
              ? 'Your sessions for the week, by day. Print it or save a PDF copy.'
              : 'Search for a student to open their weekly timetable.'}
          </p>
        </div>
        {hasSchedule && (
          <ScheduleActions
            showDownload={isStudent}
            downloadDisabledReason={isProcessed ? '' : 'available once your schedule is processed'}
          />
        )}
      </header>

      {!isStudent && (
        <div className="weekly-search">
          <label className="field">Find a student (ID, name or GUC email)
            <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="e.g. 58-30001 or Ahmed" />
          </label>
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
      {loading && <p className="hint">Loading schedule…</p>}

      {!loading && data && (
        <>
          <div className="weekly-student">
            <strong>{data.student.fullName}</strong>
            <span>{data.student.studentId}</span>
            <span>{data.student.studentType}</span>
            <span>{data.student.major} · semester {data.student.currentSemester}</span>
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
