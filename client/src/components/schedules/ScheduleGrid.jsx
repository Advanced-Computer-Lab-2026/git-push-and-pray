import { formatHour, sessionType } from './gridLayout';

const HOUR_PX = { normal: 52, compact: 30 };
const TYPE_CLASS = { lecture: 'type-lecture', tutorial: 'type-tutorial', lab: 'type-lab' };

const minutesLabel = (minutes) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

export const blockLabel = (item, clashNames = []) =>
  [
    `${item.courseCode || 'Course'} ${sessionType(item) || 'session'}`,
    `${item.day} ${item.startTime}–${item.endTime}`,
    item.room ? `room ${item.room}` : '',
    clashNames.length ? `clashes with ${clashNames.join(', ')}` : '',
  ]
    .filter(Boolean)
    .join(', ');

/**
 * Time grid: hour gutter + day columns, soft colour-coded blocks, side-by-side clashes, "now" line.
 * `week` comes from buildWeek(). Blocks are buttons (keyboard + touch); `compact` renders a read-only preview.
 */
export default function ScheduleGrid({ week, days, today, nowMinutes, selectedId, onSelect, compact = false, label }) {
  const hourPx = compact ? HOUR_PX.compact : HOUR_PX.normal;
  const hours = Array.from({ length: week.endHour - week.startHour }, (_, index) => week.startHour + index);
  const height = hours.length * hourPx;
  const byId = new Map(week.days.flatMap((day) => day.items).map((item) => [item.id, item]));
  const showNow = nowMinutes != null && nowMinutes >= week.startHour * 60 && nowMinutes <= week.endHour * 60;

  return (
    <div
      className={`sg${compact ? ' is-compact' : ''}`}
      style={{ '--sg-cols': days.length }}
      role={compact ? 'img' : 'group'}
      aria-label={label}
    >
      <div className="sg-head">
        <div className="sg-corner" />
        {days.map((day) => (
          <div key={day.day} className={`sg-day-head${day.day === today ? ' is-today' : ''}${day.dayOff ? ' is-off' : ''}`}>
            <span className="sg-day-name">{compact ? day.day.slice(0, 3) : day.day}</span>
          </div>
        ))}
      </div>

      <div className="sg-body" style={{ height }}>
        <div className="sg-gutter" aria-hidden="true">
          {hours.map((hour) => (
            <span key={hour} className="sg-hour" style={{ top: (hour - week.startHour) * hourPx }}>
              {formatHour(hour)}
            </span>
          ))}
        </div>

        {days.map((day) => (
          <div
            key={day.day}
            className={`sg-col${day.day === today ? ' is-today' : ''}${day.dayOff ? ' is-off' : ''}`}
            style={{ backgroundSize: `100% ${hourPx}px` }}
          >
            {day.dayOff && day.items.length === 0 && !compact && <span className="sg-off">Day off</span>}

            {day.items.map((item) => {
              const top = ((item.startMin - week.startHour * 60) / 60) * hourPx;
              const blockHeight = Math.max(((item.endMin - item.startMin) / 60) * hourPx, compact ? 12 : 26);
              const clashNames = item.clashWith.map((id) => byId.get(id)?.courseCode).filter(Boolean);
              const clash = item.clashWith.length > 0;
              const classes = [
                'sg-block',
                TYPE_CLASS[sessionType(item)] || 'type-other',
                clash ? 'is-clash' : '',
                selectedId === item.id ? 'is-selected' : '',
                blockHeight >= 44 ? 'is-tall' : '',
              ]
                .filter(Boolean)
                .join(' ');
              const style = {
                top,
                height: blockHeight,
                left: `calc(${(item.col / item.cols) * 100}% + 2px)`,
                width: `calc(${100 / item.cols}% - 4px)`,
              };
              const content = (
                <>
                  <span className="sg-block-code">
                    {clash && <span className="sg-clash-mark" aria-hidden="true">!</span>}
                    {item.courseCode}
                  </span>
                  {!compact && item.room && <span className="sg-block-room">{item.room}</span>}
                  {!compact && <span className="sg-block-time">{minutesLabel(item.startMin)}–{minutesLabel(item.endMin)}</span>}
                </>
              );
              return compact ? (
                <div key={item.id} className={classes} style={style}>{content}</div>
              ) : (
                <button
                  key={item.id}
                  type="button"
                  className={classes}
                  style={style}
                  aria-label={blockLabel(item, clashNames)}
                  aria-pressed={selectedId === item.id}
                  onClick={() => onSelect?.(item)}
                >
                  {content}
                </button>
              );
            })}

            {showNow && day.day === today && (
              <div className="sg-now" style={{ top: ((nowMinutes - week.startHour * 60) / 60) * hourPx }} aria-hidden="true" />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
