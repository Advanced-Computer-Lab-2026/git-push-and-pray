import { useEffect, useRef, useState } from 'react';
import { courseService } from '../services/courseService';
import './CourseImportPage.css';
import PageHero from '../components/common/PageHero';
import LoadingState from '../components/common/LoadingState';

const CONTRACT_ROWS = [
  { column: 'courseCode', example: 'CSEN 301', rule: 'Required. Prefix, space, 3-4 digits (e.g. CHEMp 102). Case preserved.' },
  { column: 'name', example: 'Data Structures', rule: 'Required, max 120 characters.' },
  { column: 'creditHours', example: '6', rule: 'Required positive integer from 1 to 12.' },
  { column: 'courseType', example: 'core', rule: 'Required: core, elective, or huma.' },
  { column: 'faculty', example: 'MET', rule: 'Required: CS, DMET, or MET (MET = common to both majors).' },
  { column: 'recommendedSemester', example: '3', rule: 'Required 1-10 for core/huma. May be blank for electives.' },
  { column: 'offeringSeason', example: 'Winter', rule: 'Required: Winter, Spring, or Summer.' },
  { column: 'prerequisites', example: 'CSEN 202;CSEN 301', rule: 'Optional. Separate codes with semicolons. Each code must exist in the catalogue or this file.' },
];

function formatBytes(size) {
  if (size < 1024) return `${size} B`;
  return `${(size / 1024).toFixed(1)} KB`;
}

