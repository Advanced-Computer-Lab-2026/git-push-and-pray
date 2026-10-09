import { useEffect, useState, useCallback, useMemo } from 'react';
import { useNavigate, NavLink } from 'react-router-dom';
import { listStudents, assignAdvisor } from '../services/studentService';
import { listAdvisors } from '../services/advisorService';

const apiMessage = (error, fallback) => error?.response?.data?.message || error?.message || fallback;

export default function AssignAdvisor() {
  const navigate = useNavigate();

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
  const [filterRole, setFilterRole] = useState('all'); // 'all', 'advising', 'unassigned', 'assigned'

  // Fetch both students and advisors
  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      setDataError('');
      const [studentsRes, advisorsRes] = await Promise.all([
        listStudents(),
        listAdvisors(),
      ]);

      setStudents(studentsRes?.data || []);
      setAdvisors(advisorsRes?.data || []);
    } catch (err) {
      setDataError(apiMessage(err, 'Failed to load students or advisors.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Selected student object
  const selectedStudent = useMemo(() => {
    if (!selectedStudentId) return null;
    return students.find(
      (s) =>
        s._id === selectedStudentId ||
        s.studentId === selectedStudentId ||
        s.user?._id === selectedStudentId
    ) || null;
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
    const currentAdvisorId = selectedStudent.advisor?._id || selectedStudent.advisor;
    return currentAdvisorId && currentAdvisorId.toString() === selectedAdvisor._id.toString();
  }, [selectedStudent, selectedAdvisor]);

  const isReassigning = useMemo(() => {
    if (!selectedStudent || !selectedAdvisor) return false;
    const currentAdvisorId = selectedStudent.advisor?._id || selectedStudent.advisor;
    return Boolean(currentAdvisorId) && !isAlreadyAssigned;
  }, [selectedStudent, selectedAdvisor, isAlreadyAssigned]);

  // Filtered student list for directory table
  const filteredStudents = useMemo(() => {
    return students.filter((s) => {
      const name = (s.user?.fullName || '').toLowerCase();
      const email = (s.user?.email || '').toLowerCase();
      const id = (s.studentId || '').toLowerCase();
      const query = searchTerm.trim().toLowerCase();

      const matchesSearch = !query || name.includes(query) || email.includes(query) || id.includes(query);
      if (!matchesSearch) return false;

      const isAdvisingStudent = s.user?.role === 'advising-student' || s.studentType === 'advising';
      const hasAdvisor = Boolean(s.advisor);

      if (filterRole === 'advising') return isAdvisingStudent;
      if (filterRole === 'unassigned') return !hasAdvisor;
      if (filterRole === 'assigned') return hasAdvisor;

      return true;
    });
  }, [students, searchTerm, filterRole]);

  // Handle student quick select from directory
  const handleSelectStudent = (student) => {
    const sId = student._id || student.studentId;
    setSelectedStudentId(sId);
    setSelectedAdvisorId('');
    setConfirmed(false);
    setSubmitError('');
    setSuccessMessage('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Submit assignment / reassignment
  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!selectedStudent || !selectedAdvisor || !confirmed || isAlreadyAssigned) return;

    setSubmitting(true);
    setSubmitError('');
    setSuccessMessage('');

    try {
      const targetId = selectedStudent._id || selectedStudent.studentId;
      const res = await assignAdvisor(targetId, {
        advisorId: selectedAdvisor._id,
        advisorEmail: selectedAdvisor.email,
      });

      const studentName = selectedStudent.user?.fullName || selectedStudent.studentId;
      const advisorName = selectedAdvisor.fullName || selectedAdvisor.email;

      setSuccessMessage(
        isReassigning
          ? `Successfully reassigned ${studentName} to Advisor ${advisorName}.`
          : `Successfully assigned ${advisorName} as advisor for ${studentName}.`
      );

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

  return (
    <section className="page" style={{ padding: '2rem', maxWidth: 1040, margin: '0 auto' }}>
      {/* Top Navigation & Subnav */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '0.75rem' }}>
        <button
          type="button"
          onClick={() => navigate(-1)}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.4rem',
            padding: '0.45rem 0.85rem',
            borderRadius: 6,
            border: '1px solid #d5dee8',
            background: 'var(--bg-surface, #ffffff)',
            color: 'var(--text-body, #334155)',
            fontSize: '0.9rem',
            fontWeight: 500,
            cursor: 'pointer',
          }}
        >
          ← Back
        </button>

        <nav style={{ display: 'flex', gap: '0.5rem' }}>
          <NavLink
            to="/add-advisor"
            style={({ isActive }) => ({
              padding: '0.45rem 0.9rem',
              borderRadius: 6,
              fontSize: '0.9rem',
              fontWeight: 500,
              textDecoration: 'none',
              background: isActive ? '#073b6b' : 'var(--bg-surface-elevated, #f1f5f9)',
              color: isActive ? '#ffffff' : 'var(--text-body, #475569)',
            })}
          >
            Add Advisor
          </NavLink>
          <NavLink
            to="/remove-advisor"
            style={({ isActive }) => ({
              padding: '0.45rem 0.9rem',
              borderRadius: 6,
              fontSize: '0.9rem',
              fontWeight: 500,
              textDecoration: 'none',
              background: isActive ? '#b91c1c' : 'var(--bg-surface-elevated, #f1f5f9)',
              color: isActive ? '#ffffff' : 'var(--text-body, #475569)',
            })}
          >
            Remove Advisor
          </NavLink>
          <NavLink
            to="/assign-advisor"
            style={({ isActive }) => ({
              padding: '0.45rem 0.9rem',
              borderRadius: 6,
              fontSize: '0.9rem',
              fontWeight: 600,
              textDecoration: 'none',
              background: isActive ? 'var(--primary, #2196F3)' : 'var(--bg-surface-elevated, #f1f5f9)',
              color: isActive ? '#ffffff' : 'var(--text-body, #475569)',
            })}
          >
            Assign Advisor
          </NavLink>
        </nav>
      </div>

      {/* Page Header */}
      <div style={{ marginBottom: '1.75rem' }}>
        <p className="eyebrow" style={{ color: 'var(--primary, #2196F3)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.25rem', fontSize: '0.82rem' }}>
          Coordinator • Requirement 14
        </p>
        <h1 style={{ fontSize: '2rem', fontWeight: 800, color: 'var(--text-primary, #0D47A1)', marginBottom: '0.5rem', letterSpacing: '-0.02em' }}>
          Assign or Reassign Advisor
        </h1>
        <p style={{ color: 'var(--text-muted, #546e7a)', lineHeight: 1.5, fontSize: '0.98rem' }}>
          Select an advising student and allocate or reassign an active GUC advisor. All reassignments are tracked in the student&apos;s advising history.
        </p>
      </div>

      {/* Global Data Error */}
      {dataError && (
        <div style={{ padding: '1rem', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 8, color: '#991b1b', marginBottom: '1.5rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>{dataError}</span>
          <button
            type="button"
            onClick={fetchData}
            style={{ padding: '0.35rem 0.75rem', background: '#b91c1c', color: '#fff', borderRadius: 6, fontWeight: 600, fontSize: '0.85rem' }}
          >
            Retry
          </button>
        </div>
      )}

      {/* Success Notification */}
      {successMessage && (
        <div style={{ padding: '1rem', background: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: 8, color: '#065f46', marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 600 }}>
          <span>✅</span>
          <span>{successMessage}</span>
        </div>
      )}

      {/* Main Assignment Form Card */}
      <div
        className="card"
        style={{
          background: 'var(--bg-surface, #ffffff)',
          border: '1px solid var(--border-color, #90CAF9)',
          borderRadius: 12,
          padding: '1.75rem',
          boxShadow: 'var(--shadow-sm)',
          marginBottom: '2.5rem',
        }}
      >
        <h2 style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--text-primary, #0D47A1)', marginBottom: '1.25rem' }}>
          Assignment Workspace
        </h2>

        {loading ? (
          <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
            Loading students and active advisors...
          </div>
        ) : (
          <form onSubmit={handleSubmit} style={{ display: 'grid', gap: '1.5rem' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.5rem' }}>
              
              {/* Step 1: Select Student */}
              <div>
                <label htmlFor="student-select" style={{ display: 'block', fontWeight: 600, fontSize: '0.9rem', marginBottom: '0.45rem', color: 'var(--text-primary)' }}>
                  Step 1: Select Student <span style={{ color: '#dc2626' }}>*</span>
                </label>
                <select
                  id="student-select"
                  className="form-control"
                  value={selectedStudentId}
                  onChange={(e) => {
                    setSelectedStudentId(e.target.value);
                    setConfirmed(false);
                    setSubmitError('');
                  }}
                  style={{
                    width: '100%',
                    padding: '0.65rem',
                    borderRadius: 8,
                    border: '1px solid var(--border-color, #cbd5e1)',
                    background: 'var(--bg-surface-elevated, #ffffff)',
                    color: 'var(--text-body)',
                  }}
                >
                  <option value="">-- Choose a student --</option>
                  {students.map((s) => {
                    const sid = s._id || s.studentId;
                    const name = s.user?.fullName || s.studentId;
                    const currentAdv = s.advisor?.fullName ? `(Advisor: ${s.advisor.fullName})` : '(Unassigned)';
                    const roleBadge = s.user?.role === 'advising-student' ? '[Advising]' : '';
                    return (
                      <option key={sid} value={sid}>
                        {s.studentId} - {name} {roleBadge} {currentAdv}
                      </option>
                    );
                  })}
                </select>

                {/* Selected Student Card */}
                {selectedStudent ? (
                  <div
                    style={{
                      marginTop: '0.85rem',
                      padding: '1rem',
                      background: 'var(--bg-primary, #f8fafc)',
                      borderRadius: 8,
                      border: '1px solid var(--border-subtle, #e2e8f0)',
                      fontSize: '0.88rem',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem' }}>
                      <strong style={{ fontSize: '0.95rem', color: 'var(--text-primary)' }}>
                        {selectedStudent.user?.fullName || 'Student'}
                      </strong>
                      <span
                        className="badge"
                        style={{
                          background: selectedStudent.user?.role === 'advising-student' ? '#eff6ff' : '#f1f5f9',
                          color: selectedStudent.user?.role === 'advising-student' ? '#1d4ed8' : '#475569',
                          border: '1px solid #bfdbfe',
                          padding: '0.2rem 0.5rem',
                          borderRadius: 4,
                          fontSize: '0.75rem',
                          fontWeight: 600,
                        }}
                      >
                        {selectedStudent.user?.role === 'advising-student' ? 'Advising Student' : 'Normal Student'}
                      </span>
                    </div>

                    <div style={{ color: 'var(--text-muted)', marginBottom: '0.25rem' }}>
                      <strong>ID:</strong> {selectedStudent.studentId} • <strong>Email:</strong> {selectedStudent.user?.email || 'N/A'}
                    </div>

                    {selectedStudent.major && (
                      <div style={{ color: 'var(--text-muted)', marginBottom: '0.25rem' }}>
                        <strong>Major:</strong> {selectedStudent.major} {selectedStudent.faculty ? `(${selectedStudent.faculty})` : ''}
                      </div>
                    )}

                    <div style={{ marginTop: '0.5rem', paddingTop: '0.5rem', borderTop: '1px dashed var(--border-subtle, #cbd5e1)' }}>
                      <strong>Current Advisor: </strong>
                      {selectedStudent.advisor ? (
                        <span style={{ color: '#047857', fontWeight: 600 }}>
                          {selectedStudent.advisor.fullName || selectedStudent.advisor.email || 'Assigned'} ({selectedStudent.advisor.email})
                        </span>
                      ) : (
                        <span style={{ color: '#b45309', fontWeight: 600 }}>
                          ⚠️ Unassigned (No advisor)
                        </span>
                      )}
                    </div>

                    {/* Advisor History List */}
                    {selectedStudent.advisorHistory && selectedStudent.advisorHistory.length > 0 && (
                      <div style={{ marginTop: '0.5rem', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                        <strong>Past Advisors ({selectedStudent.advisorHistory.length}):</strong>
                        <ul style={{ margin: '0.25rem 0 0 1.25rem', padding: 0 }}>
                          {selectedStudent.advisorHistory.slice(-3).map((h, idx) => (
                            <li key={idx}>
                              {h.advisor?.fullName || h.advisor?.email || 'Past Advisor'} 
                              {h.unassignedAt ? ` (until ${new Date(h.unassignedAt).toLocaleDateString()})` : ''}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                ) : (
                  <p style={{ marginTop: '0.5rem', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                    Pick a student or choose one from the student list below.
                  </p>
                )}
              </div>

              {/* Step 2: Select Advisor */}
              <div>
                <label htmlFor="advisor-select" style={{ display: 'block', fontWeight: 600, fontSize: '0.9rem', marginBottom: '0.45rem', color: 'var(--text-primary)' }}>
                  Step 2: Select Advisor <span style={{ color: '#dc2626' }}>*</span>
                </label>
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
                  style={{
                    width: '100%',
                    padding: '0.65rem',
                    borderRadius: 8,
                    border: '1px solid var(--border-color, #cbd5e1)',
                    background: 'var(--bg-surface-elevated, #ffffff)',
                    color: 'var(--text-body)',
                    opacity: !selectedStudent ? 0.6 : 1,
                  }}
                >
                  <option value="">-- Choose an active advisor --</option>
                  {advisors.map((adv) => (
                    <option key={adv._id} value={adv._id}>
                      {adv.fullName} ({adv.email})
                    </option>
                  ))}
                </select>

                {/* Selected Advisor Card */}
                {selectedAdvisor ? (
                  <div
                    style={{
                      marginTop: '0.85rem',
                      padding: '1rem',
                      background: 'var(--bg-primary, #f8fafc)',
                      borderRadius: 8,
                      border: '1px solid var(--border-subtle, #e2e8f0)',
                      fontSize: '0.88rem',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem' }}>
                      <strong style={{ fontSize: '0.95rem', color: 'var(--text-primary)' }}>
                        {selectedAdvisor.fullName}
                      </strong>
                      <span
                        className="badge"
                        style={{
                          background: '#ecfdf5',
                          color: '#065f46',
                          border: '1px solid #a7f3d0',
                          padding: '0.2rem 0.5rem',
                          borderRadius: 4,
                          fontSize: '0.75rem',
                          fontWeight: 600,
                        }}
                      >
                        Active Advisor
                      </span>
                    </div>

                    <div style={{ color: 'var(--text-muted)', marginBottom: '0.25rem' }}>
                      <strong>Email:</strong> {selectedAdvisor.email}
                    </div>

                    {/* Reassignment vs Initial Assignment status notice */}
                    {isAlreadyAssigned ? (
                      <div style={{ marginTop: '0.5rem', padding: '0.5rem', background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 6, color: '#92400e', fontSize: '0.82rem' }}>
                        ℹ️ This advisor is <strong>already assigned</strong> to the selected student.
                      </div>
                    ) : isReassigning ? (
                      <div style={{ marginTop: '0.5rem', padding: '0.5rem', background: '#fef3c7', border: '1px solid #fcd34d', borderRadius: 6, color: '#92400e', fontSize: '0.82rem' }}>
                        🔄 <strong>Reassignment:</strong> This will replace <em>{selectedStudent.advisor?.fullName || 'the current advisor'}</em> with <em>{selectedAdvisor.fullName}</em> and log the transition in student history.
                      </div>
                    ) : (
                      <div style={{ marginTop: '0.5rem', padding: '0.5rem', background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: 6, color: '#1e40af', fontSize: '0.82rem' }}>
                        ✨ <strong>New Assignment:</strong> <em>{selectedAdvisor.fullName}</em> will be designated as the academic advisor.
                      </div>
                    )}
                  </div>
                ) : (
                  <p style={{ marginTop: '0.5rem', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                    Active advisors list loaded from GUC staff directory.
                  </p>
                )}
              </div>
            </div>

            {/* Error Message */}
            {submitError && (
              <div style={{ padding: '0.85rem', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 6, color: '#991b1b', fontSize: '0.9rem' }}>
                {submitError}
              </div>
            )}

            {/* Step 3: Confirmation and Submit */}
            <div style={{ paddingTop: '1rem', borderTop: '1px solid var(--border-subtle, #e2e8f0)', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', fontSize: '0.9rem', cursor: 'pointer', color: 'var(--text-body)' }}>
                <input
                  type="checkbox"
                  id="confirm-assignment"
                  checked={confirmed}
                  disabled={!selectedStudent || !selectedAdvisor || isAlreadyAssigned}
                  onChange={(e) => setConfirmed(e.target.checked)}
                  style={{ width: 17, height: 17, cursor: 'pointer' }}
                />
                <span>
                  I confirm {isReassigning ? 'reassigning' : 'assigning'} advisor{' '}
                  <strong>{selectedAdvisor?.fullName || 'selected advisor'}</strong> to{' '}
                  <strong>{selectedStudent?.user?.fullName || selectedStudent?.studentId || 'selected student'}</strong>.
                </span>
              </label>

              <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
                <button
                  type="submit"
                  id="submit-assign-advisor"
                  className="btn-primary"
                  disabled={!selectedStudent || !selectedAdvisor || !confirmed || submitting || isAlreadyAssigned}
                  style={{
                    padding: '0.7rem 1.5rem',
                    fontSize: '0.95rem',
                    fontWeight: 700,
                    opacity: (!selectedStudent || !selectedAdvisor || !confirmed || submitting || isAlreadyAssigned) ? 0.6 : 1,
                    cursor: (!selectedStudent || !selectedAdvisor || !confirmed || submitting || isAlreadyAssigned) ? 'not-allowed' : 'pointer',
                  }}
                >
                  {submitting ? 'Updating...' : isReassigning ? '🔄 Reassign Advisor' : '✔ Assign Advisor'}
                </button>

                {(selectedStudent || selectedAdvisor) && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedStudentId('');
                      setSelectedAdvisorId('');
                      setConfirmed(false);
                      setSubmitError('');
                      setSuccessMessage('');
                    }}
                    style={{
                      padding: '0.7rem 1.1rem',
                      background: 'none',
                      border: '1px solid var(--border-color, #cbd5e1)',
                      borderRadius: 8,
                      color: 'var(--text-muted)',
                      fontSize: '0.9rem',
                      cursor: 'pointer',
                    }}
                  >
                    Clear Selection
                  </button>
                )}
              </div>
            </div>
          </form>
        )}
      </div>

      {/* Student Directory Table & Quick Action Panel */}
      <div style={{ marginTop: '2.5rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.75rem' }}>
          <div>
            <h2 style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--text-primary)' }}>
              Student Directory & Current Advisors
            </h2>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>
              Showing {filteredStudents.length} of {students.length} students. Click &quot;Assign&quot; or &quot;Reassign&quot; to quickly update any student.
            </p>
          </div>

          <button
            type="button"
            onClick={fetchData}
            style={{
              padding: '0.45rem 0.85rem',
              borderRadius: 6,
              border: '1px solid var(--border-color, #cbd5e1)',
              background: 'var(--bg-surface, #ffffff)',
              color: 'var(--text-body)',
              fontSize: '0.85rem',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            🔄 Refresh Data
          </button>
        </div>

        {/* Filters and Search Bar */}
        <div
          style={{
            display: 'flex',
            gap: '0.75rem',
            marginBottom: '1rem',
            flexWrap: 'wrap',
            alignItems: 'center',
            background: 'var(--bg-surface, #ffffff)',
            padding: '0.75rem',
            borderRadius: 8,
            border: '1px solid var(--border-subtle, #e2e8f0)',
          }}
        >
          <input
            type="text"
            placeholder="Search by name, ID, or email..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            style={{
              flex: 1,
              minWidth: 200,
              padding: '0.5rem 0.8rem',
              borderRadius: 6,
              border: '1px solid var(--border-color, #cbd5e1)',
              background: 'var(--bg-surface-elevated, #ffffff)',
              color: 'var(--text-body)',
            }}
          />

          <div style={{ display: 'flex', gap: '0.35rem' }}>
            {[
              { id: 'all', label: 'All' },
              { id: 'advising', label: 'Advising Students' },
              { id: 'unassigned', label: 'Unassigned' },
              { id: 'assigned', label: 'Assigned' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterRole(tab.id)}
                style={{
                  padding: '0.45rem 0.75rem',
                  borderRadius: 6,
                  fontSize: '0.82rem',
                  fontWeight: filterRole === tab.id ? 700 : 500,
                  background: filterRole === tab.id ? 'var(--primary, #2196F3)' : 'transparent',
                  color: filterRole === tab.id ? '#ffffff' : 'var(--text-body)',
                  border: filterRole === tab.id ? 'none' : '1px solid var(--border-subtle, #e2e8f0)',
                  cursor: 'pointer',
                }}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Table */}
        <div style={{ overflowX: 'auto', background: 'var(--bg-surface, #ffffff)', borderRadius: 10, border: '1px solid var(--border-subtle, #e2e8f0)', boxShadow: 'var(--shadow-sm)' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.88rem' }}>
            <thead>
              <tr style={{ background: 'var(--bg-primary, #f8fafc)', borderBottom: '2px solid var(--border-subtle, #e2e8f0)' }}>
                <th style={{ padding: '0.75rem 1rem', color: 'var(--text-primary)' }}>Student ID</th>
                <th style={{ padding: '0.75rem 1rem', color: 'var(--text-primary)' }}>Full Name</th>
                <th style={{ padding: '0.75rem 1rem', color: 'var(--text-primary)' }}>Role</th>
                <th style={{ padding: '0.75rem 1rem', color: 'var(--text-primary)' }}>Current Advisor</th>
                <th style={{ padding: '0.75rem 1rem', color: 'var(--text-primary)' }}>History</th>
                <th style={{ padding: '0.75rem 1rem', textAlign: 'right', color: 'var(--text-primary)' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredStudents.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                    No students found matching your search and filter criteria.
                  </td>
                </tr>
              ) : (
                filteredStudents.map((s) => {
                  const sid = s._id || s.studentId;
                  const isSelected = selectedStudentId === sid;
                  const hasAdvisor = Boolean(s.advisor);
                  return (
                    <tr
                      key={sid}
                      style={{
                        borderBottom: '1px solid var(--border-subtle, #e2e8f0)',
                        background: isSelected ? 'rgba(33, 150, 243, 0.08)' : 'transparent',
                        transition: 'background 0.15s ease',
                      }}
                    >
                      <td style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>
                        {s.studentId}
                      </td>
                      <td style={{ padding: '0.75rem 1rem' }}>
                        <div>{s.user?.fullName || 'N/A'}</div>
                        <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{s.user?.email || ''}</div>
                      </td>
                      <td style={{ padding: '0.75rem 1rem' }}>
                        <span
                          style={{
                            padding: '0.2rem 0.5rem',
                            borderRadius: 4,
                            fontSize: '0.75rem',
                            fontWeight: 600,
                            background: s.user?.role === 'advising-student' ? '#eff6ff' : '#f1f5f9',
                            color: s.user?.role === 'advising-student' ? '#1d4ed8' : '#475569',
                          }}
                        >
                          {s.user?.role === 'advising-student' ? 'Advising Student' : 'Normal Student'}
                        </span>
                      </td>
                      <td style={{ padding: '0.75rem 1rem' }}>
                        {hasAdvisor ? (
                          <span style={{ color: '#047857', fontWeight: 600 }}>
                            {s.advisor.fullName || s.advisor.email || 'Assigned'}
                          </span>
                        ) : (
                          <span style={{ color: '#b45309', fontWeight: 500 }}>
                            Unassigned
                          </span>
                        )}
                      </td>
                      <td style={{ padding: '0.75rem 1rem', color: 'var(--text-muted)' }}>
                        {s.advisorHistory?.length ? `${s.advisorHistory.length} previous` : '—'}
                      </td>
                      <td style={{ padding: '0.75rem 1rem', textAlign: 'right' }}>
                        <button
                          type="button"
                          onClick={() => handleSelectStudent(s)}
                          style={{
                            padding: '0.35rem 0.75rem',
                            borderRadius: 6,
                            fontSize: '0.8rem',
                            fontWeight: 600,
                            border: hasAdvisor ? '1px solid #90CAF9' : '1px solid #10b981',
                            background: hasAdvisor ? '#eff6ff' : '#ecfdf5',
                            color: hasAdvisor ? '#1d4ed8' : '#047857',
                            cursor: 'pointer',
                          }}
                        >
                          {hasAdvisor ? 'Reassign' : 'Assign'}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
