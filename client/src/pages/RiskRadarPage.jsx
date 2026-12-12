import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import LoadingState from '../components/common/LoadingState';
import PageHero from '../components/common/PageHero';
import SearchField from '../components/common/SearchField';
import { ROLES } from '../constants/roles';
import { useAuth } from '../context/AuthContext';
import {
  getRiskList,
  setActiveRiskFilters,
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

const LEVELS = ['Critical', 'High', 'Medium', 'Low'];
const PAGE_SIZE = 10;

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

  const [listData, setListData] = useState({ items: [], pagination: { page: 1, limit: PAGE_SIZE, total: 0, totalPages: 1 } });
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

  useEffect(() => {
    setActiveRiskFilters({ level, major, signal, search: selected?.student.studentId || search, mine: myStudentsOnly });
    return () => setActiveRiskFilters({});
  }, [level, major, signal, search, selected, myStudentsOnly]);

  useEffect(() => {
    const apply = ({ detail }) => {
      setLevel(detail.level || ''); setMajor(detail.major || ''); setSearch(detail.search || '');
      setSignal(detail.signal || ''); setPage(1);
    };
    window.addEventListener('risk-filter-request', apply);
    return () => window.removeEventListener('risk-filter-request', apply);
  }, []);

  const detailTriggerRef = useRef(null);
  const tableRef = useRef(null);
  const scrollToTable = () => {
    const node = tableRef.current;
    if (node && node.getBoundingClientRect().top < 0) node.scrollIntoView({ block: 'start' });
  };
  const previousBodyOverflowRef = useRef('');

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
          limit: PAGE_SIZE,
        }),
        getRiskSummary({ advisorId: advisorParam, major, level }),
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

  const closeDetail = useCallback(() => {
    setSelected(null);
    document.body.style.overflow = previousBodyOverflowRef.current;
    const trigger = detailTriggerRef.current;
    if (trigger && typeof trigger.focus === 'function') {
      window.requestAnimationFrame(() => trigger.focus());
    }
  }, []);

  useEffect(() => {
    if (!selected) return undefined;
    const onKey = (event) => {
      if (event.key === 'Escape') closeDetail();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selected, closeDetail]);

  useEffect(() => () => {
    document.body.style.overflow = previousBodyOverflowRef.current;
  }, []);

  const openDetail = (entry, trigger) => {
    detailTriggerRef.current = trigger || document.activeElement;
    previousBodyOverflowRef.current = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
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

  const selectedMeta = selected ? (LEVEL_META[selected.level] || LEVEL_META.Low) : null;

  const dialog = selected ? (
    <div
      className="risk-drawer-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeDetail();
      }}
    >
      <div
        className="risk-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="risk-student-detail-title"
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
            <span className={`risk-level-badge ${selectedMeta.cls}`}>
              <span aria-hidden="true">{selectedMeta.icon}</span> {selected.level}
            </span>
            <button
              type="button"
              className="risk-dialog-close"
              aria-label="Close student details"
              onClick={closeDetail}
            >
              ×
            </button>
          </div>
        </div>

        <div className="risk-dialog-body">
          <div className="risk-detail-score">
            <span className="risk-score-number">{selected.score}</span>
            <div className="risk-detail-score-text">
              <strong>Risk score</strong>
              <small>Out of 100</small>
            </div>
          </div>

          {!isAdmin && (
            <section className="risk-detail-section">
              <h3 className="risk-section-title">Quick actions</h3>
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
            </section>
          )}

          <section className="risk-detail-section">
            <h3 className="risk-section-title">
              Score breakdown ({selected.breakdown?.length || 0} signal{selected.breakdown?.length === 1 ? '' : 's'})
            </h3>
            {selected.breakdown?.length ? (
              <div className="risk-breakdown-list">
                {selected.breakdown.map((item) => (
                  <div key={item.key} className="risk-breakdown-item">
                    <div className="risk-breakdown-top">
                      <span className="risk-breakdown-label">{item.label}</span>
                      <span className="risk-breakdown-pts">+{item.points} pts</span>
                    </div>
                    <p className="risk-breakdown-reason">{item.reason}</p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="hint">No risk factors triggered.</p>
            )}
          </section>

          {selected.review && (
            <div className="risk-detail-review">
              <strong>Last reviewed by {selected.review.reviewerName}</strong> on{' '}
              {new Date(selected.review.reviewedAt).toLocaleDateString('en-GB')}
              {selected.review.note ? <p className="risk-review-note">{selected.review.note}</p> : null}
              {selected.review.snoozeUntil ? (
                <small className="risk-review-snooze">
                  Snoozed until {String(selected.review.snoozeUntil).slice(0, 10)}
                </small>
              ) : null}
            </div>
          )}

          {canReview && (
            <form className="risk-review-form" onSubmit={handleReviewSubmit}>
              <h3 className="risk-section-title">Advisor acknowledgement</h3>
              <textarea
                rows={2}
                value={reviewNote}
                onChange={(e) => setReviewNote(e.target.value)}
                placeholder="Add review note (does not alter risk score)…"
              />
              <label className="risk-snooze-label">
                Optional snooze until
                <input
                  type="date"
                  value={snoozeUntil}
                  onChange={(e) => setSnoozeUntil(e.target.value)}
                />
              </label>
              <div>
                <button type="submit" className="btn-primary" disabled={savingReview}>
                  {savingReview ? 'Saving…' : 'Mark reviewed'}
                </button>
              </div>
              {reviewFeedback && <p className="hint">{reviewFeedback}</p>}
            </form>
          )}
        </div>
      </div>
    </div>
  ) : null;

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
        <div className={`risk-summary-row${level ? ' has-level-filter' : ''}`}>
          <div className="risk-level-grid" role="group" aria-label="Filter by risk level">
            {LEVELS.map((lvl) => {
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
                  aria-pressed={isSelected}
                  title={isSelected ? `Showing ${lvl} only. Click to show all levels.` : `Show ${lvl} students only`}
                  onClick={() => {
                    setLevel(isSelected ? '' : lvl);
                    setPage(1);
                  }}
                >
                  <span className="risk-level-main">
                    <span className={`risk-level-badge ${meta.cls}`}>
                      <span aria-hidden="true">{meta.icon}</span> {meta.label}
                    </span>
                    <span className="risk-level-count">{count}</span>
                  </span>
                  <span className="risk-level-share">
                    {isSelected ? <span className="risk-level-active">✓ Filtering · click to clear</span> : `${share}% of students`}
                  </span>
                </button>
              );
            })}
          </div>

          <div className={`risk-signals-card${level ? ` is-focused level-${level.toLowerCase()}` : ''}`}>
            <h2>
              Top signals{level ? <span className={`risk-level-badge ${LEVEL_META[level].cls} risk-signals-scope`}>{level}</span> : null}
              {' '}({summary.focusedStudents ?? summary.totalStudents} {level ? `of ${summary.totalStudents} ` : ''}students
              {summary.newlyCriticalThisWeekCount > 0 ? ` · ${summary.newlyCriticalThisWeekCount} newly critical` : ''})
            </h2>
            <div className="risk-signal-list">
              {summary.topSignals?.length ? (
                summary.topSignals.map((sig) => {
                  const base = summary.focusedStudents ?? summary.totalStudents;
                  const pct = base > 0
                    ? Math.round((sig.count / base) * 100)
                    : 0;
                  return (
                    <button
                      key={sig.key}
                      type="button"
                      aria-pressed={signal === sig.key}
                      className={`risk-signal-bar-btn${signal === sig.key ? ' is-selected' : ''}`}
                      aria-label={`${sig.label}: ${sig.count} students, ${pct} percent`}
                      title={`${sig.count} students (${pct}%)`}
                      onClick={() => {
                        setSignal(signal === sig.key ? '' : sig.key);
                        setPage(1);
                      }}
                    >
                      <span className="risk-signal-name">{sig.label}</span>
                      <span className="risk-signal-track" aria-hidden="true">
                        <span className="risk-signal-fill" style={{ width: `${pct}%` }} />
                      </span>
                      <span className="risk-signal-count">{sig.count}</span>
                    </button>
                  );
                })
              ) : (
                <p className="hint">No active risk signals{level ? ` among ${level} students` : ''}.</p>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="risk-filters-bar">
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

      {(level || signal || major || myStudentsOnly || search) && (
        <div className="risk-active-filters" role="status">
          <span className="risk-active-label">
            Showing {listData.pagination.total} student{listData.pagination.total === 1 ? '' : 's'} for
          </span>
          {level && (
            <button type="button" className={`risk-filter-chip risk-level-badge ${LEVEL_META[level].cls}`} onClick={() => { setLevel(''); setPage(1); }} aria-label={`Remove ${level} level filter`}>
              {level} <span aria-hidden="true">×</span>
            </button>
          )}
          {signal && (
            <button type="button" className="risk-filter-chip" onClick={() => { setSignal(''); setPage(1); }} aria-label="Remove signal filter">
              {SIGNAL_OPTIONS.find((o) => o.value === signal)?.label || signal} <span aria-hidden="true">×</span>
            </button>
          )}
          {major && (
            <button type="button" className="risk-filter-chip" onClick={() => { setMajor(''); setPage(1); }} aria-label="Remove major filter">
              {major} <span aria-hidden="true">×</span>
            </button>
          )}
          {myStudentsOnly && (
            <button type="button" className="risk-filter-chip" onClick={() => { setMyStudentsOnly(false); setPage(1); }} aria-label="Remove my students filter">
              My students <span aria-hidden="true">×</span>
            </button>
          )}
          {search && (
            <button type="button" className="risk-filter-chip" onClick={() => { setSearch(''); setPage(1); }} aria-label="Clear search">
              “{search}” <span aria-hidden="true">×</span>
            </button>
          )}
          <button
            type="button"
            className="risk-clear-filters"
            onClick={() => { setLevel(''); setSignal(''); setMajor(''); setMyStudentsOnly(false); setSearch(''); setPage(1); }}
          >
            Clear all
          </button>
        </div>
      )}

      {loading && <LoadingState label="Analyzing student risk signals" />}

      {error && (
        <div className="alert error risk-error" role="alert">
          <span>{error}</span>
          <button type="button" className="btn-secondary" onClick={loadData}>Retry</button>
        </div>
      )}

      {!loading && !error && (
        <div className="risk-table-card" ref={tableRef}>
          {listData.items.length === 0 ? (
            <p className="hint risk-empty">No advising students match your current filters.</p>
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
                        onClick={(event) => openDetail(entry, event.currentTarget)}
                        tabIndex={0}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            openDetail(entry, event.currentTarget);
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
                        <td className="risk-reasons-cell">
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
                  {(listData.pagination.page - 1) * listData.pagination.limit + 1}–
                  {Math.min(listData.pagination.page * listData.pagination.limit, listData.pagination.total)} of {listData.pagination.total} students
                  {' · '}Page {listData.pagination.page} of {listData.pagination.totalPages}
                </span>
                <div className="risk-pagination-buttons">
                  <button
                    type="button"
                    className="btn-secondary"
                    disabled={page <= 1}
                    onClick={() => { setPage((p) => Math.max(1, p - 1)); scrollToTable(); }}
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    disabled={page >= listData.pagination.totalPages}
                    onClick={() => { setPage((p) => p + 1); scrollToTable(); }}
                  >
                    Next
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {dialog && createPortal(dialog, document.body)}
    </section>
  );
}