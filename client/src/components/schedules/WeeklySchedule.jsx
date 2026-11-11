import { useEffect, useMemo, useState } from 'react';
import SidePanel from '../common/SidePanel';
import Icon from '../common/Icon';
import StatusChip from '../common/StatusChip';
import Button from '../common/Button';
import { EmptyState } from '../common/States';
import ScheduleGrid from './ScheduleGrid';
import { buildWeek, sessionType, todayName } from './gridLayout';
import './WeeklySchedule.css';

const termLabel = (term) => [term?.season, term?.academicYear].filter(Boolean).join(' ');
const isPhone = () => typeof window !== 'undefined' && Boolean(window.matchMedia?.('(max-width: 700px)').matches);
const statusText = (status) => String(status ?? '').replace(/_/g, ' ').replace(/^./, (char) => char.toUpperCase());
const typeName = (session) => sessionType(session).replace(/^./, (char) => char.toUpperCase()) || 'Session';

function Legend() {
  return (
    <ul className="ws-legend">
      <li><span className="ws-swatch type-lecture" aria-hidden="true" /> Lecture</li>
      <li><span className="ws-swatch type-tutorial" aria-hidden="true" /> Tutorial</li>
      <li><span className="ws-swatch type-lab" aria-hidden="true" /> Lab</li>
      <li><span className="ws-swatch is-clash" aria-hidden="true" /> Clash (overlapping sessions)</li>
      <li><span className="ws-swatch is-now" aria-hidden="true" /> Current time</li>
    </ul>
  );
}

