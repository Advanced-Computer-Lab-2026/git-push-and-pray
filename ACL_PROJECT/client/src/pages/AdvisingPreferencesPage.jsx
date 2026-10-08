import { useState } from 'react';
import { saveSchedulingPreferences } from '../services/advisingPreferences';
import './AdvisingPreferencesPage.css';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const PRIORITIES = [
  ['preferredDays', 'Preferred days'],
  ['avoidedDays', 'Avoided days'],
  ['preferredTimeRanges', 'Preferred time ranges'],
  ['avoidedTimeRanges', 'Avoided time ranges'],
  ['preferredGroups', 'Preferred groups'],
  ['desiredDaysOff', 'Desired days off'],
];
const INITIAL_PREFERENCES = {
  preferredDays: [],
  avoidedDays: [],
  preferredTimeRanges: [],
  avoidedTimeRanges: [],
  preferredGroups: [],
  desiredDaysOff: [],
  priorityOrder: PRIORITIES.map(([key]) => key),
  note: '',
};
function DayChoices({ label, name, selected, onChange }) {
  return (
    <fieldset className="preference-card">
      <legend>{label}</legend>
      <div className="day-options">
        {DAYS.map((day) => (
          <label className="choice" key={day}>
            <input
              type="checkbox"
              checked={selected.includes(day)}
              onChange={() => onChange(name, day)}
            />
            {day}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function TimeRanges({ label, ranges, onChange, onAdd, onRemove }) {
  return (
    <fieldset className="preference-card">
      <legend>{label}</legend>
      {ranges.map((range, index) => (
        <div className="time-range" key={`${label}-${index}`}>
          <label>
            <span>From</span>
            <input
              type="time"
              value={range.startTime}
              onChange={(event) => onChange(index, 'startTime', event.target.value)}
              required
            />
          </label>
          <label>
            <span>To</span>
            <input
              type="time"
              value={range.endTime}
              onChange={(event) => onChange(index, 'endTime', event.target.value)}
              required
            />
          </label>
          <button className="text-button" type="button" onClick={() => onRemove(index)}>
            Remove
          </button>
        </div>
      ))}
      <button className="secondary-button" type="button" onClick={onAdd}>
        Add time range
      </button>
    </fieldset>
  );
}

export default function AdvisingPreferencesPage() {
  const [termId, setTermId] = useState('');
  const [preferences, setPreferences] = useState(INITIAL_PREFERENCES);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);

  function toggleDay(field, day) {
    setPreferences((current) => ({
      ...current,
      [field]: current[field].includes(day)
        ? current[field].filter((value) => value !== day)
        : [...current[field], day],
    }));
  }

  function updateRange(field, index, key, value) {
    setPreferences((current) => ({
      ...current,
      [field]: current[field].map((range, rangeIndex) =>
        rangeIndex === index ? { ...range, [key]: value } : range,
      ),
    }));
  }

  function movePriority(index, direction) {
    setPreferences((current) => {
      const nextIndex = index + direction;
      if (nextIndex < 0 || nextIndex >= current.priorityOrder.length) return current;
      const priorityOrder = [...current.priorityOrder];
      [priorityOrder[index], priorityOrder[nextIndex]] = [priorityOrder[nextIndex], priorityOrder[index]];
      return { ...current, priorityOrder };
    });
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setMessage(null);

    const trimmedTermId = termId.trim();
    if (!/^[\da-f]{24}$/i.test(trimmedTermId)) {
      setMessage({ type: 'error', text: 'Enter a valid academic term ID.' });
      return;
    }

    setSaving(true);
    try {
      await saveSchedulingPreferences(trimmedTermId, preferences);
      setMessage({ type: 'success', text: 'Your scheduling preferences were saved.' });
    } catch (error) {
      setMessage({
        type: 'error',
        text: error.response?.data?.message || 'Could not save preferences. Please try again.',
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="page preferences-page">
      <p className="eyebrow">Requirement 57</p>
      <h1>Scheduling preferences</h1>
      <p className="preferences-intro">
        Tell your advisor what days and times work best for you. Preferences are not guaranteed
        and cannot override course requirements, timetable clashes, capacity, or credit-hour rules.
      </p>
      <form onSubmit={handleSubmit}>
        <label className="field-label term-field">
          Academic term ID
          <input
            type="text"
            value={termId}
            onChange={(event) => setTermId(event.target.value)}
            placeholder="Enter the term ID"
            autoComplete="off"
            required
          />
          <small>Temporary input until the active-term selector is available.</small>
        </label>

        <div className="preference-grid">
          <DayChoices
            label="Preferred days"
            name="preferredDays"
            selected={preferences.preferredDays}
            onChange={toggleDay}
          />
          <DayChoices
            label="Days to avoid"
            name="avoidedDays"
            selected={preferences.avoidedDays}
            onChange={toggleDay}
          />
          <DayChoices
            label="Desired days off"
            name="desiredDaysOff"
            selected={preferences.desiredDaysOff}
            onChange={toggleDay}
          />
          <TimeRanges
            label="Preferred time ranges"
            ranges={preferences.preferredTimeRanges}
            onChange={(index, key, value) =>
              updateRange('preferredTimeRanges', index, key, value)
            }
            onAdd={() =>
              setPreferences((current) => ({
                ...current,
                preferredTimeRanges: [
                  ...current.preferredTimeRanges,
                  { startTime: '', endTime: '' },
                ],
              }))
            }
            onRemove={(index) =>
              setPreferences((current) => ({
                ...current,
                preferredTimeRanges: current.preferredTimeRanges.filter(
                  (_, rangeIndex) => rangeIndex !== index,
                ),
              }))
            }
          />
          <TimeRanges
            label="Time ranges to avoid"
            ranges={preferences.avoidedTimeRanges}
            onChange={(index, key, value) => updateRange('avoidedTimeRanges', index, key, value)}
            onAdd={() =>
              setPreferences((current) => ({
                ...current,
                avoidedTimeRanges: [
                  ...current.avoidedTimeRanges,
                  { startTime: '', endTime: '' },
                ],
              }))
            }
            onRemove={(index) =>
              setPreferences((current) => ({
                ...current,
                avoidedTimeRanges: current.avoidedTimeRanges.filter(
                  (_, rangeIndex) => rangeIndex !== index,
                ),
              }))
            }
          />
          <label className="preference-card field-label">
            Preferred groups
            <input
              type="text"
              value={preferences.preferredGroups.join(', ')}
              onChange={(event) =>
                setPreferences((current) => ({
                  ...current,
                  preferredGroups: event.target.value
                    .split(',')
                    .map((group) => group.trim())
                    .filter(Boolean),
                }))
              }
              placeholder="For example: A, B"
            />
            <small>Separate group names with commas.</small>
          </label>
        </div>

        <fieldset className="preference-card priority-card">
          <legend>Rank your preferences</legend>
          <p className="muted-copy">Use the arrows to put the most important preference first.</p>
          <ol className="priority-list">
            {preferences.priorityOrder.map((key, index) => (
              <li key={key}>
                <span>{PRIORITIES.find(([priorityKey]) => priorityKey === key)?.[1]}</span>
                <div>
                  <button
                    aria-label={`Move ${key} up`}
                    className="text-button"
                    disabled={index === 0}
                    onClick={() => movePriority(index, -1)}
                    type="button"
                  >
                    Move up
                  </button>
                  <button
                    aria-label={`Move ${key} down`}
                    className="text-button"
                    disabled={index === preferences.priorityOrder.length - 1}
                    onClick={() => movePriority(index, 1)}
                    type="button"
                  >
                    Move down
                  </button>
                </div>
              </li>
            ))}
          </ol>
        </fieldset>

        <label className="field-label note-field">
          Optional note
          <textarea
            maxLength={1000}
            rows={4}
            value={preferences.note}
            onChange={(event) =>
              setPreferences((current) => ({ ...current, note: event.target.value }))
            }
            placeholder="Anything else your advisor should know?"
          />
        </label>

        {message && (
          <p className={`form-message ${message.type}`} role="status">
            {message.text}
          </p>
        )}

        <button className="primary-button" type="submit" disabled={saving}>
          {saving ? 'Saving…' : 'Save preferences'}
        </button>
      </form>
    </section>
  );
}
