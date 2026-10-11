import { useEffect, useState, useMemo } from 'react';
import { useParams } from 'react-router-dom';
import { getTranscriptYears, getTranscript, downloadTranscriptPdf } from '../services/transcriptService';
import { useAuth } from '../context/AuthContext';
import { ROLES } from '../constants/roles';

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

  // Advising students see their own transcript; Advisors/Coordinators open a student from their pages.
  const targetStudentId = useMemo(() => {
    if (user?.role === ROLES.ADVISING_STUDENT) return user.id || user._id;
    return routeStudentId || null;
  }, [routeStudentId, user]);

  // Load available academic years
  useEffect(() => {
    setError('');
    setYears([]);
    setSelectedYear('');
    setTranscriptData(null);

    if (!targetStudentId) {
      setError('No student specified. Please select a student or log in as an advising student.');
      return;
    }

    setLoadingYears(true);
    getTranscriptYears(targetStudentId)
      .then((data) => {
        setYears(data || []);
      })
      .catch((err) => {
        setError(err.message || 'Failed to load transcript years.');
      })
      .finally(() => {
        setLoadingYears(false);
      });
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
  return (
    <div style={{ padding: '1.5rem', maxWidth: '900px' }}>
      <h2>Academic Transcript</h2>

      <div style={{ marginBottom: '1.5rem' }}>
        <label htmlFor="transcript-year-select" style={{ marginRight: '0.75rem', fontWeight: 600 }}>
          Academic Year:
        </label>
        <select
          id="transcript-year-select"
          value={selectedYear}
          onChange={(e) => {
            setTranscriptData(null);
            setSelectedYear(e.target.value);
          }}
          style={{ padding: '0.4rem 0.8rem', minWidth: '220px' }}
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
        {loadingYears && <span style={{ marginLeft: '1rem', color: '#666' }}>Loading years...</span>}
      </div>

      {selectedYear && transcriptData && orderedSections.length > 0 && (
        <button
          type="button"
          onClick={handleDownload}
          disabled={downloading}
          style={{ marginLeft: '1rem', padding: '0.4rem 1rem', cursor: 'pointer' }}
        >
          {downloading ? 'Downloading...' : 'Download PDF'}
        </button>
      )}
{downloadError && (
  <p style={{ color: '#b91c1c', marginTop: '0.5rem' }}>{downloadError}</p>
)}

      {error && (
        <div
          role="alert"
          style={{
            color: '#b91c1c',
            backgroundColor: '#fef2f2',
            border: '1px solid #fecaca',
            padding: '0.75rem 1rem',
            borderRadius: '4px',
            marginBottom: '1rem',
          }}
        >
          {error}
        </div>
      )}

      {loadingTranscript && <p style={{ color: '#666' }}>Loading transcript...</p>}

      {!loadingTranscript && selectedYear && transcriptData && orderedSections.length === 0 && (
        <p style={{ fontStyle: 'italic', color: '#666' }}>No results for this year</p>
      )}

      {!loadingTranscript &&
        selectedYear &&
        orderedSections.map((section) => (
          <section key={section.season} style={{ marginBottom: '2rem' }}>
            <h3 style={{ borderBottom: '2px solid #e2e8f0', paddingBottom: '0.3rem', marginBottom: '0.75rem' }}>
              {section.season}
            </h3>
            <table
              border="1"
              cellPadding="8"
              style={{
                width: '100%',
                borderCollapse: 'collapse',
                borderColor: '#cbd5e1',
                textAlign: 'left',
              }}
            >
              <thead>
                <tr style={{ backgroundColor: '#f8fafc' }}>
                  <th style={{ width: '20%' }}>Code</th>
                  <th style={{ width: '45%' }}>Course name</th>
                  <th style={{ width: '15%' }}>Credit hours</th>
                  <th style={{ width: '20%' }}>Grade</th>
                </tr>
              </thead>
              <tbody>
                {section.courses.map((course) => (
                  <tr key={course.code}>
                    <td>{course.code}</td>
                    <td>{course.name}</td>
                    <td>{course.creditHours}</td>
                    <td>{course.grade}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ))}
    </div>
  );
}
