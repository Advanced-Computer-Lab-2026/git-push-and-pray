import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import LoadingState from '../components/common/LoadingState';
import PageHero from '../components/common/PageHero';
import {
  downloadAnalyticsCsv,
  getAnalyticsDemandSupply,
  getAnalyticsFillRates,
  getAnalyticsHotspots,
  getAnalyticsRecommendations,
  getAnalyticsSummary,
  getAnalyticsUtilization,
  setActiveAnalyticsFilters,
} from '../services/analyticsService';
import { termService } from '../services/termService';
import './AnalyticsPage.css';

const TABS = [
  { id: 'demand-supply', label: 'Demand vs Supply' },
  { id: 'utilization', label: 'Room Utilization Heatmap' },
  { id: 'fill-rates', label: 'Offering Fill Rates' },
  { id: 'hotspots', label: 'Request Hotspots' },
  { id: 'recommendations', label: 'Recommendations' },
];

const FILL_BADGE_ICON = {
  full: '⛔',
  almost_full: '▲',
  underused: '▽',
  balanced: '✓',
};

const REC_ICON = {
  high: '⛔',
  medium: '▲',
  low: 'ⓘ',
};

function heatTier(pct) {
  if (pct <= 0) return 'tier-0';
  if (pct < 36) return 'tier-1';
  if (pct < 71) return 'tier-2';
  return 'tier-3';
}

