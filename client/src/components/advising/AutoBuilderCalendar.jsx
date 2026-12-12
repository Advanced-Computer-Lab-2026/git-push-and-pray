import { useMemo, useRef, useState } from 'react';
import { buildTimetable, slotKey } from '../../constants/scheduleSlots';
import '../schedules/WeeklySchedule.css';

function toMinutes(time) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(time ?? '').trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : Number.NaN;
}

function overlaps(a, b) {
  if (a.day !== b.day) return false;
  return toMinutes(a.startTime) < toMinutes(b.endTime) && toMinutes(b.startTime) < toMinutes(a.endTime);
}

function computeCellTargets(dragInfo, availableOptions, allSessions) {
  if (!dragInfo) return new Map();
  const key = `${dragInfo.offeringId}:${dragInfo.type}`;
  const candidates = availableOptions[key] || [];
  const otherSessions = allSessions.filter(
    (s) => !(String(s.offeringId) === String(dragInfo.offeringId) && s.type === dragInfo.type),
  );

  const map = new Map();
  for (const candidate of candidates) {
    if (String(candidate.slotId) === String(dragInfo.slotId)) continue;
    const clash = otherSessions.find((other) => overlaps({ ...candidate }, other));
    const cellId = `${candidate.day}::${slotKey(candidate)}`;
    const existing = map.get(cellId) || { valid: [], clashes: [] };
    if (clash) existing.clashes.push({ candidate, clashWith: clash.courseCode });
    else existing.valid.push(candidate);
    map.set(cellId, existing);
  }
  return map;
}

function formatGroupSummary(validCandidates) {
  const labels = [...new Set(validCandidates.map((v) => v.groupNumber || 'Open'))];
  if (labels.length <= 2) return labels.join(' / ');
  return `${labels.slice(0, 2).join(', ')} +${labels.length - 2} more`;
}

