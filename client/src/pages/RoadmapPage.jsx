import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import LoadingState from '../components/common/LoadingState';
import SearchField from '../components/common/SearchField';
import RecordsBackLink, { useBackHere } from '../components/students/RecordsBackLink';
import { ROLES } from '../constants/roles';
import { useAuth } from '../context/AuthContext';
import { getMyRoadmap, getStudentRoadmap } from '../services/roadmapService';
import './RoadmapPage.css';

// Status color coding (unchanged palette) + an icon so color is never the only signal.
const STATUS_META = {
  completed: { label: 'Completed', icon: '✓', fill: '#e3f7ec', stroke: '#0f8a5f', textColor: '#0b6b49', dash: undefined },
  in_progress: { label: 'In progress', icon: '▶', fill: '#e6f0fe', stroke: '#2160bd', textColor: '#164f9c', dash: undefined },
  available: { label: 'Available now', icon: '★', fill: '#fef2da', stroke: '#d98c17', textColor: '#7a4c00', dash: undefined },
  locked: { label: 'Locked', icon: '🔒', fill: '#f1f3f5', stroke: '#8a94a0', textColor: '#424852', dash: undefined },
  failed: { label: 'Failed - Retake', icon: '▲', fill: '#fde8ec', stroke: '#c92a47', textColor: '#a81c36', dash: undefined },
  not_offered_this_season: { label: 'Off season', icon: '○', fill: '#f4f0fa', stroke: '#7767a6', textColor: '#534678', dash: '6 4' },
};

const TYPE_LABEL = { core: 'Core requirement', huma: 'Humanities', elective: 'Elective' };
const TYPE_ORDER = { core: 0, huma: 1, elective: 2 };

// Pill node geometry with generous gaps between semesters and courses.
const PILL_W = 132;
const PILL_H = 46;
const COL_W = 192;
const ROW_GAP = 28;
const PAD_X = 16;
const HEADER_H = 84;
const PAD_BOTTOM = 24;
const CHAIN_AMBER = '#e89b25';

function getStatusMeta(status) {
  return STATUS_META[status] || STATUS_META.locked;
}