function DemandSupplyChart({ courses = [] }) {
  const topCourses = courses.slice(0, 8);
  if (topCourses.length === 0) return null;
  const maxVal = Math.max(
    1,
    ...topCourses.map((c) => Math.max(c.totalDemand, c.minPublishedSeats)),
  );
  const rowHeight = 42;
  const chartHeight = topCourses.length * rowHeight + 16;

  return (
    <div className="an-chart-card">
      <div className="an-chart-legend" aria-hidden="true">
        <span><span className="an-legend-dot" style={{ background: '#c81e3d' }} />Forced demand (failed/unattended)</span>
        <span><span className="an-legend-dot" style={{ background: '#d97706' }} />Standard-path demand</span>
        <span><span className="an-legend-dot" style={{ background: '#0f8a5f' }} />Published seats (tightest component)</span>
      </div>
      <svg
        role="img"
        aria-label="Demand versus Supply horizontal bar chart"
        viewBox={`0 0 680 ${chartHeight}`}
        width="100%"
        style={{ maxWidth: 820, display: 'block' }}
      >
        {topCourses.map((course, idx) => {
          const y = idx * rowHeight + 8;
          const forcedWidth = Math.round((course.forcedDemand / maxVal) * 430);
          const standardWidth = Math.round((course.standardDemand / maxVal) * 430);
          const supplyWidth = Math.round((course.minPublishedSeats / maxVal) * 430);
          return (
            <g key={course.courseCode} transform={`translate(0, ${y})`}>
              <text x="0" y="13" fontSize="11.5" fontWeight="700" fill="#111418">
                {course.courseCode}
              </text>
              <rect x="105" y="3" width={Math.max(0, forcedWidth)} height="11" rx="2" fill="#c81e3d">
                <title>{`${course.courseCode} Forced demand: ${course.forcedDemand}`}</title>
              </rect>
              <rect x={105 + forcedWidth} y="3" width={Math.max(0, standardWidth)} height="11" rx="2" fill="#d97706">
                <title>{`${course.courseCode} Standard-path demand: ${course.standardDemand}`}</title>
              </rect>
              <text x={112 + forcedWidth + standardWidth} y="12" fontSize="10.5" fontWeight="700" fill="#374151">
                {course.totalDemand} needed
              </text>
              <rect x="105" y="18" width={Math.max(0, supplyWidth)} height="11" rx="2" fill="#0f8a5f">
                <title>{`${course.courseCode} Min component seats: ${course.minPublishedSeats}`}</title>
              </rect>
              <text x={112 + supplyWidth} y="27" fontSize="10.5" fontWeight="600" fill="#0b6b49">
                {course.minPublishedSeats} seats{course.hasShortage ? ` (short ${course.maxShortage})` : ''}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export default function AnalyticsPage() {
  const [terms, setTerms] = useState([]);
  const [termsLoaded, setTermsLoaded] = useState(false);
  const [termId, setTermId] = useState('');
  const [building, setBuilding] = useState('');
  const [room, setRoom] = useState('');
  const [courseCode, setCourseCode] = useState('');
  const [componentType, setComponentType] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [activeTab, setActiveTab] = useState('demand-supply');
  const [showDemandInfo, setShowDemandInfo] = useState(false);

  const [summary, setSummary] = useState(null);
  const [utilization, setUtilization] = useState(null);
  const [fillRates, setFillRates] = useState(null);
  const [demandSupply, setDemandSupply] = useState(null);
  const [hotspots, setHotspots] = useState(null);
  const [recommendations, setRecommendations] = useState(null);

  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Load terms on mount and pick Active term by default before running analytics queries
  useEffect(() => {
    let active = true;
    termService
      .getTerms()
      .then((res) => {
        if (!active) return;
        const list = res?.data || [];
        setTerms(list);
        const preferred = list.find((t) => t.status === 'Active') || list[0];
        if (preferred?._id) setTermId(preferred._id);
      })
      .catch(() => {
        if (active) setTerms([]);
      })
      .finally(() => {
        if (active) setTermsLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const apply = ({ detail }) => {
      if (detail.termId) setTermId(detail.termId);
      setCourseCode(detail.courseCode || '');
      setBuilding(detail.building || '');
      setRoom(detail.room || '');
      setComponentType(detail.componentType || '');
      setStatusFilter(detail.status || '');
    };
    window.addEventListener('analytics-filter-request', apply);
    return () => window.removeEventListener('analytics-filter-request', apply);
  }, []);

  const queryParams = useMemo(
    () => ({
      termId,
      building,
      room,
      courseCode,
      componentType,
      status: statusFilter,
    }),
    [building, componentType, courseCode, room, statusFilter, termId],
  );

  useEffect(() => {
    setActiveAnalyticsFilters(queryParams);
    return () => setActiveAnalyticsFilters({});
  }, [queryParams]);

  const loadAnalytics = useCallback(async () => {
    if (!termsLoaded) return;
    setLoading(true);
    setError('');
    try {
      const [sumData, utilData, fillData, demandData, hotData, recData] = await Promise.all([
        getAnalyticsSummary(queryParams),
        getAnalyticsUtilization(queryParams),
        getAnalyticsFillRates(queryParams),
        getAnalyticsDemandSupply(queryParams),
        getAnalyticsHotspots(queryParams),
        getAnalyticsRecommendations(queryParams),
      ]);
      setSummary(sumData);
      setUtilization(utilData);
      setFillRates(fillData);
      setDemandSupply(demandData);
      setHotspots(hotData);
      setRecommendations(recData);
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Could not load analytics.');
    } finally {
      setLoading(false);
    }
  }, [queryParams, termsLoaded]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const handleExportCsv = async () => {
    setExporting(true);
    setNotice('');
    setError('');
    try {
      const filename = await downloadAnalyticsCsv(queryParams, activeTab);
      setNotice(`Exported ${filename}.`);
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Could not export CSV.');
    } finally {
      setExporting(false);
    }
  };

  const buildingOptions = utilization?.buildings || fillRates?.buildings || [];
  const roomOptions = useMemo(() => {
    const raw = utilization?.allRooms || fillRates?.allRooms || [];
    if (!building) return raw;
    return raw.filter((r) => r.toUpperCase().startsWith(building.toUpperCase()));
  }, [building, fillRates?.allRooms, utilization?.allRooms]);

  const activeTerm = terms.find((t) => t.status === 'Active');

  return (
    <div className="an-page">
      <div className="an-topbar">
        <Link to="/dashboard" className="btn-secondary btn-sm">
          ← Back to dashboard
        </Link>
        <button
          type="button"
          className="btn-primary btn-sm"
          onClick={handleExportCsv}
          disabled={loading || exporting}
        >
          {exporting ? 'Exporting CSV…' : 'Export current view (CSV)'}
        </button>
      </div>

      <PageHero
        eyebrow="Capacity & Demand"
        iconPath="/analytics"
        title="Capacity & Demand Analytics"
        subtitle="Forward-looking seat shortages, room utilization heatmaps, fill rates, and slot-change hotspots."
      />

      {/* Filter Bar */}
      <section className="an-filters" aria-label="Analytics filters">
        <div className="an-field">
          <label htmlFor="an-term">Academic term</label>
          <select
            id="an-term"
            value={termId}
            onChange={(e) => setTermId(e.target.value)}
          >
            {terms.length === 0 && <option value="">Current / Active term</option>}
            {terms.map((t) => (
              <option key={t._id} value={t._id}>
                {t.season} {t.academicYear} ({t.status})
              </option>
            ))}
          </select>
        </div>

        <div className="an-field">
          <label htmlFor="an-building">Building</label>
          <select
            id="an-building"
            value={building}
            onChange={(e) => {
              setBuilding(e.target.value);
              setRoom('');
            }}
          >
            <option value="">All buildings</option>
            {buildingOptions.map((b) => (
              <option key={b} value={b}>{b}</option>
            ))}
          </select>
        </div>

        <div className="an-field">
          <label htmlFor="an-room">Room</label>
          <select id="an-room" value={room} onChange={(e) => setRoom(e.target.value)}>
            <option value="">All rooms</option>
            {roomOptions.map((r) => (
              <option key={r} value={r}>{r}</option>
            ))}
          </select>
        </div>

        <div className="an-field">
          <label htmlFor="an-course">Course code</label>
          <input
            id="an-course"
            type="text"
            placeholder="e.g. CSEN 401"
            value={courseCode}
            onChange={(e) => setCourseCode(e.target.value)}
          />
        </div>

        <div className="an-field">
          <label htmlFor="an-component">Component</label>
          <select id="an-component" value={componentType} onChange={(e) => setComponentType(e.target.value)}>
            <option value="">All components</option>
            <option value="lecture">Lecture</option>
            <option value="tutorial">Tutorial</option>
            <option value="lab">Lab</option>
          </select>
        </div>

        <div className="an-field">
          <label htmlFor="an-status">Fill status</label>
          <select id="an-status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">All statuses</option>
            <option value="full">Full (100%)</option>
            <option value="almost_full">Almost full (≥ 90%)</option>
            <option value="underused">Underused (&lt; 30%)</option>
            <option value="balanced">Balanced (30–89%)</option>
          </select>
        </div>

        {(building || room || courseCode || componentType || statusFilter) && (
          <button
            type="button"
            className="btn-secondary btn-sm"
            onClick={() => {
              setBuilding('');
              setRoom('');
              setCourseCode('');
              setComponentType('');
              setStatusFilter('');
            }}
          >
            Clear filters
          </button>
        )}
      </section>

      {notice && (
        <div className="alert success" role="status">
          {notice}
        </div>
      )}

      {error && (
        <div className="alert error" role="alert">
          {error}
        </div>
      )}

      {loading && <LoadingState label="Computing analytics across terms, offerings, and student progress" />}

      {!loading && summary && (
        <>
          {/* Summary Cards */}
          <section className="an-kpi-grid" aria-label="Analytics summary metrics">
            <article className="an-kpi-card">
              <span className="an-kpi-label">Total Published Seats</span>
              <strong className="an-kpi-value">{summary.totalPublishedSeats}</strong>
              <span className="an-kpi-sub">{summary.totalGroups} published group slot(s)</span>
            </article>
            <article className="an-kpi-card">
              <span className="an-kpi-label">Assigned Seats</span>
              <strong className="an-kpi-value">{summary.totalAssignedSeats}</strong>
              <span className="an-kpi-sub">Across active offerings</span>
            </article>
            <article className="an-kpi-card">
              <span className="an-kpi-label">Overall Seat Utilization</span>
              <strong className="an-kpi-value">{summary.overallSeatUtilizationPercent}%</strong>
              <span className="an-kpi-sub">Room time-block usage: {summary.roomUtilizationPercent}%</span>
            </article>
            <article className="an-kpi-card">
              <span className="an-kpi-label">Full / Imbalanced Groups</span>
              <strong className="an-kpi-value">{summary.fullGroupsCount}</strong>
              <span className="an-kpi-sub">
                {summary.almostFullGroupsCount} almost full · {summary.underusedGroupsCount} underused
              </span>
            </article>
            <article className={`an-kpi-card ${summary.shortageCoursesCount > 0 ? 'is-alert' : ''}`}>
              <span className="an-kpi-label">
                Course Shortages {summary.shortageCoursesCount > 0 ? '⚠' : '✓'}
              </span>
              <strong className="an-kpi-value">{summary.shortageCoursesCount}</strong>
              <span className="an-kpi-sub">
                {summary.totalSeatShortage} seat deficit · {summary.hotspotsCount} change request(s)
              </span>
            </article>
          </section>

          {summary.empty ? (
            <div className="an-empty" role="status">
              <h2 style={{ marginTop: 0 }}>No offering capacity or request data for this term</h2>
              <p>
                No published course offerings or slot-change requests exist yet for{' '}
                <strong>{summary.term?.season} {summary.term?.academicYear}</strong>.
              </p>
              <div style={{ display: 'flex', gap: '0.6rem', justifyContent: 'center', flexWrap: 'wrap' }}>
                {activeTerm && activeTerm._id !== termId && (
                  <button type="button" className="btn-primary btn-sm" onClick={() => setTermId(activeTerm._id)}>
                    Switch to {activeTerm.season} {activeTerm.academicYear}
                  </button>
                )}
                <Link to="/catalogue" className="btn-secondary btn-sm">
                  Go to Catalogue &amp; Offerings
                </Link>
              </div>
            </div>
          ) : (
            <>
              {/* View Selector Tabs */}
              <nav className="an-tabs" aria-label="Analytics views">
                {TABS.map((tab) => {
                  const badgeCount =
                    tab.id === 'demand-supply'
                      ? demandSupply?.shortageCoursesCount
                      : tab.id === 'fill-rates'
                        ? fillRates?.groups?.length
                        : tab.id === 'hotspots'
                          ? hotspots?.totalRequests
                          : tab.id === 'recommendations'
                            ? recommendations?.recommendations?.length
                            : null;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      className={`an-tab ${activeTab === tab.id ? 'is-active' : ''}`}
                      onClick={() => setActiveTab(tab.id)}
                    >
                      {tab.label}
                      {badgeCount !== null && badgeCount !== undefined && (
                        <span className="an-tab-count">{badgeCount}</span>
                      )}
                    </button>
                  );
                })}
              </nav>

              {/* View 1: Demand vs Supply */}
              {activeTab === 'demand-supply' && demandSupply && (
                <section className="an-panel" aria-label="Demand versus Supply">
                  <div className="an-panel-head">
                    <div>
                      <h2>Expected Demand vs Published Supply</h2>
                      <p className="hint" style={{ margin: '0.2rem 0 0' }}>
                        Evaluated across {demandSupply.activeAdvisingStudentsCount} active advising student(s) in {demandSupply.term?.season} {demandSupply.term?.academicYear}.
                      </p>
                    </div>
                    <div className="an-info-wrap">
                      <button
                        type="button"
                        className="an-info-btn"
                        aria-expanded={showDemandInfo}
                        onClick={() => setShowDemandInfo((v) => !v)}
                      >
                        <span aria-hidden="true">ⓘ</span> How demand is calculated
                      </button>
                    </div>
                  </div>

                  {showDemandInfo && (
                    <div className="an-info-box" role="note">
                      <strong>Demand formula:</strong> {demandSupply.demandDefinition}
                    </div>
                  )}

                  {demandSupply.courses.length === 0 ? (
                    <div className="an-empty">No matching courses found for the current filters.</div>
                  ) : (
                    <>
                      <DemandSupplyChart courses={demandSupply.courses} />
                      <div className="an-table-wrap">
                        <table className="an-table">
                          <thead>
                            <tr>
                              <th>Course</th>
                              <th>Component</th>
                              <th>Forced Demand</th>
                              <th>Standard-Path Demand</th>
                              <th>Total Demand</th>
                              <th>Published Seats</th>
                              <th>Gap (Supply − Demand)</th>
                              <th>Status</th>
                            </tr>
                          </thead>
                          <tbody>
                            {demandSupply.courses.flatMap((course) =>
                              course.components.map((comp) => (
                                <tr key={`${course.courseCode}-${comp.componentType}`}>
                                  <td>
                                    <strong>{course.courseCode}</strong>
                                    <br />
                                    <small className="hint">{course.courseName}</small>
                                  </td>
                                  <td style={{ textTransform: 'capitalize' }}>{comp.componentType}</td>
                                  <td>{course.forcedDemand}</td>
                                  <td>{course.standardDemand}</td>
                                  <td><strong>{comp.demand}</strong></td>
                                  <td>{comp.publishedSeats} ({comp.groupCount} grp)</td>
                                  <td>
                                    <strong style={{ color: comp.gap < 0 ? '#a81c36' : '#0b6b49' }}>
                                      {comp.gap > 0 ? `+${comp.gap}` : comp.gap}
                                    </strong>
                                  </td>
                                  <td>
                                    {comp.hasShortage ? (
                                      <span className="an-badge is-shortage">⚠ Shortage of {comp.shortage}</span>
                                    ) : (
                                      <span className="an-badge is-ok">✓ Covered</span>
                                    )}
                                  </td>
                                </tr>
                              )),
                            )}
                          </tbody>
                        </table>
                      </div>
                    </>
                  )}
                </section>
              )}

              {/* View 2: Room Utilization Heatmap */}
              {activeTab === 'utilization' && utilization && (
                <section className="an-panel" aria-label="Room utilization heatmap">
                  <div className="an-panel-head">
                    <div>
                      <h2>Room Utilization Heatmap (Days × Time Blocks)</h2>
                      <p className="hint" style={{ margin: '0.2rem 0 0' }}>
                        Tracking {utilization.totalRoomsCount} room(s) · Average time-block usage {utilization.overallUtilizationPercent}%.
                      </p>
                    </div>
                    <div className="an-chart-legend" style={{ marginBottom: 0 }}>
                      <span><span className="an-legend-dot" style={{ background: '#f7f8fa', border: '1px solid #d1d5db' }} />0% idle</span>
                      <span><span className="an-legend-dot" style={{ background: '#e1f3ea' }} />1–35% low</span>
                      <span><span className="an-legend-dot" style={{ background: '#fdecc8' }} />36–70% moderate</span>
                      <span><span className="an-legend-dot" style={{ background: '#fbd9df' }} />71–100% peak</span>
                    </div>
                  </div>

                  {utilization.totalRoomsCount === 0 ? (
                    <div className="an-empty">No rooms match the selected building/room filters.</div>
                  ) : (
                    <div className="an-heatmap-scroll">
                      <table className="an-heatmap-table">
                        <thead>
                          <tr>
                            <th>Day</th>
                            {utilization.timeBlocks.map((b) => (
                              <th key={b.key}>
                                {b.label}
                                <br />
                                <small>{b.startTime}–{b.endTime}</small>
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {utilization.days.map((day) => (
                            <tr key={day}>
                              <th scope="row" className="an-heatmap-day">{day}</th>
                              {utilization.timeBlocks.map((b) => {
                                const cell = utilization.cells.find(
                                  (c) => c.day === day && c.blockKey === b.key,
                                );
                                const pct = cell?.utilizationPercent ?? 0;
                                return (
                                  <td
                                    key={b.key}
                                    className={`an-heat-cell ${heatTier(pct)}`}
                                    title={
                                      cell
                                        ? `${day} ${b.startTime}–${b.endTime}: ${cell.roomsInUseCount}/${cell.totalRoomsCount} rooms (${pct}%)\nIn use: ${cell.roomsInUse.join(', ') || 'None'}\nUnused: ${cell.unusedRooms.slice(0, 6).join(', ') || 'None'}`
                                        : ''
                                    }
                                  >
                                    <span className="an-heat-pct">{pct}%</span>
                                    <span className="an-heat-meta">
                                      {cell?.roomsInUseCount ?? 0}/{cell?.totalRoomsCount ?? 0} rooms
                                    </span>
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              )}

              {/* View 3: Offering Fill Rates */}
              {activeTab === 'fill-rates' && fillRates && (
                <section className="an-panel" aria-label="Offering fill rates">
                  <div className="an-panel-head">
                    <div>
                      <h2>Offering Fill Rates by Course &amp; Group</h2>
                      <p className="hint" style={{ margin: '0.2rem 0 0' }}>
                        Thresholds: Almost full ≥ {fillRates.thresholds?.almostFullPercent ?? 90}% · Underused &lt; {fillRates.thresholds?.underusedPercent ?? 30}%.
                      </p>
                    </div>
                  </div>

                  {fillRates.groups.length === 0 ? (
                    <div className="an-empty">No slot groups match the selected filters.</div>
                  ) : (
                    <div className="an-table-wrap">
                      <table className="an-table">
                        <thead>
                          <tr>
                            <th>Course</th>
                            <th>Component &amp; Group</th>
                            <th>Schedule &amp; Room</th>
                            <th>Assigned / Capacity</th>
                            <th>Fill Rate</th>
                            <th>Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {fillRates.groups.map((g, idx) => (
                            <tr key={`${g.offeringId}-${g.componentType}-${g.groupNumber}-${idx}`}>
                              <td>
                                <strong>{g.courseCode}</strong>
                                <br />
                                <small className="hint">{g.courseName}</small>
                              </td>
                              <td>
                                <span style={{ textTransform: 'capitalize' }}>{g.componentType}</span> ·{' '}
                                <strong>{g.groupNumber}</strong>
                              </td>
                              <td>
                                {g.day} {g.startTime}–{g.endTime}
                                <br />
                                <small className="hint">{g.room || 'TBA'} ({g.building})</small>
                              </td>
                              <td>
                                <strong>{g.assigned}</strong> / {g.capacity}{' '}
                                <small className="hint">({g.remaining} left)</small>
                              </td>
                              <td>
                                <span className="an-meter" aria-hidden="true">
                                  <span
                                    className={`an-meter-fill is-${g.status}`}
                                    style={{ width: `${g.utilizationPercent}%` }}
                                  />
                                </span>
                                <strong>{g.utilizationPercent}%</strong>
                              </td>
                              <td>
                                <span className={`an-badge is-${g.status}`}>
                                  <span aria-hidden="true">{FILL_BADGE_ICON[g.status] || '•'}</span>{' '}
                                  {g.statusLabel}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              )}

              {/* View 4: Request Hotspots */}
              {activeTab === 'hotspots' && hotspots && (
                <section className="an-panel" aria-label="Slot-change request hotspots">
                  <div className="an-panel-head">
                    <div>
                      <h2>Slot-Change Request Hotspots</h2>
                      <p className="hint" style={{ margin: '0.2rem 0 0' }}>
                        {hotspots.totalRequests} total slot-change request(s) analyzed in {hotspots.term?.season} {hotspots.term?.academicYear}.
                      </p>
                    </div>
                  </div>

                  {hotspots.totalRequests === 0 ? (
                    <div className="an-empty">No slot-change requests recorded for this term yet.</div>
                  ) : (
                    <div className="an-two-col">
                      <div>
                        <h3 style={{ marginTop: 0 }}>Most Requested Outgoing Slots</h3>
                        <div className="an-table-wrap">
                          <table className="an-table">
                            <thead>
                              <tr>
                                <th>Course &amp; Group</th>
                                <th>Time &amp; Room</th>
                                <th>Requests</th>
                              </tr>
                            </thead>
                            <tbody>
                              {hotspots.mostRequestedFrom.map((item, idx) => (
                                <tr key={idx}>
                                  <td>
                                    <strong>{item.courseCode}</strong> ({item.componentType} {item.groupNumber})
                                  </td>
                                  <td>
                                    {item.day} {item.startTime}–{item.endTime}
                                    <br />
                                    <small className="hint">{item.room || 'TBA'}</small>
                                  </td>
                                  <td>
                                    <strong>{item.requestCount}</strong>{' '}
                                    <small className="hint">
                                      ({item.pendingCount} pending, {item.approvedCount} approved)
                                    </small>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>

                      <div>
                        <h3 style={{ marginTop: 0 }}>Most Requested Replacements</h3>
                        {hotspots.mostRequestedReplacements.length === 0 ? (
                          <div className="an-empty">No approved replacements or target group mentions yet.</div>
                        ) : (
                          <div className="an-table-wrap">
                            <table className="an-table">
                              <thead>
                                <tr>
                                  <th>Course &amp; Target</th>
                                  <th>Time / Room</th>
                                  <th>Requests</th>
                                </tr>
                              </thead>
                              <tbody>
                                {hotspots.mostRequestedReplacements.map((item, idx) => (
                                  <tr key={idx}>
                                    <td>
                                      <strong>{item.courseCode}</strong> ({item.componentType} {item.groupNumber || '—'})
                                    </td>
                                    <td>
                                      {item.day || 'Any day'} {item.startTime ? `${item.startTime}–${item.endTime}` : ''}
                                      {item.room && <><br /><small className="hint">{item.room}</small></>}
                                    </td>
                                    <td>
                                      <strong>{item.requestCount}</strong>{' '}
                                      <small className="hint">
                                        ({item.source === 'approved' ? 'Approved slot' : 'Student note'})
                                      </small>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </section>
              )}

              {/* View 5: Recommendations Panel */}
              {activeTab === 'recommendations' && recommendations && (
                <section className="an-panel" aria-label="Actionable recommendations">
                  <div className="an-panel-head">
                    <div>
                      <h2>Actionable Recommendations</h2>
                      <p className="hint" style={{ margin: '0.2rem 0 0' }}>
                        Rule-based capacity, rebalancing, room, and hotspot suggestions backed by live counts.
                      </p>
                    </div>
                  </div>

                  {recommendations.recommendations.length === 0 ? (
                    <div className="an-empty">No capacity anomalies or rebalancing alerts detected for the current filters.</div>
                  ) : (
                    <div className="an-rec-grid">
                      {recommendations.recommendations.map((rec) => (
                        <article key={rec.id} className="an-rec-card">
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                            <span className={`an-badge is-${rec.severity}`}>
                              <span aria-hidden="true">{REC_ICON[rec.severity] || '•'}</span>{' '}
                              {rec.category} · {rec.severity}
                            </span>
                            {rec.courseCode && <small className="hint"><strong>{rec.courseCode}</strong></small>}
                          </div>
                          <h3>{rec.title}</h3>
                          <p>{rec.detail}</p>
                        </article>
                      ))}
                    </div>
                  )}
                </section>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
