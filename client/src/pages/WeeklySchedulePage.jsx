import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import WeeklySchedule from '../components/schedules/WeeklySchedule';
import DataTable from '../components/common/DataTable';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/common/States';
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

  const columns = [
    { key: 'studentId', header: 'Student ID' },
    { key: 'fullName', header: 'Name' },
    { key: 'studentType', header: 'Type' },
    { key: 'major', header: 'Major' },
    { key: 'currentSemester', header: 'Semester' },
    {
      key: 'action',
      header: 'Action',
      render: (student) => (
        <button type="button" className="btn-primary btn-sm" onClick={() => openStudent(student._id)}>View schedule</button>
      ),
    },
  ];

  return (
    <section className="page template-page">
      <h1>{isStudent ? 'My weekly schedule' : 'Student weekly schedule'}</h1>

      {!isStudent && (
        <div className="weekly-search">
          <label className="field">Find a student (ID, name or GUC email)
            <input type="search" className="form-control" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="e.g. 58-30001 or Ahmed" />
          </label>
          {results.length > 0 && <DataTable columns={columns} rows={results} getRowKey={(student) => student._id} caption="Matching students" pageSize={5} />}
          {search.trim().length >= 2 && results.length === 0 && <p className="hint">No matching students you are allowed to view.</p>}
          {!selectedId && search.trim().length < 2 && <p className="hint">Type at least 2 characters to search.</p>}
        </div>
      )}

      {error && <ErrorState title="Schedule unavailable" message={error} />}
      {loading && <LoadingSkeleton lines={5} label="Loading schedule" />}

      {!loading && data && (
        <>
          <div className="weekly-student">
            <strong>{data.student.fullName}</strong>
            <span>{data.student.studentId}</span>
            <span>{data.student.studentType}</span>
            <span>{data.student.major} · semester {data.student.currentSemester}</span>
            {isStudent && data.schedule && (
              <Link to="/my-schedule" className="btn-secondary btn-sm">Print or download as PDF</Link>
            )}
          </div>

          {data.schedule
            ? <WeeklySchedule schedule={data.schedule} />
            : (
              // Req 31: a friendly empty state, never an error or a blank page.
              <EmptyState title="No schedule available yet" description={emptyHint(role, isStudent)} />
            )}
        </>
      )}
    </section>
  );
}