function normalizeCode(value) {
  return String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function collectUpstream(startCode, prereqMap, visited = new Set()) {
  for (const prereq of prereqMap.get(startCode) || []) {
    if (!visited.has(prereq)) {
      visited.add(prereq);
      collectUpstream(prereq, prereqMap, visited);
    }
  }
  return visited;
}

// Deepest prerequisite chain ending at `code` (used for the breadcrumb).
function deepestChain(code, prereqMap, memo = new Map(), visiting = new Set()) {
  if (memo.has(code)) return memo.get(code);
  if (visiting.has(code)) return [code];
  visiting.add(code);
  let best = [];
  for (const prereq of prereqMap.get(code) || []) {
    const candidate = deepestChain(prereq, prereqMap, memo, visiting);
    if (candidate.length > best.length) best = candidate;
  }
  visiting.delete(code);
  const chain = [...best, code];
  memo.set(code, chain);
  return chain;
}

export default function RoadmapPage() {
  const { studentId: routeStudentId } = useParams();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const isAdvisingStudent = user?.role === ROLES.ADVISING_STUDENT;
  const studentId = isAdvisingStudent ? user?.id || user?._id : routeStudentId;
  const listPath = user?.role === ROLES.COORDINATOR ? '/students' : '/advisor/students';
  const backHere = useBackHere('Back to degree roadmap');
  const svgRef = useRef(null);

  const [roadmap, setRoadmap] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [filterMode, setFilterMode] = useState('all'); // 'all' | 'remaining' | 'available'
  const [searchQuery, setSearchQuery] = useState('');
  const [hoveredCode, setHoveredCode] = useState(null);
  const [selectedKey, setSelectedKey] = useState(null);

  const loadRoadmap = useCallback(() => {
    if (!studentId && !isAdvisingStudent) return undefined;
    let active = true;
    setLoading(true);
    setError('');
    const requestPromise = isAdvisingStudent ? getMyRoadmap() : getStudentRoadmap(studentId);
    requestPromise
      .then((data) => {
        if (!active) return;
        setRoadmap(data);
        const highlightParam = searchParams.get('highlight') || searchParams.get('course');
        if (highlightParam) {
          const target = (data.nodes || []).find(
            (n) => normalizeCode(n.code) === normalizeCode(highlightParam),
          );
          if (target) {
            setSelectedKey(target.isElectiveSlot && target.semester == null ? 'ELECTIVE_SLOT' : target.code);
          }
        }
      })
      .catch((err) => {
        if (!active) return;
        setRoadmap(null);
        setError(err.message || 'Could not load degree roadmap.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isAdvisingStudent, searchParams, studentId]);

  useEffect(() => {
    const cleanup = loadRoadmap();
    return cleanup;
  }, [loadRoadmap]);

  useEffect(() => {
    if (!selectedKey) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setSelectedKey(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedKey]);

  const graphIndex = useMemo(() => {
    const nodeByCode = new Map();
    const prereqMap = new Map();
    for (const node of roadmap?.nodes || []) {
      nodeByCode.set(node.code, node);
      prereqMap.set(node.code, node.prerequisites || []);
    }
    return { nodeByCode, prereqMap };
  }, [roadmap]);

  const visualColumns = useMemo(() => {
    if (!roadmap) return { columns: [], positionedNodes: [], width: 1200, height: 520 };

    const q = searchQuery.trim().toLowerCase();
    const matchesFilter = (node) => {
      if (filterMode === 'remaining' && node.status === 'completed') return false;
      if (filterMode === 'available' && node.status !== 'available') return false;
      if (q) {
        const hay = `${node.code} ${node.name}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    };

    const semesterBuckets = new Map();
    for (let s = 1; s <= 10; s += 1) semesterBuckets.set(s, []);

    const unscheduledNonElectives = [];
    for (const node of roadmap.nodes || []) {
      if (node.isElectiveSlot && node.semester == null) continue;
      if (!matchesFilter(node)) continue;
      const sem = Number(node.semester);
      if (sem >= 1 && sem <= 10) semesterBuckets.get(sem).push(node);
      else unscheduledNonElectives.push(node);
    }

    const columns = [];
    for (let s = 1; s <= 10; s += 1) {
      const items = semesterBuckets
        .get(s)
        .sort((a, b) => (TYPE_ORDER[a.type] ?? 9) - (TYPE_ORDER[b.type] ?? 9) || a.code.localeCompare(b.code));
      // Keep every semester column in "Show all" so the timeline reads 01 → 10 like the mockup.
      if (items.length > 0 || (filterMode === 'all' && !q)) {
        columns.push({ key: `sem-${s}`, kicker: 'Semester', label: String(s).padStart(2, '0'), items });
      }
    }

    if (unscheduledNonElectives.length > 0) {
      columns.push({ key: 'unscheduled', kicker: '', label: 'Other', items: unscheduledNonElectives });
    }

    const electiveSlot = roadmap.electiveSlots?.[0] || null;
    if (electiveSlot) {
      const matchingOptions = electiveSlot.options.filter((opt) => {
        if (filterMode === 'remaining' && opt.status === 'completed') return false;
        if (filterMode === 'available' && opt.status !== 'available') return false;
        if (q) {
          const hay = `${opt.code} ${opt.name} elective slot`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
      if (matchingOptions.length > 0) {
        columns.push({
          key: 'electives',
          kicker: '',
          label: 'Electives',
          items: [
            {
              ...electiveSlot,
              key: 'ELECTIVE_SLOT',
              isGroupedElectiveSlot: true,
              pillText: `Electives ×${matchingOptions.length}`,
              matchingOptions,
              onCriticalPath: false,
            },
          ],
        });
      }
    }

    const maxRows = columns.reduce((max, col) => Math.max(max, col.items.length), 1);
    const positionedNodes = [];

    columns.forEach((col, colIdx) => {
      const colX = PAD_X + colIdx * COL_W;
      col.centerX = colX + COL_W / 2;
      const x = col.centerX - PILL_W / 2;
      col.items.forEach((item, rowIdx) => {
        positionedNodes.push({
          ...item,
          nodeKey: item.key || item.code,
          x,
          y: HEADER_H + rowIdx * (PILL_H + ROW_GAP),
        });
      });
    });

    const width = Math.max(900, PAD_X * 2 + columns.length * COL_W);
    const height = Math.max(320, HEADER_H + maxRows * (PILL_H + ROW_GAP) + PAD_BOTTOM);
    return { columns, positionedNodes, width, height };
  }, [filterMode, roadmap, searchQuery]);

  const posByCode = useMemo(
    () => new Map(visualColumns.positionedNodes.map((n) => [n.nodeKey, n])),
    [visualColumns.positionedNodes],
  );

  // The course the explorer, breadcrumb and highlight follow: hover first, then the clicked course.
  const focusKey = hoveredCode || selectedKey;

  const chainSets = useMemo(() => {
    if (!focusKey || !graphIndex.nodeByCode.has(focusKey)) return null;
    const up = collectUpstream(focusKey, graphIndex.prereqMap, new Set());
    const down = new Set(graphIndex.nodeByCode.get(focusKey)?.unlocks || []);
    return { up, down, all: new Set([focusKey, ...up, ...down]) };
  }, [focusKey, graphIndex]);

  const breadcrumb = useMemo(() => {
    if (!focusKey || !graphIndex.nodeByCode.has(focusKey)) return null;
    const chain = deepestChain(focusKey, graphIndex.prereqMap);
    const directUnlocks = graphIndex.nodeByCode.get(focusKey)?.directUnlocks || [];
    return { chain, directUnlocks };
  }, [focusKey, graphIndex]);

  const selectedNode = useMemo(() => {
    if (!roadmap || !selectedKey) return null;
    if (selectedKey === 'ELECTIVE_SLOT') {
      return { isGroupedElectiveSlot: true, ...(roadmap.electiveSlots?.[0] || {}) };
    }
    return graphIndex.nodeByCode.get(selectedKey) || null;
  }, [graphIndex.nodeByCode, roadmap, selectedKey]);

  const criticalTermByCode = useMemo(() => {
    const map = new Map();
    for (const item of roadmap?.criticalPath?.termSchedule || []) {
      map.set(item.code, `${item.season} ${item.academicYear}`);
    }
    return map;
  }, [roadmap]);

  const hideHoverCard = () => {
    setHoveredCode(null);
  };

  const handleExportSvg = () => {
    if (!svgRef.current) return;
    const serializer = new XMLSerializer();
    const source = serializer.serializeToString(svgRef.current);
    const blob = new Blob([source], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `roadmap-${roadmap?.student?.studentId || 'student'}.svg`;
    link.click();
    URL.revokeObjectURL(url);
  };

  if (isAdvisingStudent && routeStudentId) {
    return <Navigate to="/roadmap" replace />;
  }

  const studentSummary = roadmap?.student;
  const gradTerm = roadmap?.earliestGraduationTerm;
  const hoveredNode = hoveredCode ? posByCode.get(hoveredCode) : null;

  return (
    <section className="page roadmap-page">
      <RecordsBackLink />

      <header className="roadmap-topbar">
        <div className="roadmap-title-block">
          <h1>{isAdvisingStudent ? 'My Degree Roadmap' : 'Student Degree Roadmap'}</h1>
          <p>
            {studentSummary
              ? `${studentSummary.fullName} · ${studentSummary.studentId} · ${studentSummary.major} · Semester ${studentSummary.currentSemester}`
              : 'Prerequisite chains, course eligibility, and critical path to graduation'}
          </p>
        </div>

        {roadmap && (
          <div className="roadmap-stats">
            <div className="roadmap-stat">
              <span className="roadmap-stat-label">Progress</span>
              <span className="roadmap-stat-value">
                {studentSummary.completedHours} / {studentSummary.totalHours} cr ({studentSummary.percentProgress}%)
              </span>
              <span className="roadmap-progress-track" aria-hidden="true">
                <span className="roadmap-progress-fill" style={{ width: `${studentSummary.percentProgress}%` }} />
              </span>
            </div>
            <div className="roadmap-stat">
              <span className="roadmap-stat-label">Remaining</span>
              <span className="roadmap-stat-value">
                {studentSummary.remainingCoursesCount} courses
                {studentSummary.failedCoursesCount > 0 ? ` · ${studentSummary.failedCoursesCount} failed` : ''}
              </span>
            </div>
            <div className="roadmap-stat">
              <span className="roadmap-stat-label">Earliest graduation</span>
              <span className="roadmap-stat-value">
                {studentSummary.degreeCompleted
                  ? 'Completed'
                  : gradTerm
                    ? `${gradTerm.season} ${gradTerm.academicYear}`
                    : 'Pending'}
              </span>
            </div>
            <div className="roadmap-stat">
              <span className="roadmap-stat-label">GPA</span>
              <span className="roadmap-stat-value">
                {studentSummary.gpa ?? '—'} · {studentSummary.standing}
              </span>
            </div>
          </div>
        )}

        {roadmap && (
          <div className="roadmap-actions">
            <Link
              to={isAdvisingStudent ? '/academic-history' : `/academic-history/${studentSummary.id}`}
              state={{ back: backHere }}
              className="btn-secondary"
            >
              Academic history
            </Link>
            <button type="button" className="btn-secondary" onClick={handleExportSvg}>
              Export SVG
            </button>
          </div>
        )}
      </header>

      {!studentId && !isAdvisingStudent && (
        <p className="hint">
          Open a student from the <Link to={listPath}>student list</Link> to inspect their degree roadmap.
        </p>
      )}

      {loading && <LoadingState label="Building degree roadmap" />}

      {error && (
        <div className="alert error roadmap-error" role="alert">
          <span>{error}</span>
          <button type="button" className="btn-secondary" onClick={loadRoadmap}>
            Retry
          </button>
        </div>
      )}

      {roadmap && (
        <>
          <div className="roadmap-toolbar">
            <div className="roadmap-filter-group" role="group" aria-label="Filter roadmap courses">
              {[
                { id: 'all', label: 'Show all' },
                { id: 'remaining', label: 'Only remaining' },
                { id: 'available', label: 'Available now' },
              ].map((option) => (
                <button
                  key={option.id}
                  type="button"
                  className={`roadmap-filter-pill ${filterMode === option.id ? 'is-active' : ''}`}
                  onClick={() => setFilterMode(option.id)}
                >
                  {option.label}
                </button>
              ))}
            </div>

            <div className="roadmap-legend" aria-label="Course status legend">
              {Object.entries(STATUS_META).map(([key, meta]) => (
                <span key={key} className="roadmap-legend-item">
                  <span className="roadmap-legend-icon" style={{ color: meta.stroke }} aria-hidden="true">
                    {meta.icon}
                  </span>
                  {meta.label}
                </span>
              ))}
              <span className="roadmap-legend-item">
                <span className="roadmap-legend-icon" style={{ color: '#e8590c' }} aria-hidden="true">✦</span>
                Critical
              </span>
            </div>

            <div className="roadmap-search-wrap">
              <SearchField
                id="roadmap-course-search"
                label="Search course"
                value={searchQuery}
                onChange={setSearchQuery}
                placeholder="Search code or title…"
              />
            </div>
          </div>

          {roadmap.dataWarnings?.length > 0 && (
            <details className="roadmap-warnings">
              <summary>
                {roadmap.dataWarnings.length} catalog data warning{roadmap.dataWarnings.length === 1 ? '' : 's'} detected (handled safely)
              </summary>
              <ul>
                {roadmap.dataWarnings.map((warning, idx) => (
                  <li key={idx}>{warning.message}</li>
                ))}
              </ul>
            </details>
          )}

          <div className="roadmap-breadcrumb" aria-live="polite">
            {breadcrumb ? (
              <>
                {breadcrumb.chain.map((code, idx) => {
                  const isLast = idx === breadcrumb.chain.length - 1;
                  return (
                    <span key={code} className="roadmap-crumb-group">
                      {idx > 0 && <span className="roadmap-crumb-arrow" aria-hidden="true">→</span>}
                      <span className={`roadmap-crumb ${isLast ? 'is-current' : ''}`}>
                        {code}
                        {isLast ? (hoveredCode ? ' (Current Hover)' : ' (Selected)') : ''}
                      </span>
                    </span>
                  );
                })}
                {breadcrumb.directUnlocks.length > 0 && (
                  <span className="roadmap-crumb-group">
                    <span className="roadmap-crumb-arrow" aria-hidden="true">→</span>
                    <span className="roadmap-crumb is-unlock">Unlocks {breadcrumb.directUnlocks.join(', ')}</span>
                  </span>
                )}
              </>
            ) : (
              <span className="roadmap-crumb is-hint">Hover a course to trace its prerequisite chain</span>
            )}
          </div>

          {visualColumns.positionedNodes.length === 0 ? (
            <p className="hint roadmap-empty">
              No courses match your current filter or search. Try clearing the search or choosing &ldquo;Show all&rdquo;.
            </p>
          ) : (
            <div className="roadmap-stage">
              <div className="roadmap-canvas">
                <svg
                  ref={svgRef}
                  className="roadmap-svg"
                  viewBox={`0 0 ${visualColumns.width} ${visualColumns.height}`}
                  preserveAspectRatio="xMidYMin meet"
                  role="img"
                  aria-label={`Degree roadmap for ${studentSummary.major} showing semester columns and prerequisite chains`}
                >
                  <defs>
                    <filter id="pill-shadow" x="-10%" y="-20%" width="120%" height="150%">
                      <feDropShadow dx="0" dy="2" stdDeviation="2.5" floodColor="#111418" floodOpacity="0.09" />
                    </filter>
                    <marker id="roadmap-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                      <path d="M 0 1 L 10 5 L 0 9 z" fill="#b3bac4" />
                    </marker>
                    <marker id="roadmap-arrow-active" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                      <path d="M 0 1 L 10 5 L 0 9 z" fill={CHAIN_AMBER} />
                    </marker>
                  </defs>

                  {/* Black semester header banners with white text and dashed column guides */}
                  {visualColumns.columns.map((col) => (
                    <g key={col.key}>
                      <line
                        x1={col.centerX + COL_W / 2}
                        y1={HEADER_H - 12}
                        x2={col.centerX + COL_W / 2}
                        y2={visualColumns.height - 6}
                        stroke="#dfe3e8"
                        strokeWidth={1.2}
                        strokeDasharray="5 6"
                      />
                      <rect
                        x={col.centerX - PILL_W / 2}
                        y={8}
                        width={PILL_W}
                        height={54}
                        rx={14}
                        fill="#111418"
                      />
                      {col.kicker && (
                        <text
                          x={col.centerX}
                          y={24}
                          textAnchor="middle"
                          fontSize="10.5"
                          fontWeight="700"
                          letterSpacing="1.2"
                          fill="#d0d5dd"
                        >
                          {col.kicker.toUpperCase()}
                        </text>
                      )}
                      <text
                        x={col.centerX}
                        y={col.kicker ? 50 : 41}
                        textAnchor="middle"
                        fontSize={col.kicker ? 24 : 16}
                        fontWeight="800"
                        fill="#ffffff"
                      >
                        {col.label}
                      </text>
                    </g>
                  ))}

                  {/* Prerequisite edges: grey by default, amber along the hovered chain (dashed for unlocks) */}
                  {(roadmap.edges || []).map((edge) => {
                    const fromNode = posByCode.get(edge.from);
                    const toNode = posByCode.get(edge.to);
                    if (!fromNode || !toNode) return null;

                    const x1 = fromNode.x + PILL_W;
                    const y1 = fromNode.y + PILL_H / 2;
                    const x2 = toNode.x;
                    const y2 = toNode.y + PILL_H / 2;
                    const sameCol = Math.abs(fromNode.x - toNode.x) < 10;
                    const dx = sameCol ? 36 : Math.max(24, Math.abs(x2 - x1) * 0.5);
                    const d = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2 - 2} ${y2}`;

                    const isUp = chainSets
                      ? chainSets.up.has(edge.from) && (chainSets.up.has(edge.to) || edge.to === focusKey)
                      : false;
                    const isDown = chainSets
                      ? (edge.from === focusKey || chainSets.down.has(edge.from)) && chainSets.down.has(edge.to)
                      : false;
                    const active = isUp || isDown;

                    return (
                      <path
                        key={`${edge.from}->${edge.to}`}
                        className="roadmap-edge"
                        d={d}
                        stroke={active ? CHAIN_AMBER : '#c3c9d1'}
                        strokeWidth={active ? 2.6 : 1.3}
                        strokeDasharray={isDown ? '6 5' : undefined}
                        opacity={chainSets ? (active ? 1 : 0.18) : 0.75}
                        markerEnd={active ? 'url(#roadmap-arrow-active)' : 'url(#roadmap-arrow)'}
                      />
                    );
                  })}

                  {/* Pill course nodes: status color + icon, course code only */}
                  {visualColumns.positionedNodes.map((node) => {
                    const meta = getStatusMeta(node.status);
                    const inChain = !chainSets || chainSets.all.has(node.nodeKey);
                    const isFocus = focusKey === node.nodeKey;
                    const isSelected = selectedKey === node.nodeKey;
                    const label = node.isGroupedElectiveSlot ? node.pillText : node.code;

                    return (
                      <g
                        key={node.nodeKey}
                        className="roadmap-pill-group"
                        transform={`translate(${node.x}, ${node.y})`}
                        opacity={inChain ? 1 : 0.28}
                        tabIndex={0}
                        role="button"
                        aria-label={`${node.code} ${node.name}, ${node.hours} credit hours, ${meta.label}`}
                        onMouseEnter={() => setHoveredCode(node.nodeKey)}
                        onMouseLeave={hideHoverCard}
                        onFocus={() => setHoveredCode(node.nodeKey)}
                        onBlur={hideHoverCard}
                        onClick={() => setSelectedKey(node.nodeKey)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedKey(node.nodeKey);
                          }
                        }}
                      >
                        {chainSets && inChain && (
                          <rect
                            x={-5}
                            y={-5}
                            width={PILL_W + 10}
                            height={PILL_H + 10}
                            rx={(PILL_H + 10) / 2}
                            fill="#f6c46b"
                            opacity={isFocus ? 0.6 : 0.32}
                          />
                        )}
                        <rect
                          className="roadmap-pill-shape"
                          width={PILL_W}
                          height={PILL_H}
                          rx={PILL_H / 2}
                          fill={meta.fill}
                          stroke={isFocus || isSelected ? CHAIN_AMBER : meta.stroke}
                          strokeWidth={isFocus || isSelected ? 3 : node.status === 'failed' ? 2.4 : 1.8}
                          strokeDasharray={isFocus || isSelected ? undefined : meta.dash}
                          filter="url(#pill-shadow)"
                        />
                        <text x={20} y={PILL_H / 2 + 5} textAnchor="middle" fontSize="14" fontWeight="800" fill={meta.stroke}>
                          {meta.icon}
                        </text>
                        <text
                          x={PILL_W / 2 + 9}
                          y={PILL_H / 2 + 6}
                          textAnchor="middle"
                          fontSize={label.length > 10 ? 14 : 16}
                          fontWeight="700"
                          fill="#111418"
                        >
                          {label}
                        </text>
                        {node.onCriticalPath && (
                          <circle cx={PILL_W - 8} cy={7} r={6} fill="#e8590c" stroke="#ffffff" strokeWidth={2} />
                        )}
                      </g>
                    );
                  })}
                </svg>

                {hoveredNode && (() => {
                  const placeBelow = hoveredNode.y < HEADER_H + PILL_H;
                  const centerPct = ((hoveredNode.x + PILL_W / 2) / visualColumns.width) * 100;
                  const anchorPct = placeBelow
                    ? ((hoveredNode.y + PILL_H) / visualColumns.height) * 100
                    : (hoveredNode.y / visualColumns.height) * 100;
                  return (
                    <div
                      className={`roadmap-hover-card ${placeBelow ? 'is-below' : 'is-above'}`}
                      role="tooltip"
                      style={{
                        left: `clamp(140px, ${centerPct}%, calc(100% - 140px))`,
                        top: `${anchorPct}%`,
                      }}
                    >
                      {hoveredNode.isGroupedElectiveSlot ? (
                        <>
                          <strong className="roadmap-hover-code">Elective slot</strong>
                          <span className="roadmap-hover-name">
                            {hoveredNode.matchingOptions?.length || 0} elective option(s) — click to see all
                          </span>
                        </>
                      ) : (
                        <>
                          <strong className="roadmap-hover-code">{hoveredNode.code}</strong>
                          <span className="roadmap-hover-name">{hoveredNode.name}</span>
                          <span className="roadmap-hover-tags">
                            <span className="roadmap-hover-tag">{hoveredNode.hours} Credits</span>
                            <span className="roadmap-hover-tag">{TYPE_LABEL[hoveredNode.type] || hoveredNode.type}</span>
                            <span className={`roadmap-hover-tag status-${hoveredNode.status}`}>
                              {getStatusMeta(hoveredNode.status).icon} {getStatusMeta(hoveredNode.status).label}
                              {hoveredNode.grade ? ` (${hoveredNode.grade})` : ''}
                            </span>
                          </span>
                          <span className="roadmap-hover-line">
                            Prerequisites: {hoveredNode.prerequisites?.length ? hoveredNode.prerequisites.join(', ') : 'None'}
                          </span>
                          <span className="roadmap-hover-line">
                            Unlocks: {hoveredNode.directUnlocks?.length ? hoveredNode.directUnlocks.join(', ') : 'None'}
                          </span>
                          {hoveredNode.status === 'locked' && hoveredNode.missingPrereqs?.length > 0 && (
                            <span className="roadmap-hover-line is-blocked">
                              Complete {hoveredNode.missingPrereqs.join(', ')} first
                            </span>
                          )}
                        </>
                      )}
                    </div>
                  );
                })()}
              </div>
            </div>
          )}

          {selectedNode && (
            <div
              className="roadmap-drawer-backdrop"
              onClick={(e) => {
                if (e.target === e.currentTarget) setSelectedKey(null);
              }}
            >
              <aside className="roadmap-drawer" aria-label="Selected course details">
                {selectedNode.isGroupedElectiveSlot ? (
                  <>
                    <div className="roadmap-drawer-header">
                      <div>
                        <span className="roadmap-drawer-code">ELECTIVE POOL</span>
                        <h2 className="roadmap-drawer-title">Elective slot</h2>
                      </div>
                      <button type="button" className="btn-secondary" onClick={() => setSelectedKey(null)}>
                        Close
                      </button>
                    </div>
                    <span className={`roadmap-status-badge status-${selectedNode.status}`}>
                      {getStatusMeta(selectedNode.status).icon} {getStatusMeta(selectedNode.status).label}
                    </span>
                    <p className="hint" style={{ margin: 0 }}>
                      Available technical/major electives ({selectedNode.options?.length || 0}):
                    </p>
                    <div className="roadmap-elective-list">
                      {(selectedNode.options || []).map((opt) => (
                        <div key={opt.code} className="roadmap-elective-item">
                          <div>
                            <strong>{opt.code}</strong>
                            <div>{opt.name}</div>
                            <small>{opt.season} · {opt.hours} cr</small>
                          </div>
                          <span className={`roadmap-status-badge status-${opt.status}`}>
                            {getStatusMeta(opt.status).icon} {opt.grade || getStatusMeta(opt.status).label}
                          </span>
                        </div>
                      ))}
                    </div>
                  </>
                ) : (
                  <>
                    <div className="roadmap-drawer-header">
                      <div>
                        <span className="roadmap-drawer-code">
                          {selectedNode.code} · {selectedNode.semester ? `Semester ${selectedNode.semester}` : 'Elective'}
                        </span>
                        <h2 className="roadmap-drawer-title">{selectedNode.name}</h2>
                      </div>
                      <button type="button" className="btn-secondary" onClick={() => setSelectedKey(null)}>
                        Close
                      </button>
                    </div>

                    <span className={`roadmap-status-badge status-${selectedNode.status}`}>
                      {getStatusMeta(selectedNode.status).icon} {getStatusMeta(selectedNode.status).label}
                      {selectedNode.grade ? ` (${selectedNode.grade})` : ''}
                    </span>

                    <dl className="roadmap-meta-grid">
                      <div>
                        <dt>Credit hours</dt>
                        <dd>{selectedNode.hours} cr</dd>
                      </div>
                      <div>
                        <dt>Course type</dt>
                        <dd style={{ textTransform: 'capitalize' }}>{selectedNode.type}</dd>
                      </div>
                      <div style={{ gridColumn: '1 / -1' }}>
                        <dt>Offering season</dt>
                        <dd>{selectedNode.season}</dd>
                      </div>
                    </dl>

                    {selectedNode.status === 'locked' && selectedNode.missingPrereqs?.length > 0 && (
                      <div className="roadmap-blocker-box" role="status">
                        Locked — complete {selectedNode.missingPrereqs.join(', ')} first.
                      </div>
                    )}

                    {selectedNode.onCriticalPath && (
                      <div className="roadmap-critical-box">
                        ✦ <strong>On your critical path</strong>
                        {criticalTermByCode.get(selectedNode.code)
                          ? ` — earliest term: ${criticalTermByCode.get(selectedNode.code)}`
                          : ''}
                      </div>
                    )}

                    <div className="roadmap-drawer-section">
                      <h3>Prerequisites ({selectedNode.prerequisites?.length || 0})</h3>
                      {selectedNode.prerequisites?.length ? (
                        <div className="roadmap-chip-list">
                          {selectedNode.prerequisites.map((code) => {
                            const prereqNode = graphIndex.nodeByCode.get(code);
                            const meta = getStatusMeta(prereqNode?.status || 'locked');
                            return (
                              <button key={code} type="button" className="roadmap-course-chip" onClick={() => setSelectedKey(code)}>
                                <span aria-hidden="true" style={{ color: meta.stroke }}>{meta.icon}</span>
                                <span>{code}</span>
                                <small>({meta.label})</small>
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <p className="hint" style={{ margin: 0 }}>No prerequisites required.</p>
                      )}
                    </div>

                    <div className="roadmap-drawer-section">
                      <h3>Unlocks ({selectedNode.unlocks?.length || 0})</h3>
                      {selectedNode.unlocks?.length ? (
                        <div className="roadmap-chip-list">
                          {selectedNode.unlocks.map((code) => {
                            const isDirect = (selectedNode.directUnlocks || []).includes(code);
                            return (
                              <button key={code} type="button" className="roadmap-course-chip" onClick={() => setSelectedKey(code)}>
                                <span>{code}</span>
                                {isDirect && <small>(Direct)</small>}
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <p className="hint" style={{ margin: 0 }}>Does not unlock further courses.</p>
                      )}
                    </div>

                    {!isAdvisingStudent && studentSummary?.id && (
                      <div className="roadmap-drawer-section">
                        <h3>Advisor actions</h3>
                        <div className="roadmap-chip-list">
                          <Link to={`/draft-courses/${studentSummary.id}`} state={{ back: backHere }} className="btn-secondary">
                            Manage draft courses
                          </Link>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </aside>
            </div>
          )}
        </>
      )}
    </section>
  );
}