export default function WeeklySchedule({ schedule }) {
  const week = useMemo(() => buildWeek(schedule.week), [schedule.week]);
  const dayNames = week.days.map((day) => day.day);
  const today = todayName();

  const [view, setView] = useState(() => (isPhone() ? 'day' : 'week'));
  const [legendOpen, setLegendOpen] = useState(false);
  const [selected, setSelected] = useState(null);
  const [dayName, setDayName] = useState(() => {
    if (dayNames.includes(today)) return today;
    return week.days.find((day) => day.items.length > 0)?.day || dayNames[0];
  });
  const [now, setNow] = useState(() => new Date());

  // The "now" line moves once a minute.
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);

  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const dayIndex = Math.max(dayNames.indexOf(dayName), 0);
  const shownDays = view === 'day' ? [week.days[dayIndex]] : week.days;
  const stepDay = (delta) => setDayName(dayNames[(dayIndex + delta + dayNames.length) % dayNames.length]);
  const totalSessions = week.days.reduce((sum, day) => sum + day.items.length, 0);
  const selectedItem = selected && week.days.flatMap((day) => day.items).find((item) => item.id === selected);
  const clashItems = selectedItem
    ? week.days.flatMap((day) => day.items).filter((item) => selectedItem.clashWith.includes(item.id))
    : [];

  return (
    <div className="weekly-schedule">
      <div className="weekly-summary">
        <span className="weekly-chip">{termLabel(schedule.term) || 'Term'}</span>
        {schedule.groupNumber && <span className="weekly-chip">Group {schedule.groupNumber}</span>}
        <StatusChip status={schedule.status}>{statusText(schedule.status)}</StatusChip>
        <span className="weekly-chip">{schedule.totalCreditHours} credit hours</span>
        <span className="weekly-chip days-off">{`Days off: ${schedule.daysOff.join(', ') || 'none'}`}</span>
      </div>

      <div className="ws-toolbar">
        <div className="ws-segment" role="group" aria-label="Calendar view">
          {['week', 'day'].map((mode) => (
            <button
              key={mode}
              type="button"
              className={view === mode ? 'is-active' : ''}
              aria-pressed={view === mode}
              onClick={() => setView(mode)}
            >
              {mode === 'week' ? 'Week' : 'Day'}
            </button>
          ))}
        </div>

        {view === 'day' && (
          <div className="ws-nav" role="group" aria-label="Choose day">
            <button type="button" className="ws-icon-btn" onClick={() => stepDay(-1)} aria-label="Previous day">
              <Icon name="chevronLeft" size={18} />
            </button>
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={() => dayNames.includes(today) && setDayName(today)}
              disabled={!dayNames.includes(today)}
            >
              Today
            </button>
            <button type="button" className="ws-icon-btn" onClick={() => stepDay(1)} aria-label="Next day">
              <Icon name="chevronRight" size={18} />
            </button>
          </div>
        )}

        <button
          type="button"
          className="btn-ghost btn-sm ws-legend-toggle"
          aria-expanded={legendOpen}
          aria-controls="ws-aside"
          onClick={() => setLegendOpen((open) => !open)}
        >
          {legendOpen ? 'Hide legend & courses' : 'Legend & courses'}
        </button>
      </div>

      {view === 'day' && (
        <div className="ws-daytabs" role="group" aria-label="Day of the week">
          {dayNames.map((name) => {
            const count = week.days.find((day) => day.day === name)?.items.length || 0;
            return (
              <button
                key={name}
                type="button"
                className={`${name === dayName ? 'is-active' : ''}${name === today ? ' is-today' : ''}`}
                aria-pressed={name === dayName}
                aria-label={`${name}, ${count} session${count === 1 ? '' : 's'}`}
                onClick={() => setDayName(name)}
              >
                <span>{name.slice(0, 3)}</span>
                <small aria-hidden="true">{count || ''}</small>
              </button>
            );
          })}
        </div>
      )}

      <div className={`ws-layout${legendOpen ? ' has-aside' : ''}`}>
        <div className="ws-grid-wrap">
          {totalSessions === 0 && (
            <EmptyState title="No sessions scheduled" description="This schedule has no lecture, tutorial or lab sessions yet." />
          )}
          {totalSessions > 0 && (
            <ScheduleGrid
              week={week}
              days={shownDays}
              today={today}
              nowMinutes={nowMinutes}
              selectedId={selected}
              onSelect={(item) => setSelected(item.id)}
              label={`Weekly schedule, ${view} view`}
            />
          )}
          {week.days.some((day) => day.unplaced.length > 0) && (
            <div className="ws-note">
              <strong>No set time yet</strong>
              <ul>
                {week.days.flatMap((day) =>
                  day.unplaced.map((session, index) => (
                    <li key={`${day.day}-${index}`}>{session.courseCode} {sessionType(session)} · {day.day}</li>
                  )),
                )}
              </ul>
            </div>
          )}
        </div>

        {legendOpen && (
          <aside id="ws-aside" className="ws-aside" aria-label="Legend and courses">
            <h3>Legend</h3>
            <Legend />
            <h3>Courses</h3>
            <table className="weekly-courses">
              <thead>
                <tr><th scope="col">Code</th><th scope="col">Course</th><th scope="col">Cr.</th></tr>
              </thead>
              <tbody>
                {schedule.courses.map((course) => (
                  <tr key={course.courseCode}>
                    <td>{course.courseCode}</td>
                    <td>{course.courseName}</td>
                    <td>{course.creditHours}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </aside>
        )}
      </div>

      <SidePanel isOpen={Boolean(selectedItem)} onClose={() => setSelected(null)} title={selectedItem?.courseCode || 'Session'} sheetOnMobile>
        {selectedItem && (
          <div className="ws-detail">
            <p className="ws-detail-name">{selectedItem.courseName}</p>
            <dl>
              <div><dt>Type</dt><dd>{typeName(selectedItem)}{selectedItem.groupNumber ? ` · group ${selectedItem.groupNumber}` : ''}</dd></div>
              <div><dt>When</dt><dd>{selectedItem.day}, {selectedItem.startTime}-{selectedItem.endTime}</dd></div>
              {selectedItem.room && <div><dt>Room</dt><dd>{selectedItem.room}</dd></div>}
              {selectedItem.instructor && <div><dt>Instructor</dt><dd>{selectedItem.instructor}</dd></div>}
            </dl>
            {clashItems.length > 0 && (
              <div className="ws-detail-clash" role="note">
                <strong>Clash</strong>
                <p>Overlaps with {clashItems.map((item) => `${item.courseCode} ${sessionType(item)} (${item.startTime}-${item.endTime})`).join(', ')}.</p>
              </div>
            )}
            <Button variant="secondary" onClick={() => setSelected(null)}>Close</Button>
          </div>
        )}
      </SidePanel>
    </div>
  );
}
