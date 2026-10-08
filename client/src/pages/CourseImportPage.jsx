import React, { useState, useRef } from 'react';
import { Link } from 'react-router-dom';
import { courseService } from '../services/courseService';
import { Badge } from '../components/common/Badge';
import { successToast, errorToast } from '../services/apiClient'; // Assuming toast exists or using simple alert
import './CourseImport.css';

export default function CourseImportPage() {
  const [file, setFile] = useState(null);
  const [validationResult, setValidationResult] = useState(null);
  const [importStatus, setImportStatus] = useState('idle'); // 'idle', 'validating', 'importing', 'success', 'error'
  const [errorMessage, setErrorMessage] = useState('');
  const fileInputRef = useRef(null);

  const handleFileChange = (e) => {
    const selectedFile = e.target.files[0];
    if (selectedFile) {
      if (selectedFile.type !== 'text/csv' && !selectedFile.name.endsWith('.csv')) {
        setErrorMessage('Please select a valid .csv file.');
        setFile(null);
        return;
      }
      if (selectedFile.size > 2 * 1024 * 1024) {
        setErrorMessage('File size exceeds 2MB limit.');
        setFile(null);
        return;
      }
      setFile(selectedFile);
      setValidationResult(null);
      setErrorMessage('');
      setImportStatus('idle');
    }
  };

  const removeFile = () => {
    setFile(null);
    setValidationResult(null);
    setErrorMessage('');
    setImportStatus('idle');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleValidate = async () => {
    if (!file) return;
    setImportStatus('validating');
    setErrorMessage('');
    try {
      const result = await courseService.validateCourseImport(file);
      setValidationResult(result);
      setImportStatus(result.valid ? 'valid' : 'idle');
    } catch (err) {
      setErrorMessage(err.response?.data?.message || 'Validation failed. Please try again.');
      setImportStatus('error');
    }
  };

  const handleImport = async () => {
    if (!file || !validationResult?.valid) return;
    setImportStatus('importing');
    try {
      const result = await courseService.importCourses(file);
      setImportStatus('success');
      setErrorMessage('');
      // Note: In a real app, we'd show a success toast/modal with result.created/updated
    } catch (err) {
      setErrorMessage(err.response?.data?.message || 'Import failed. Please try again.');
      setImportStatus('error');
    }
  };

  return (
    <div className="import-page">
      <nav className="breadcrumb">
        <Link to="/dashboard">Dashboard</Link> {'>'} <span className="current">Import Courses</span>
      </nav>

      <header className="page-header">
        <h1>Import Courses</h1>
        <p>Bulk upload course records to the catalogue using a CSV file.</p>
      </header>

      <section className="instructions-panel">
        <h3>CSV Contract</h3>
        <div className="table-container">
          <table className="contract-table">
            <thead>
              <tr>
                <th>Column</th>
                <th>Example</th>
                <th>Requirement</th>
              </tr>
            </thead>
            <tbody>
              <tr><td>courseCode</td><td>CSEN 101</td><td>Required, Format "PREFIX 123"</td></tr>
              <tr><td>name</td><td>Intro to CS</td><td>Required, max 120 chars</td></tr>
              <tr><td>creditHours</td><td>3</td><td>Required, 1-10</td></tr>
              <tr><td>courseType</td><td>core</td><td>Required (core, elective, huma)</td></tr>
              <tr><td>faculty</td><td>CS</td><td>Required (CS, DMET, MET)</td></tr>
              <tr><td>recommendedSemester</td><td>1</td><td>Required, 1-10</td></tr>
              <tr><td>offeringSeason</td><td>Winter</td><td>Required (Winter, Spring, Summer)</td></tr>
              <tr><td>prerequisites</td><td>CSEN 101;CSEN 102</td><td>Optional, semicolon separated</td></tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="upload-section">
        <div className="file-picker">
          <label htmlFor="csv-file">Select CSV File</label>
          <div className="input-group">
            <input
              type="file"
              id="csv-file"
              accept=".csv"
              onChange={handleFileChange}
              ref={fileInputRef}
            />
            {file && (
              <button onClick={removeFile} className="btn-remove">Remove</button>
            )}
          </div>
          {file && <p className="file-info">{file.name} ({(file.size / 1024).toFixed(1)} KB)</p>}
        </div>

        {errorMessage && <div className="error-banner" role="alert">{errorMessage}</div>}

        <div className="actions">
          {!validationResult && (
            <button
              onClick={handleValidate}
              disabled={!file || importStatus === 'validating'}
              className="btn-primary"
            >
              {importStatus === 'validating' ? 'Validating...' : 'Validate File'}
            </button>
          )}
          {validationResult?.valid && (
            <button
              onClick={handleImport}
              disabled={importStatus === 'importing'}
              className="btn-success"
            >
              {importStatus === 'importing' ? 'Importing...' : 'Import Courses'}
            </button>
          )}
        </div>
      </section>

      <div aria-live="polite" className="results-region">
        {validationResult && (
          <div className="results-panel">
            <h3>Validation Results</h3>
            {validationResult.valid ? (
              <div className="summary-success">
                <Badge variant="success">Valid</Badge>
                <p>{validationResult.totalRows} rows: {validationResult.toCreate} new courses, {validationResult.toUpdate} updates.</p>
              </div>
            ) : (
              <div className="summary-error">
                <Badge variant="error">Invalid</Badge>
                <p>{validationResult.totalErrors} problems in {validationResult.totalRows} rows. No courses were imported.</p>
                <div className="error-table-container">
                  <table className="error-table">
                    <thead>
                      <tr>
                        <th>Row</th>
                        <th>Column</th>
                        <th>Value</th>
                        <th>Problem</th>
                      </tr>
                    </thead>
                    <tbody>
                      {validationResult.errors.map((err, idx) => (
                        <tr key={idx}>
                            <td className="text-center">{err.row}</td>
                            <td>{err.column}</td>
                            <td><code className="code-val">{err.value}</code></td>
                            <td>{err.message}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {importStatus === 'success' && (
          <div className="success-state">
            <div className="success-icon">✓</div>
            <h2>Import Successful!</h2>
            <p>The course catalogue has been updated.</p>
            <button onClick={removeFile} className="btn-secondary">Import Another File</button>
          </div>
        )}
      </div>

      <style jsx>{`
        .import-page { padding: 2rem; max-width: 1000px; margin: 0 auto; font-family: var(--font-family); }
        .breadcrumb { margin-bottom: 1rem; font-size: 0.9rem; color: var(--muted); }
        .breadcrumb a { color: var(--guc-blue); text-decoration: none; }
        .breadcrumb .current { color: var(--text); font-weight: 600; }
        .page-header { { color: var(--guc-blue); margin-bottom: 0.5rem; }
        .instructions-panel { background: var(--canvas); padding: 1.5rem; border-radius: 12px; margin-bottom: 2rem; border: 1px solid var(--border); }
        .instructions-panel h3 { margin-bottom: 1rem; }
        .table-container { overflow-x: auto; }
        .contract-table { width: 100%; border-collapse: collapse; margin-bottom: 1rem; }
        .contract-table th, .contract-table td { border: 1px solid var(--border); padding: 0.75rem; text-align: left; }
        .contract-table th { background: var(--canvas); }
        .upload-section { background: white; padding: 2rem; border-radius: 12px; box-shadow: 0 4px 12px rgba(0,0,0,0.05); margin-bottom: 2rem; text-align: center; }
        .file-picker { margin-bottom: 1.5rem; }
        .input-group { display: flex; align-items: center; justify-content: center; gap: 1rem; margin-bottom: 0.5rem; }
        .btn-remove { background: none; border: 1px solid var(--error); color: var(--error); cursor: pointer; padding: 0.25rem 0.5rem; border-radius: 4px; }
        .btn-remove:hover { background: var(--error-light); }
        .file-info { font-size: 0.85rem; color: var(--muted); }
        .error-banner { background: var(--error-light); color: var(--error); padding: 1rem; border-radius: 8px; margin: 1rem 0; border: 1px solid var(--error); }
        .actions { display: flex; justify-content: center; gap: 1rem; }
        .btn-primary { background: var(--guc-blue); color: white; border: none; padding: 0.75rem 1.5rem; border-radius: 6px; cursor: pointer; font-weight: 600; }
        .btn-primary:disabled { opacity: 0.5; cursor: not-allowed; }
        .btn-success { background: #28a745; color: white; border: none; padding: 0.75rem 1.5rem; border-radius: 6px; cursor: pointer; font-weight: 600; }
        .btn-success:disabled { opacity: 0.5; cursor: not-allowed; }
        .btn-secondary { background: var(--canvas); color: var(--text); border: 1px solid var(--border); padding: 0.75rem 1.5rem; border-radius: 6px; cursor: pointer; }
        .results-region { margin-top: 2rem; }
        .results-panel { background: white; padding: 1.5rem; border-radius: 12px; box-shadow: 0 4px 12px rgba(0,0,0,0.05); }
        .summary-success { display: flex; align-items: center; gap: 1rem; margin-bottom: 1rem; }
        .summary-error { color: var(--text); }
        .error-table-container { overflow-x: auto; margin-top: 1rem; }
        .error-table { width: 100%; border-collapse: collapse; }
        .error-table th, .error-table td { border: 1px solid var(--border); padding: 0.75rem; text-align: left; }
        .error-table th { background: var(--canvas); }
        .text-center { text-align: center; }
        .code-val { font-family: monospace; background: var(--canvas); padding: 2px 4px; border-radius: 4px; }
      `