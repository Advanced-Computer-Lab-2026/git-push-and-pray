import { useEffect, useState, useCallback, useMemo } from 'react';
import { listStudents, assignAdvisor } from '../services/studentService';
import { listAdvisors } from '../services/advisorService';
import AdvisorAdminTabs from '../components/advising/AdvisorAdminTabs';
import DataTable from '../components/common/DataTable';
import StatusChip from '../components/common/StatusChip';
import { ErrorState, LoadingSkeleton } from '../components/common/States';
import { useToast } from '../components/common/Toast';
import './forms.css';

const apiMessage = (error, fallback) => error?.response?.data?.message || error?.message || fallback;

export default function AssignAdvisor() {
  const { notify } = useToast();

  // Data states
  const [students, setStudents] = useState([]);
  const [advisors, setAdvisors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [dataError, setDataError] = useState('');

  // Selection states
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [selectedAdvisorId, setSelectedAdvisorId] = useState('');
  const [confirmed, setConfirmed] = useState(false);

  // Form submission states
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  // Table filters & search
  const [searchTerm, setSearchTerm] = useState('');
  const [filterRole, setFilterRole] = useState('all'); // 'all', 'unassigned', 'assigned'

  // Fetch both students and advisors
  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      setDataError('');
      // Req 14: advisors are assigned to advising students only, and only active advisors can be chosen.
      const [studentsRes, advisorsRes] = await Promise.all([
        listStudents({ studentType: 'advising-student' }),
        listAdvisors(),
      ]);

      setStudents((studentsRes?.data || []).filter((s) => s.studentType === 'Advising Student'));
      setAdvisors(
        (advisorsRes?.data || []).filter(
          (a) => (a.advisingStatus || 'active') === 'active' && a.accountStatus !== 'inactive',
        ),
      );
    } catch (err) {
      setDataError(apiMessage(err, 'Failed to load students or advisors.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    document.title = 'Assign advisor · GUC Schedule';
    fetchData();
  }, [fetchData]);

  // Selected student object
  const selectedStudent = useMemo(() => {
    if (!selectedStudentId) return null;
    return students.find((s) => s.id === selectedStudentId || s.studentId === selectedStudentId) || null;
  }, [students, selectedStudentId]);

  // Selected advisor object
  const selectedAdvisor = useMemo(() => {
    if (!selectedAdvisorId) return null;
    return advisors.find(
      (a) => a._id === selectedAdvisorId || a.email === selectedAdvisorId
    ) || null;
  }, [advisors, selectedAdvisorId]);

  // Reassignment logic checks
  const isAlreadyAssigned = useMemo(() => {
    if (!selectedStudent || !selectedAdvisor) return false;
    const currentAdvisorId = selectedStudent.advisorId;
    return Boolean(currentAdvisorId) && String(currentAdvisorId) === String(selectedAdvisor._id);
  }, [selectedStudent, selectedAdvisor]);

  const isReassigning = useMemo(() => {
    if (!selectedStudent || !selectedAdvisor) return false;
    return Boolean(selectedStudent.advisorId) && !isAlreadyAssigned;
  }, [selectedStudent, selectedAdvisor, isAlreadyAssigned]);

  // Filtered student list for directory table
  const filteredStudents = useMemo(() => {
    return students.filter((s) => {
      const name = (s.fullName || '').toLowerCase();
      const email = (s.email || '').toLowerCase();
      const id = (s.studentId || '').toLowerCase();
      const query = searchTerm.trim().toLowerCase();

      const matchesSearch = !query || name.includes(query) || email.includes(query) || id.includes(query);
      if (!matchesSearch) return false;

      const hasAdvisor = Boolean(s.advisorId);

      if (filterRole === 'unassigned') return !hasAdvisor;
      if (filterRole === 'assigned') return hasAdvisor;

      return true;
    });
  }, [students, searchTerm, filterRole]);

  // Handle student quick select from directory
  const handleSelectStudent = (student) => {
    setSelectedStudentId(student.id);
    setSelectedAdvisorId('');
    setConfirmed(false);
    setSubmitError('');
    setSuccessMessage('');
    window.scrollTo({ top: 0, behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };

  // Submit assignment / reassignment
  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!selectedStudent || !selectedAdvisor || !confirmed || isAlreadyAssigned) return;

    setSubmitting(true);
    setSubmitError('');
    setSuccessMessage('');

    try {
      const targetId = selectedStudent.id;
      const res = await assignAdvisor(targetId, {
        advisorId: selectedAdvisor._id,
        advisorEmail: selectedAdvisor.email,
      });

      const studentName = selectedStudent.fullName || selectedStudent.studentId;
      const advisorName = selectedAdvisor.fullName || selectedAdvisor.email;

      const doneMessage = isReassigning
        ? `Successfully reassigned ${studentName} to Advisor ${advisorName}.`
        : `Successfully assigned ${advisorName} as advisor for ${studentName}.`;
      setSuccessMessage(doneMessage);
      notify(doneMessage);

      // Reset selection and reload list
      setSelectedAdvisorId('');
      setConfirmed(false);
      await fetchData();

      // Keep student selected to show updated advisor status
      if (res.data) {
        setSelectedStudentId(res.data._id);
      }
    } catch (err) {
      setSubmitError(apiMessage(err, 'Failed to assign advisor to student.'));
    } finally {
      setSubmitting(false);
    }
  };

  const disabledSubmit = !selectedStudent || !selectedAdvisor || !confirmed || submitting || isAlreadyAssigned;
  const columns = [
    { key: 'studentId', header: 'Student ID' },
    {
      key: 'fullName',
      header: 'Full Name',
      render: (s) => (
        <>
          <div>{s.fullName || 'N/A'}</div>
          <div className="field-hint">{s.email || ''}</div>
        </>
      ),
    },
    { key: 'major', header: 'Major', render: (s) => s.major || '—' },
    {
      key: 'advisor',
      header: 'Current Advisor',
      render: (s) => (s.advisorId
        ? <StatusChip tone="success">{s.assignedAdvisor?.fullName || s.advisor || 'Assigned'}</StatusChip>
        : <StatusChip tone="warning">Unassigned</StatusChip>),
    },
    { key: 'semester', header: 'Semester', render: (s) => s.currentSemester ?? '—' },
    {
      key: 'action',
      header: 'Action',
      render: (s) => (
        <button type="button" className="btn-secondary btn-sm" onClick={() => handleSelectStudent(s)}>
          {s.advisorId ? 'Reassign' : 'Assign'}
        </button>
      ),
    },
  ];

  return (
    <section className="page form-page wide">
      <AdvisorAdminTabs />

      <header className="page-header-container">
        <div className="page-title-group">
          <h1>Assign or Reassign Advisor</h1>
          <p className="page-subtitle">
            Select an advising student and allocate or reassign an active GUC advisor. All reassignments are tracked in the student&apos;s advising history.
          </p>
        </div>
      </header>

      {dataError && <ErrorState title="Could not load data" message={dataError} onRetry={fetchData} />}
      {successMessage && <p role="status" className="form-success">✓ {successMessage}</p>}

      <section className="form-section" aria-labelledby="assignment-workspace">
        <h2 id="assignment-workspace">Assignment workspace</h2>

        {loading ? (
          <LoadingSkeleton lines={4} label="Loading students and active advisors" />
        ) : (
          <form onSubmit={handleSubmit} className="form-stack" noValidate>
            <div className="field-grid-2">
              {/* Step 1: select student */}
              <div className="field-stack">
                <label htmlFor="student-select">Step 1: Select Student <span aria-hidden="true">*</span></label>
                <select
                  id="student-select"
                  className="form-control"
                  value={selectedStudentId}
                  onChange={(e) => {
                    setSelectedStudentId(e.target.value);
                    setConfirmed(false);
                    setSubmitError('');
                  }}
                >
                  <option value="">-- Choose an advising student --</option>
                  {students.map((s) => {
                    const currentAdv = s.assignedAdvisor?.fullName ? `(Advisor: ${s.assignedAdvisor.fullName})` : '(Unassigned)';
                    return (
                      <option key={s.id} value={s.id}>
                        {s.studentId} - {s.fullName} {currentAdv}
                      </option>
                    );
                  })}
                </select>

                {selectedStudent ? (
                  <div className="selection-detail">
                    <p className="selection-title">
                      <strong>{selectedStudent.fullName || 'Student'}</strong>
                      <StatusChip tone="info">Advising Student</StatusChip>
                    </p>
                    <p><strong>ID:</strong> {selectedStudent.studentId} • <strong>Email:</strong> {selectedStudent.email || 'N/A'}</p>
                    {selectedStudent.major && (
                      <p>
                        <strong>Major:</strong> {selectedStudent.major}
                        {selectedStudent.currentSemester ? ` • Semester ${selectedStudent.currentSemester}` : ''}
                      </p>
                    )}
                    <p>
                      <strong>Current Advisor: </strong>
                      {selectedStudent.assignedAdvisor ? (
                        <span>{selectedStudent.assignedAdvisor.fullName} ({selectedStudent.assignedAdvisor.email})</span>
                      ) : (
                        <StatusChip tone="warning">Unassigned (No advisor)</StatusChip>
                      )}
                    </p>
                  </div>
                ) : (
                  <span className="field-hint">Pick an advising student or choose one from the list below.</span>
                )}
              </div>

              {/* Step 2: select advisor */}
              <div className="field-stack">
                <label htmlFor="advisor-select">Step 2: Select Advisor <span aria-hidden="true">*</span></label>
                <select
                  id="advisor-select"
                  className="form-control"
                  value={selectedAdvisorId}
                  onChange={(e) => {
                    setSelectedAdvisorId(e.target.value);
                    setConfirmed(false);
                    setSubmitError('');
                  }}
                  disabled={!selectedStudent}
                >
                  <option value="">-- Choose an active advisor --</option>
                  {advisors.map((adv) => (
                    <option key={adv._id} value={adv._id}>
                      {adv.fullName} ({adv.email})
                    </option>
                  ))}
                </select>

                {selectedAdvisor ? (
                  <div className="selection-detail">
                    <p className="selection-title">
                      <strong>{selectedAdvisor.fullName}</strong>
                      <StatusChip tone="success">Active Advisor</StatusChip>
                    </p>
                    <p><strong>Email:</strong> {selectedAdvisor.email}</p>
                    {isAlreadyAssigned ? (
                      <p className="form-note">This advisor is <strong>already assigned</strong> to the selected student.</p>
                    ) : isReassigning ? (
                      <p className="form-note">
                        <strong>Reassignment:</strong> This will replace <em>{selectedStudent.assignedAdvisor?.fullName || 'the current advisor'}</em> with <em>{selectedAdvisor.fullName}</em> and
                      </p>
                    ) : (
                      <p className="form-note">
                        <strong>New Assignment:</strong> <em>{selectedAdvisor.fullName}</em> will be designated as the academic advisor.
                      </p>
                    )}
                  </div>
                ) : (
                  <span className="field-hint">Active advisors list loaded from GUC staff directory.</span>
                )}
              </div>
            </div>

            {submitError && <p role="alert" className="form-error">{submitError}</p>}

            {/* Step 3: confirmation and submit */}
            <label className="check-pill">
              <input
                type="checkbox"
                id="confirm-assignment"
                checked={confirmed}
                disabled={!selectedStudent || !selectedAdvisor || isAlreadyAssigned}
                onChange={(e) => setConfirmed(e.target.checked)}
              />
              <span>
                I confirm {isReassigning ? 'reassigning' : 'assigning'} advisor{' '}
                <strong>{selectedAdvisor?.fullName || 'selected advisor'}</strong> to{' '}
                <strong>{selectedStudent?.fullName || selectedStudent?.studentId || 'selected student'}</strong>.
              </span>
            </label>

            <div className="sticky-submit">
              {(selectedStudent || selectedAdvisor) && (
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => {
                    setSelectedStudentId('');
                    setSelectedAdvisorId('');
                    setConfirmed(false);
                    setSubmitError('');
                    setSuccessMessage('');
                  }}
                >
                  Clear Selection
                </button>
              )}
              <button type="submit" id="submit-assign-advisor" className="btn-primary" disabled={disabledSubmit}>
                {submitting ? 'Updating...' : isReassigning ? 'Reassign Advisor' : 'Assign Advisor'}
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Student directory + quick actions */}
      <section className="form-section" aria-labelledby="advising-students-heading">
        <div className="section-head">
          <div>
            <h2 id="advising-students-heading">Advising Students &amp; Current Advisors</h2>
            <p className="field-hint">
              Showing {filteredStudents.length} of {students.length} advising students. Choose &quot;Assign&quot; or &quot;Reassign&quot; to quickly update any student.
            </p>
          </div>
          <button type="button" className="btn-ghost" onClick={fetchData}>Refresh data</button>
        </div>

        <div className="directory-toolbar-main">
          <label className="visually-hidden" htmlFor="assign-search">Search advising students</label>
          <input
            id="assign-search"
            type="search"
            className="search-input"
            placeholder="Search by name, ID, or email..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
          <div className="segmented" role="group" aria-label="Advisor status">
            {[
              { id: 'all', label: 'All' },
              { id: 'unassigned', label: 'Unassigned' },
              { id: 'assigned', label: 'Assigned' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={filterRole === tab.id ? 'is-active' : ''}
                aria-pressed={filterRole === tab.id}
                onClick={() => setFilterRole(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <DataTable
          columns={columns}
          rows={filteredStudents}
          getRowKey={(s) => s.id}
          caption="Advising students and their advisors"
          pageSize={10}
          emptyTitle="No advising students found matching your search and filter criteria."
        />
      </section>
    </section>
  );
}
