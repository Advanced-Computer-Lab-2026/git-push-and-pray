import { useEffect, useState, useMemo } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { getTranscriptYears, getTranscript, downloadTranscriptPdf } from '../services/transcriptService';
import { useAuth } from '../context/AuthContext';
import { ROLES } from '../constants/roles';
import RecordsBackLink from '../components/students/RecordsBackLink';
import DataTable from '../components/common/DataTable';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/common/States';
import './RecordsPages.css';

const COLUMNS = [
  { key: 'code', header: 'Code' },
  { key: 'name', header: 'Course name' },
  { key: 'creditHours', header: 'Credit hours' },
  { key: 'grade', header: 'Grade' },
];

const SEASONS_ORDER = ['Winter', 'Spring', 'Summer', 'First Makeup', 'Second Makeup'];

export default function TranscriptPage() {
  const { studentId: routeStudentId } = useParams();
  const { user } = useAuth();
  const [years, setYears] = useState([]);
  const [selectedYear, setSelectedYear] = useState('');
  const [transcriptData, setTranscriptData] = useState(null);
  const [loadingYears, setLoadingYears] = useState(false);
  const [loadingTranscript, setLoadingTranscript] = useState(false);
  const [error, setError] = useState('');
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState('');

  useEffect(() => {
    document.title = 'Transcript · GUC Schedule';
  }, []);

  // Advising students see their own transcript; Advisors/Coordinators open a student from their pages.
  const targetStudentId = useMemo(() => {
    if (user?.role === ROLES.ADVISING_STUDENT) return user.id || user._id;
    return routeStudentId || null;
  }, [routeStudentId, user]);

  // Load available academic years
  useEffect(() => {
    let active = true;
    setError('');
    setYears([]);
    setSelectedYear('');
    setTranscriptData(null);

    if (!targetStudentId) return undefined;

    setLoadingYears(true);
    getTranscriptYears(targetStudentId)
      .then((data) => {
        if (active) setYears(data || []);
      })
      .catch((err) => {
        if (active) setError(err.message || 'Failed to load transcript years.');
      })
      .finally(() => {
        if (active) setLoadingYears(false);
      });
    return () => {
      active = false;
    };
  }, [targetStudentId]);

  // Load transcript when year is selected
  useEffect(() => {
    let active = true;
    if (!selectedYear) {
      setTranscriptData(null);
      setLoadingTranscript(false);
      return () => {
        active = false;
      };
    }

    setError('');
    setTranscriptData(null);
    setLoadingTranscript(true);
    getTranscript(targetStudentId, selectedYear)
      .then((data) => {
        if (active) setTranscriptData(data);
      })
      .catch((err) => {
        if (!active) return;
        setTranscriptData(null);
        setError(err.message || 'Failed to load transcript.');
      })
      .finally(() => {
        if (active) setLoadingTranscript(false);
      });
    return () => {
      active = false;
    };
  }, [targetStudentId, selectedYear]);

  // Normalize groups to guarantee order: Winter, Spring, Summer, First Makeup, Second Makeup
  const orderedSections = useMemo(() => {
    if (!transcriptData) return [];
    if (Array.isArray(transcriptData)) {
      const groupMap = new Map(transcriptData.map((g) => [g.season, g.courses || []]));
      return SEASONS_ORDER.filter((season) => groupMap.has(season) && groupMap.get(season).length > 0).map(
        (season) => ({
          season,
          courses: groupMap.get(season),
        })
      );
    }
    return [];
  }, [transcriptData]);

  async function handleDownload() {
    setDownloadError('');
    setDownloading(true);
    try {
      await downloadTranscriptPdf(targetStudentId, selectedYear);
    } catch (err) {
      setDownloadError(err.message || 'Could not download the transcript.');
    } finally {
      setDownloading(false);
    }
  }

  // An advising student only has their own transcript (Req 55): /transcript/<other id> goes to
  // /transcript instead of showing their own data under someone else's URL.
  if (user?.role === ROLES.ADVISING_STUDENT && routeStudentId) return <Navigate to="/transcript" replace />;

  const hasResults = selectedYear && transcriptData && orderedSections.length > 0;
  const allCourses = orderedSections.flatMap((section) => section.courses);
  const totalHours = allCourses.reduce((sum, course) => sum + (Number(course.creditHours) || 0), 0);

  return (
    <section className="records-page">
      <RecordsBackLink />
      <header className="page-header-container">
        <div className="page-title-group">
          <h1>Academic Transcript</h1>
          <p className="page-subtitle">Results by academic year and season.</p>
        </div>
        {hasResults && (
          <button type="button" className="btn-primary" onClick={handleDownload} disabled={downloading}>
            {downloading ? 'Downloading...' : 'Download PDF'}
          </button>
        )}
      </header>

      {!targetStudentId && (
        <p className="muted">
          Open a student from the{' '}
          <Link to={user?.role === ROLES.COORDINATOR ? '/students' : '/advisor/students'}>student list</Link>{' '}
          to view their transcript.
        </p>
      )}

      <div className="records-toolbar">
        <label htmlFor="transcript-year-select">Academic Year:</label>
        <select
          id="transcript-year-select"
          className="form-control"
          value={selectedYear}
          onChange={(e) => {
            setTranscriptData(null);
            setSelectedYear(e.target.value);
          }}
          disabled={!targetStudentId || loadingYears}
        >
          {years.length === 0 ? (
            <option value="">No attended academic years yet</option>
          ) : (
            <>
              <option value="">Select an academic year</option>
              {years.map((year) => (
                <option key={year} value={year}>
                  {year}
                </option>
              ))}
            </>
          )}
        </select>
        {loadingYears && <span className="muted">Loading years...</span>}
      </div>

      {downloadError && <p className="alert-inline" role="alert">{downloadError}</p>}
      {error && <ErrorState title="Transcript unavailable" message={error} />}
      {loadingTranscript && <LoadingSkeleton lines={5} label="Loading transcript" />}

      {!loadingTranscript && selectedYear && transcriptData && orderedSections.length === 0 && (
        <EmptyState title="No results for this year" description="Grades appear here once the term is closed." />
      )}

      {hasResults && !loadingTranscript && (
        <p className="stat-row">
          <span>Seasons: {orderedSections.length}</span>
          <span>Courses: {allCourses.length}</span>
          <span>Credit hours: {totalHours}</span>
        </p>
      )}

      {!loadingTranscript &&
        selectedYear &&
        orderedSections.map((section, index) => (
          <details key={section.season} className="records-group" open={index === 0 || orderedSections.length <= 2}>
            <summary>
              <h3>{section.season}</h3>
              <span className="records-count">{section.courses.length} course{section.courses.length === 1 ? '' : 's'}</span>
            </summary>
            <DataTable
              columns={COLUMNS}
              rows={section.courses}
              getRowKey={(course, rowIndex) => `${course.code}-${rowIndex}`}
              caption={`${section.season} results`}
              pageSize={10}
            />
          </details>
        ))}
    </section>
  );
}