export default function AutoBuilderCalendar({
  schedule,
  availableOptions = {},
  disabled = false,
  onMoveSlot,
}) {
  const [dragging, setDragging] = useState(null); // { offeringId, type, slotId, courseCode }
  const [nativeDragging, setNativeDragging] = useState(false);
  const dragRef = useRef(null);
  const { days, slots } = useMemo(() => buildTimetable(schedule?.week || []), [schedule]);

  // All placed sessions across the week so we can check clashes for target cells.
  const allSessions = useMemo(
    () => (schedule?.week || []).flatMap((d) => d.sessions.map((s) => ({ ...s, day: d.day }))),
    [schedule],
  );

  // When a session is being dragged (or picked with "Move"), inspect available options for that component.
  const cellTargets = useMemo(
    () => computeCellTargets(dragging, availableOptions, allSessions),
    [allSessions, availableOptions, dragging],
  );

  const daysWithAnyOption = useMemo(() => {
    const set = new Set();
    for (const day of days) {
      if (!day.dayOff) set.add(day.day);
    }
    for (const candidates of Object.values(availableOptions || {})) {
      for (const c of candidates || []) {
        if (c?.day) set.add(c.day);
      }
    }
    return set;
  }, [availableOptions, days]);

  const getValidForCell = (dayName, slotTimeKey) => {
    const fromState = cellTargets.get(`${dayName}::${slotTimeKey}`)?.valid;
    if (fromState?.length) return fromState;
    if (dragRef.current && (!dragging || String(dragRef.current.slotId) !== String(dragging.slotId))) {
      return computeCellTargets(dragRef.current, availableOptions, allSessions).get(`${dayName}::${slotTimeKey}`)?.valid || [];
    }
    return [];
  };

  const handleDropCell = (validCandidates, sourceDrag = dragging || dragRef.current) => {
    if (!sourceDrag || !validCandidates?.length || disabled) return;
    const chosen = validCandidates[0];
    const req = {
      offeringId: sourceDrag.offeringId,
      componentType: sourceDrag.type,
      targetSlotId: chosen.slotId,
    };
    dragRef.current = null;
    setNativeDragging(false);
    setDragging(null);
    onMoveSlot?.(req);
  };

  return (
    <div className={`weekly-schedule ab-calendar-wrap ${nativeDragging ? 'is-native-dragging' : ''}`}>
      <div className="weekly-toolbar">
        <div className="weekly-summary">
          {schedule.term && (
            <strong className="weekly-term">
              {[schedule.term.season, schedule.term.academicYear].filter(Boolean).join(' ')}
            </strong>
          )}
          <span className="weekly-chip status">{schedule.status}</span>
          {schedule.totalCreditHours != null && (
            <span className="weekly-chip credits">{schedule.totalCreditHours} credit hours</span>
          )}
          <span className="ab-drag-hint">
            {dragging
              ? `Moving ${dragging.courseCode} (${dragging.type}) — drop onto any highlighted slot or click Cancel move`
              : 'Tip: Drag any class (or click Move) to place it into another clash-free slot'}
          </span>
        </div>
        {dragging && (
          <button type="button" className="btn-secondary btn-sm" onClick={() => setDragging(null)}>
            Cancel move
          </button>
        )}
      </div>

      <div className="weekly-grid-scroll" role="region" aria-label="Interactive proposed weekly timetable" tabIndex={0}>
        <table className="weekly-grid" aria-label="Class times by day">
          <colgroup>
            <col className="weekly-day-column" />
            {slots.map((slot) => (
              <col key={slotKey(slot)} />
            ))}
          </colgroup>
          <thead>
            <tr>
              <th scope="col" className="weekly-day-label">Day</th>
              {slots.map((slot) => (
                <th scope="col" key={slotKey(slot)}>
                  <span>{slot.number ? `Slot ${slot.number}` : 'Custom slot'}</span>
                  <span className="weekly-time">
                    <time dateTime={slot.startTime}>{slot.startTime}</time> – <time dateTime={slot.endTime}>{slot.endTime}</time>
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {days.map((day, index) => {
              const showAsDayOff = day.dayOff && !daysWithAnyOption.has(day.day);
              return (
              <tr
                key={day.day}
                className={showAsDayOff ? 'weekly-day is-off' : 'weekly-day'}
                style={{ '--day-index': index }}
              >
                <th scope="row" className="weekly-day-label">
                  <span>{day.day}</span>
                </th>
                {showAsDayOff ? (
                  <td className="weekly-off-cell" colSpan={slots.length}>
                    <span className="hint">Day off</span>
                  </td>
                ) : (
                  slots.map((slot) => {
                    const key = slotKey(slot);
                    const sessions = day.sessionsBySlot.get(key) || [];
                    const cellTarget = cellTargets.get(`${day.day}::${key}`);
                    const hasValid = Boolean(cellTarget?.valid?.length);
                    const hasClash = !hasValid && Boolean(cellTarget?.clashes?.length);

                    const allowDrop = (e) => {
                      const validCandidates = getValidForCell(day.day, key);
                      if (validCandidates.length > 0) {
                        e.preventDefault();
                        if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
                      }
                    };

                    return (
                      <td
                        key={key}
                        className={[
                          'weekly-slot-cell',
                          hasValid ? 'ab-drop-valid' : '',
                          hasClash ? 'ab-drop-clash' : '',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                        onDragEnter={allowDrop}
                        onDragOver={allowDrop}
                        onDrop={(e) => {
                          const validCandidates = getValidForCell(day.day, key);
                          if (validCandidates.length > 0) {
                            e.preventDefault();
                            e.stopPropagation();
                            handleDropCell(validCandidates);
                          }
                        }}
                      >
                        {sessions.map((session, idx) => {
                          const isBeingMoved =
                            dragging &&
                            String(dragging.offeringId) === String(session.offeringId) &&
                            dragging.type === session.type;
                          const canMove = (availableOptions[`${session.offeringId}:${session.type}`] || []).length > 1;
                          return (
                            <article
                              key={`${session.courseCode}-${session.type}-${session.groupNumber}-${idx}`}
                              className={`weekly-session ${session.type} ${canMove ? 'ab-draggable-session' : ''} ${isBeingMoved ? 'is-moving' : ''}`}
                              draggable={canMove && !disabled}
                              onDragStart={(e) => {
                                e.stopPropagation();
                                const payload = {
                                  offeringId: session.offeringId,
                                  type: session.type,
                                  slotId: session.slotId,
                                  courseCode: session.courseCode,
                                };
                                dragRef.current = payload;
                                if (e.dataTransfer) {
                                  e.dataTransfer.effectAllowed = 'move';
                                  e.dataTransfer.setData('text/plain', `${session.offeringId}:${session.type}`);
                                }
                                // Defer state update past Chromium's dragstart snapshot so DOM reflow doesn't abort the drag.
                                window.requestAnimationFrame(() => {
                                  if (dragRef.current) {
                                    setNativeDragging(true);
                                    setDragging(dragRef.current);
                                  }
                                });
                              }}
                              onDragEnd={() => {
                                dragRef.current = null;
                                setNativeDragging(false);
                                setDragging(null);
                              }}
                            >
                              <header className="ab-session-head">
                                <span className="weekly-code">{session.courseCode}</span>
                                {canMove && !disabled && (
                                  <button
                                    type="button"
                                    className="ab-move-btn"
                                    title="Drag to move or click to pick an available slot"
                                    onClick={() =>
                                      setDragging(
                                        isBeingMoved
                                          ? null
                                          : {
                                              offeringId: session.offeringId,
                                              type: session.type,
                                              slotId: session.slotId,
                                              courseCode: session.courseCode,
                                            },
                                      )
                                    }
                                  >
                                    {isBeingMoved ? 'Cancel' : 'Move'}
                                  </button>
                                )}
                              </header>
                              <h3 className="weekly-name">{session.courseName || session.courseCode}</h3>
                              <div className="ab-session-meta">
                                <span className="weekly-type">
                                  {session.type}
                                  {session.groupNumber && ` · ${session.groupNumber}`}
                                </span>
                                {session.room && (
                                  <span className="weekly-room ab-room-pill" title={session.room}>
                                    {session.room}
                                  </span>
                                )}
                              </div>
                            </article>
                          );
                        })}

                        {hasValid && (
                          <button
                            type="button"
                            className="ab-drop-target-btn"
                            onClick={() => handleDropCell(cellTarget.valid)}
                          >
                            Drop here → {formatGroupSummary(cellTarget.valid)}
                            <small>{cellTarget.valid[0].remaining} seats</small>
                          </button>
                        )}

                        {hasClash && sessions.length === 0 && (
                          <span className="ab-clash-label">
                            Clash ({cellTarget.clashes[0].clashWith})
                          </span>
                        )}
                      </td>
                    );
                  })
                )}
              </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