export default function CourseImportPage() {
  const [file, setFile] = useState(null);
  const [validationResult, setValidationResult] = useState(null);
  const [importResult, setImportResult] = useState(null);
  const [status, setStatus] = useState('idle');
  const [errorMessage, setErrorMessage] = useState('');
  const [showContract, setShowContract] = useState(false);
  const fileInputRef = useRef(null);
  const contractTriggerRef = useRef(null);
  const restoreContractFocus = useRef(false);
  const summaryRef = useRef(null);

  useEffect(() => {
    document.title = 'Import Courses · Nazamly';
  }, []);

  useEffect(() => {
    if ((validationResult || importResult || errorMessage) && summaryRef.current) {
      summaryRef.current.focus();
    }
  }, [validationResult, importResult, errorMessage, status]);

  useEffect(() => {
    if (!showContract && restoreContractFocus.current) {
      contractTriggerRef.current?.focus();
      restoreContractFocus.current = false;
    }
  }, [showContract]);

  const resetResults = () => {
    setValidationResult(null);
    setImportResult(null);
    setErrorMessage('');
    setStatus('idle');
  };

  const handleFileChange = (e) => {
    const selected = e.target.files?.[0];
    if (!selected) return;
    if (!selected.name.toLowerCase().endsWith('.csv')) {
      setFile(null);
      setErrorMessage('Please choose a .csv file.');
      setValidationResult(null);
      setImportResult(null);
      setStatus('error');
      return;
    }
    if (selected.size > 2 * 1024 * 1024) {
      setFile(null);
      setErrorMessage('File size exceeds the 2 MB limit.');
      setValidationResult(null);
      setImportResult(null);
      setStatus('error');
      return;
    }
    setFile(selected);
    resetResults();
  };

  const removeFile = () => {
    setFile(null);
    resetResults();
    if (fileInputRef.current) fileInputRef.current.value = '';
    fileInputRef.current?.focus();
  };

  const closeContract = () => {
    restoreContractFocus.current = true;
    setShowContract(false);
  };

  const handleValidate = async () => {
    if (!file) return;
    setStatus('validating');
    setErrorMessage('');
    setImportResult(null);
    try {
      const result = await courseService.validateCourseImport(file);
      setValidationResult(result);
      setStatus(result.valid ? 'valid' : 'invalid');
    } catch (err) {
      setValidationResult(null);
      setErrorMessage(err.response?.data?.message || 'Validation failed. Check the file and try again.');
      setStatus('error');
    }
  };

  const handleImport = async () => {
    if (!file) return;
    setStatus('importing');
    setErrorMessage('');
    try {
      const result = await courseService.importCourses(file);
      setImportResult(result);
      setStatus('success');
    } catch (err) {
      const payload = err.response?.data?.data;
      if (payload?.errors) setValidationResult(payload);
      setErrorMessage(err.response?.data?.message || 'Import failed. You can retry without leaving this page.');
      setStatus('error');
    }
  };

  const problemCount = validationResult?.totalErrors ?? validationResult?.errors?.length ?? 0;
  const problemRows = validationResult?.rowsWithErrors
    ?? new Set((validationResult?.errors || []).map((item) => item.row)).size;
  const importDisabled = status === 'importing' || status === 'success' || !validationResult?.valid;

  return (
    <div className="import-page">
      <PageHero
        title="Import courses"
        subtitle="Upload a UTF-8 CSV to add courses or update existing course codes. Validation must pass before any rows are imported."
        actions={(
          <button
            ref={contractTriggerRef}
            type="button"
            className="course-import-info"
            aria-label={showContract ? 'Hide CSV contract' : 'Show CSV contract'}
            aria-expanded={showContract}
            aria-controls="course-import-contract"
            onClick={() => setShowContract((isOpen) => !isOpen)}
            title={showContract ? 'Hide CSV contract' : 'Show CSV contract'}
          >
            <svg className="course-import-info-glyph" viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
              <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.75" />
              <path d="M12 11v5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              <circle cx="12" cy="7.75" r="1" fill="currentColor" />
            </svg>
          </button>
        )}
      />

      <section
        id="course-import-contract"
        className="instructions-panel"
        aria-labelledby="csv-contract-heading"
        hidden={!showContract}
      >
        <div className="contract-panel-heading">
          <div>
            <h2 id="csv-contract-heading">CSV contract</h2>
          </div>
          <button type="button" className="btn-secondary contract-close" onClick={closeContract}>
            Close
          </button>
        </div>
        <p className="contract-intro">
          Include a header row. Column names are case-insensitive and may appear in any order.
          Separate prerequisite codes with semicolons, for example <code>CSEN 202;CSEN 301</code>.
        </p>
        <div className="table-container">
          <table className="contract-table">
            <thead>
              <tr>
                <th scope="col">Column</th>
                <th scope="col">Example</th>
                <th scope="col">Requirement</th>
              </tr>
            </thead>
            <tbody>
              {CONTRACT_ROWS.map((row) => (
                <tr key={row.column}>
                  <td><code>{row.column}</code></td>
                  <td>{row.example}</td>
                  <td>{row.rule}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="example-row">
          Example row:{' '}
          <code>CSEN 301,Data Structures,6,core,CS,3,Winter,CSEN 202</code>
        </p>
      </section>

      <section className="upload-section" aria-labelledby="upload-heading" aria-busy={status === 'validating' || status === 'importing'}>
        <div className="upload-heading">
          <div className="upload-title-group">
            <span className="upload-file-mark" aria-hidden="true">CSV</span>
            <div>
              <h2 id="upload-heading">Choose a course file</h2>
              <p className="upload-summary">Select the catalogue file you want to validate and import.</p>
            </div>
          </div>
          <span className="upload-file-limit">UTF-8 CSV <span>Up to 2 MB</span></span>
        </div>

        <div className="file-picker">
          <label htmlFor="csv-file">CSV file</label>
          <div className="input-group">
            <input
              type="file"
              id="csv-file"
              accept=".csv,text/csv"
              aria-describedby="course-import-file-guidance"
              onChange={handleFileChange}
              ref={fileInputRef}
              className="course-import-file-input"
            />
            {file && (
              <button type="button" onClick={removeFile} className="btn-remove">
                Remove file
              </button>
            )}
          </div>
          {file && (
            <div className="file-info" role="status">
              <span className="file-info-mark" aria-hidden="true">CSV</span>
              <span className="file-info-details">
                <strong>{file.name}</strong>
                <span>{formatBytes(file.size)} selected</span>
              </span>
            </div>
          )}
          <p id="course-import-file-guidance" className="file-guidance">
            Choose a .csv file. Files larger than 2 MB are not accepted.
          </p>
        </div>

        <div className="import-action-row">
          <p className="import-action-note">Validate the file first. If any row has an error, nothing is imported.</p>
          <div className="actions">
            <button
              type="button"
              onClick={handleValidate}
              disabled={!file || status === 'validating' || status === 'importing'}
              className="btn-primary"
            >
              {status === 'validating' ? 'Validating…' : 'Validate file'}
            </button>
            <button
              type="button"
              onClick={handleImport}
              disabled={importDisabled}
              className="btn-success"
            >
              {status === 'importing' ? 'Importing…' : 'Import courses'}
            </button>
          </div>
        </div>
        {status === 'validating' && <LoadingState as="p" compact className="import-progress" label="Checking CSV rows" />}
        {status === 'importing' && <LoadingState as="p" compact className="import-progress" label="Applying course updates" />}
      </section>

      <div className="results-region" aria-live="polite" aria-atomic="true">
        <div
          ref={summaryRef}
          tabIndex={-1}
          className="results-focus"
        >
          {errorMessage && (
            <div className="error-banner" role="alert">
              <p>{errorMessage}</p>
              {status === 'error' && file && (
                <button type="button" className="btn-secondary" onClick={validationResult?.valid ? handleImport : handleValidate}>
                  Retry
                </button>
              )}
            </div>
          )}

          {validationResult && status !== 'success' && (
            <div className={`results-panel ${validationResult.valid ? 'is-valid' : 'is-invalid'}`}>
              <h2>Validation results</h2>
              {validationResult.valid ? (
                <p>
                  {validationResult.totalRows} rows: {validationResult.toCreate} new courses, {validationResult.toUpdate} updates to existing courses.
                </p>
              ) : (
                <>
                  <p>
                    {problemCount} {problemCount === 1 ? 'problem' : 'problems'} in {problemRows} {problemRows === 1 ? 'row' : 'rows'}. No courses were imported.
                  </p>
                  <div className="error-table-container">
                    <table className="error-table">
                      <thead>
                        <tr>
                          <th scope="col">Row</th>
                          <th scope="col">Column</th>
                          <th scope="col">Value</th>
                          <th scope="col">Problem</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(validationResult.errors || []).map((err, idx) => (
                          <tr key={`${err.row}-${err.column}-${idx}`}>
                            <td>{err.row}</td>
                            <td>{err.column}</td>
                            <td><code>{err.value || '—'}</code></td>
                            <td>{err.message}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          )}

          {status === 'success' && importResult && (
            <div className="success-state">
              <h2>Import finished</h2>
              <p>
                Created {importResult.created} course{importResult.created === 1 ? '' : 's'} and updated {importResult.updated}.
                Total rows applied: {importResult.total}.
              </p>
              <button type="button" className="btn-secondary" onClick={removeFile}>
                Import another file
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
