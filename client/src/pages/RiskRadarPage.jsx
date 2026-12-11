import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import LoadingState from '../components/common/LoadingState';
import PageHero from '../components/common/PageHero';
import SearchField from '../components/common/SearchField';
import { ROLES } from '../constants/roles';
import { useAuth } from '../context/AuthContext';
import {
  getRiskList,
  getRiskSummary,
  submitRiskReview,
} from '../services/riskService';
import './RiskRadarPage.css';

const LEVEL_META = {
  Critical: { icon: '!!', label: 'Critical', cls: 'level-critical' },
  High: { icon: '!', label: 'High', cls: 'level-high' },
  Medium: { icon: '▲', label: 'Medium', cls: 'level-medium' },
  Low: { icon: '✓', label: 'Low', cls: 'level-low' },
};

const SIGNAL_OPTIONS = [
  { value: '', label: 'All signals' },
  { value: 'consecutive_probation', label: 'Consecutive probation' },
  { value: 'probation', label: 'On probation' },
  { value: 'blocking_failed_course', label: 'Blocking failed course' },
  { value: 'failed_courses', label: 'Failed courses' },
  { value: 'unattended_courses', label: 'Unattended courses' },
  { value: 'progress_gap', label: 'Progress gap' },
  { value: 'missing_graduation_plan', label: 'Missing graduation plan' },
  { value: 'schedule_not_ready', label: 'Unfinished schedule' },
  { value: 'pending_slot_change', label: 'Pending slot-change request' },
  { value: 'awaiting_payment_choice', label: 'Awaiting payment choice' },
  { value: 'failed_payment_unretried', label: 'Failed payment not retried' },
  { value: 'bachelor_ineligible', label: 'Bachelor project ineligible' },
];

function TrendArrow({ trend, delta }) {
  if (trend === 'up') return <span className="risk-trend is-up" title={`Up +${delta}`}>↑ +{delta}</span>;
  if (trend === 'down') return <span className="risk-trend is-down" title={`Down ${delta}`}>↓ {delta}</span>;
  if (trend === 'flat') return <span className="risk-trend" title="Unchanged">→</span>;
  return null;
}

