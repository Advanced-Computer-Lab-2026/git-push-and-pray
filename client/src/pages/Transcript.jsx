// Req 55 - select an attended academic year and view its transcript
// Req 56 - download the displayed transcript as a PDF
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { downloadTranscript, fetchTranscript, fetchTranscriptYears } from '../api/academicApi.js';
import BackButton from '../components/BackButton.jsx';
import useFetch from '../hooks/useFetch.js';
import '../styles/scheduling.css';

export default function Transcript() {
  const { studentId = 'me' } = useParams();
  const [academicYear, setAcademicYear] = useState('');
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState('');

  const years = useFetch(() => fetchTranscriptYears(studentId), [studentId]);
  const transcript = useFetch(
    () => (academicYear ? fetchTranscript(studentId, academicYear) : Promise.resolve(null)),
    [studentId, academicYear],
  );

  const handleDownload = async () => {
    setDownloading(true);
    setDownloadError('');
    try {
      await downloadTranscript(studentId, academicYear);
    } catch {
      setDownloadError('Could not download the transcript. Please try again.');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <main className="page">
      <BackButton />
      <h2>Transcript</h2>

      {years.loading && <p role="status">Loading academic years…</p>}
      {years.error && (
        <p role="alert" className="alert">
          {years.error}
        </p>
      )}

      {years.data && (
        <>
          <p className="muted">
            {years.data.student.fullName} ({years.data.student.studentId})
          </p>

          {years.data.academicYears.length === 0 ? (
            <p>No results have been recorded yet.</p>
          ) : (
            <>
              <label htmlFor="year-select">Academic year</label>
              <select
                id="year-select"
                className="input"
                value={academicYear}
                onChange={(event) => setAcademicYear(event.target.value)}
              >
                <option value="">— Choose an academic year —</option>
                {years.data.academicYears.map((year) => (
                  <option key={year} value={year}>
                    {year}
                  </option>
                ))}
              </select>
            </>
          )}
        </>
      )}

      {transcript.loading && academicYear && <p role="status">Loading transcript…</p>}
      {transcript.error && (
        <p role="alert" className="alert">
          {transcript.error}
        </p>
      )}

      {transcript.data && (
        <div className="card">
          <div className="toolbar">
            <h3>Academic year {transcript.data.academicYear}</h3>
            <button type="button" className="btn" onClick={handleDownload} disabled={downloading}>
              {downloading ? 'Preparing PDF…' : 'Download PDF'}
            </button>
          </div>
          {downloadError && (
            <p role="alert" className="alert">
              {downloadError}
            </p>
          )}

          {transcript.data.sections.map((section) => (
            <section key={section.season}>
              <h4>{section.season}</h4>
              <div className="table-scroll">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Code</th>
                      <th>Course</th>
                      <th>Credit hours</th>
                      <th>Grade</th>
                    </tr>
                  </thead>
                  <tbody>
                    {section.courses.map((c) => (
                      <tr key={c.courseCode}>
                        <td>{c.courseCode}</td>
                        <td>{c.courseName}</td>
                        <td>{c.creditHours}</td>
                        <td>{c.grade}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="muted">Credit hours: {section.creditHours}</p>
            </section>
          ))}
        </div>
      )}
    </main>
  );
}