export default function RiskRadarPage() {
  const { user } = useAuth();
  const isAdvisor = user?.role === ROLES.ADVISOR;
  const canReview = user?.role === ROLES.ADVISOR || user?.role === ROLES.COORDINATOR;
  const isAdmin = user?.role === ROLES.ADMINISTRATOR;

  const [listData, setListData] = useState({ items: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 1 } });
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [level, setLevel] = useState('');
  const [myStudentsOnly, setMyStudentsOnly] = useState(false);
  const [major, setMajor] = useState('');
  const [signal, setSignal] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const [selected, setSelected] = useState(null);
  const [reviewNote, setReviewNote] = useState('');
  const [snoozeUntil, setSnoozeUntil] = useState('');
  const [savingReview, setSavingReview] = useState(false);
  const [reviewFeedback, setReviewFeedback] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const advisorParam = myStudentsOnly ? 'me' : undefined;
      const [list, sum] = await Promise.all([
        getRiskList({
          level,
          advisorId: advisorParam,
          major,
          signal,
          search,
          page,
          limit: 20,
        }),
        getRiskSummary({ advisorId: advisorParam, major }),
      ]);
      setListData(list);
      setSummary(sum);
    } catch (err) {
      setError(err.message || 'Could not load Risk Radar.');
    } finally {
      setLoading(false);
    }
  }, [level, major, myStudentsOnly, page, search, signal]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (!selected) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setSelected(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selected]);

  const openDrawer = (entry) => {
    setSelected(entry);
    setReviewNote(entry.review?.note || '');
    setSnoozeUntil(entry.review?.snoozeUntil ? String(entry.review.snoozeUntil).slice(0, 10) : '');
    setReviewFeedback('');
  };

  const handleReviewSubmit = async (e) => {
    e.preventDefault();
    if (!selected) return;
    setSavingReview(true);
    setReviewFeedback('');
    try {
      const updated = await submitRiskReview(selected.student.id, {
        note: reviewNote,
        snoozeUntil: snoozeUntil || null,
      });
      setSelected(updated);
      setListData((prev) => ({
        ...prev,
        items: prev.items.map((item) => (item.student.id === updated.student.id ? updated : item)),
      }));
      setReviewFeedback('Review acknowledgement saved.');
    } catch (err) {
      setReviewFeedback(err.message || 'Could not save review.');
    } finally {
      setSavingReview(false);
    }
  };

  return (
    <section className="page risk-page">
      <PageHero
        title="Student Risk Radar"
        subtitle="Prioritized early-warning view across probation, blocking failures, progress gaps, workflow delays, and extra-hours finance"
        actions={
          <Link to="/dashboard" className="btn-secondary">
            Back to dashboard
          </Link>
        }
      />

      {summary && (
        <div className="risk-summary-row">
          {['Critical', 'High', 'Medium', 'Low'].map((lvl) => {
            const meta = LEVEL_META[lvl];
            const isSelected = level === lvl;
            const count = summary.byLevel?.[lvl] ?? 0;
            const share = summary.totalStudents > 0
              ? Math.round((count / summary.totalStudents) * 100)
              : 0;
            return (
              <button
                key={lvl}
                type="button"
                className={`risk-level-card level-${lvl.toLowerCase()} ${isSelected ? 'is-selected' : ''}`}
                onClick={() => {
                  setLevel(isSelected ? '' : lvl);
                  setPage(1);
                }}
              >
                <span className={`risk-level-badge ${meta.cls}`}>
                  <span aria-hidden="true">{meta.icon}</span> {meta.label}
                </span>
                <span className="risk-level-count-block">
                  <span className="risk-level-count">{count}</span>
                  <small>{share}% of students</small>
                </span>
              </button>
            );
          })}

          <div className="risk-signals-card">
            <h2>
              Top signals ({summary.totalStudents} students
              {summary.newlyCriticalThisWeekCount > 0 ? ` · ${summary.newlyCriticalThisWeekCount} newly critical` : ''})
            </h2>
            {summary.topSignals?.length ? (
              summary.topSignals.map((sig) => (
                <button
                  key={sig.key}
                  type="button"
                  className="risk-signal-bar-btn"
                  aria-label={`${sig.label}: ${sig.count} students, ${Math.round((sig.count / summary.totalStudents) * 100)} percent`}
                  title={`${sig.count} students (${Math.round((sig.count / summary.totalStudents) * 100)}%)`}
                  onClick={() => {
                    setSignal(signal === sig.key ? '' : sig.key);
                    setPage(1);
                  }}
                >
                  <span className="risk-signal-name">{sig.label}</span>
                  <span className="risk-signal-track" aria-hidden="true">
                    <span
                      className="risk-signal-fill"
                      style={{ width: `${Math.round((sig.count / summary.totalStudents) * 100)}%` }}
                    />
                  </span>
                  <span className="risk-signal-count">{sig.count}</span>
                </button>
              ))
            ) : (
              <p className="hint" style={{ margin: 0 }}>No active risk signals.</p>
            )}
          </div>
        </div>
      )}

      <div className="risk-filters-bar">
        <div className="risk-search-row">
          <SearchField
            id="risk-search"
            label="Search student"
            value={search}
            onChange={(val) => {
              setSearch(val);
              setPage(1);
            }}
            placeholder="Name, ID (55-10003), or email…"
          />
        </div>

        <div className="risk-filter-row">
          <div className="risk-filter-field">
            <label htmlFor="risk-level-filter">Risk level</label>
            <select
              id="risk-level-filter"
              value={level}
              onChange={(e) => {
                setLevel(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All levels</option>
              <option value="Critical">Critical</option>
              <option value="High">High</option>
              <option value="Medium">Medium</option>
              <option value="Low">Low</option>
            </select>
          </div>

          <div className="risk-filter-field">
            <label htmlFor="risk-major-filter">Major</label>
            <select
              id="risk-major-filter"
              value={major}
              onChange={(e) => {
                setMajor(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All majors</option>
              <option value="CS">CS</option>
              <option value="DMET">DMET</option>
            </select>
          </div>

          <div className="risk-filter-field">
            <label htmlFor="risk-signal-filter">Signal</label>
            <select
              id="risk-signal-filter"
              value={signal}
              onChange={(e) => {
                setSignal(e.target.value);
                setPage(1);
              }}
            >
              {SIGNAL_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          </div>

          {isAdvisor && (
            <button
              type="button"
              className={`risk-toggle-pill ${myStudentsOnly ? 'is-active' : ''}`}
              onClick={() => {
                setMyStudentsOnly((prev) => !prev);
                setPage(1);
              }}
            >
              My students
            </button>
          )}
        </div>
      </div>

      {loading && <LoadingState label="Analyzing student risk signals" />}

      {error && (
        <div className="alert error" role="alert" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>{error}</span>
          <button type="button" className="btn-secondary" onClick={loadData}>Retry</button>
        </div>
      )}

      {!loading && !error && (
        <div className="risk-table-card">
          {listData.items.length === 0 ? (
            <p className="hint" style={{ padding: '1.25rem' }}>
              No advising students match your current filters.
            </p>
          ) : (
            <>
              <table className="risk-table">
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>Advisor</th>
                    <th>Level</th>
                    <th>Score</th>
                    <th>Top reasons</th>
                    <th>Updated</th>
                  </tr>
                </thead>
                <tbody>
                  {listData.items.map((entry) => {
                    const meta = LEVEL_META[entry.level] || LEVEL_META.Low;
                    return (
                      <tr
                        key={entry.student.profileId}
                        onClick={() => openDrawer(entry)}
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            openDrawer(entry);
                          }
                        }}
                      >
                        <td className="risk-student-cell">
                          <strong>{entry.student.fullName}</strong>
                          <small>{entry.student.studentId} · {entry.student.major} · Sem {entry.student.currentSemester}</small>
                          {entry.review && (
                            <span className="risk-reviewed-pill">
                              Reviewed{entry.review.snoozed ? ' · Snoozed' : ''}
                            </span>
                          )}
                        </td>
                        <td>{entry.student.advisor?.fullName || 'Unassigned'}</td>
                        <td>
                          <span className={`risk-level-badge ${meta.cls}`}>
                            <span aria-hidden="true">{meta.icon}</span> {meta.label}
                          </span>
                        </td>
                        <td className="risk-score-cell">
                          {entry.score}
                          <TrendArrow trend={entry.trend} delta={entry.scoreDelta} />
                        </td>
                        <td>
                          {entry.topReasons?.length ? (
                            <ul className="risk-reasons-list">
                              {entry.topReasons.map((reason, idx) => <li key={idx}>{reason}</li>)}
                            </ul>
                          ) : (
                            <span className="hint">No active risk signals</span>
                          )}
                        </td>
                        <td>{entry.lastUpdatedAt}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              <div className="risk-pagination">
                <span>
                  Page {listData.pagination.page} of {listData.pagination.totalPages} ({listData.pagination.total} students)
                </span>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <button
                    type="button"
                    className="btn-secondary"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    disabled={page >= listData.pagination.totalPages}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Next
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {selected && (
        <div
          className="risk-drawer-backdrop"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelected(null);
          }}
        >
          <aside
            className="risk-drawer"
            role="dialog"
            aria-modal="true"
            aria-labelledby="risk-student-detail-title"
            aria-label="Student risk breakdown"
          >
            <div className="risk-drawer-header">
              <div className="risk-detail-heading">
                <h2 id="risk-student-detail-title">{selected.student.fullName}</h2>
                <div className="risk-detail-meta">
                  <span>{selected.student.studentId}</span>
                  <span>{selected.student.major}</span>
                  <span>Semester {selected.student.currentSemester}</span>
                </div>
              </div>
              <div className="risk-detail-header-actions">
                <span className={`risk-level-badge ${(LEVEL_META[selected.level] || LEVEL_META.Low).cls}`}>
                  {(LEVEL_META[selected.level] || LEVEL_META.Low).icon} {selected.level}
                </span>
                <button type="button" className="btn-secondary" onClick={() => setSelected(null)}>Close</button>
              </div>
            </div>

            <div className="risk-detail-score">
              <span className="risk-score-number">{selected.score}</span>
              <div>
                <strong>Risk score</strong>
                <small>Out of 100</small>
              </div>
            </div>

            {!isAdmin && (
              <div className="risk-detail-actions-section">
                <h3>Quick actions</h3>
                <div className="risk-detail-actions">
                  <Link to={`/draft-courses/${selected.student.id}`} className="btn-primary risk-primary-action">
                    Open draft schedule
                  </Link>
                  <Link to={`/auto-builder/${selected.student.id}`} className="btn-secondary">
                    Auto-build schedule
                  </Link>
                  <Link to={`/roadmap/${selected.student.id}`} className="btn-secondary">
                    View roadmap
                  </Link>
                  <Link to={`/academic-history/${selected.student.id}`} className="btn-secondary">
                    View academic history
                  </Link>
                  <Link
                    to={isAdvisor ? `/graduation/new?studentId=${selected.student.id}` : '/graduation-plans'}
                    className="btn-secondary"
                  >
                    Create graduation plan
                  </Link>
                  <Link
                    to={isAdvisor ? `/extra-hours/request/${encodeURIComponent(selected.student.studentId)}` : '/coordinator/extra-hours'}
                    className="btn-secondary"
                  >
                    Request extra hours
                  </Link>
                </div>
              </div>
            )}

            <div className="risk-detail-breakdown">
              <h3 style={{ margin: '0 0 0.45rem', fontSize: '0.82rem', textTransform: 'uppercase', color: 'var(--slate)' }}>
                Score breakdown ({selected.breakdown?.length || 0} signal{selected.breakdown?.length === 1 ? '' : 's'})
              </h3>
              {selected.breakdown?.length ? (
                <div className="risk-breakdown-list">
                  {selected.breakdown.map((item) => (
                    <div key={item.key} className="risk-breakdown-item">
                      <div className="risk-breakdown-top">
                        <span>{item.label}</span>
                        <span className="risk-breakdown-pts">+{item.points} pts</span>
                      </div>
                      <span style={{ fontSize: '0.84rem' }}>{item.reason}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="hint" style={{ margin: 0 }}>No risk factors triggered.</p>
              )}
            </div>

            {selected.review && (
              <div className="risk-detail-review" style={{ background: 'var(--mist)', padding: '0.65rem 0.8rem', borderRadius: '8px', fontSize: '0.84rem' }}>
                <strong>Last reviewed by {selected.review.reviewerName}</strong> on{' '}
                {new Date(selected.review.reviewedAt).toLocaleDateString('en-GB')}
                {selected.review.note ? <p style={{ margin: '0.35rem 0 0' }}>{selected.review.note}</p> : null}
                {selected.review.snoozeUntil ? (
                  <small style={{ display: 'block', marginTop: '0.25rem' }}>
                    Snoozed until {String(selected.review.snoozeUntil).slice(0, 10)}
                  </small>
                ) : null}
              </div>
            )}

            {canReview && (
              <form className="risk-review-form" onSubmit={handleReviewSubmit}>
                <h3 style={{ margin: 0, fontSize: '0.85rem' }}>Advisor acknowledgement</h3>
                <textarea
                  rows={2}
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                  placeholder="Add review note (does not alter risk score)…"
                />
                <label style={{ fontSize: '0.8rem', color: 'var(--slate)' }}>
                  Optional snooze until
                  <input
                    type="date"
                    value={snoozeUntil}
                    onChange={(e) => setSnoozeUntil(e.target.value)}
                    style={{ marginTop: '0.25rem' }}
                  />
                </label>
                <button type="submit" className="btn-primary" disabled={savingReview}>
                  {savingReview ? 'Saving…' : 'Mark reviewed'}
                </button>
                {reviewFeedback && <p className="hint" style={{ margin: 0 }}>{reviewFeedback}</p>}
              </form>
            )}
          </aside>
        </div>
      )}
    </section>
  );
}
