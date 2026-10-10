import { useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_SLOT,
  listStudentSchedulingPreferences,
  submitStudentSchedulingPreferences,
} from '../services/studentSchedulingPreferenceService';

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const apiMessage = (error, fallback) => error.response?.data?.message || fallback;
const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const emptyDraft = () => ({
  preferredDays: [],
  startTime: DEFAULT_SLOT.startTime,
  endTime: DEFAULT_SLOT.endTime,
  daysOff: [],
  groups: '',
  notes: '',
});

const toPreferenceCards = (preference) => {
  const byPriority = new Map();
  const getCard = (priority) => {
    const rank = Number(priority) || 1;
    if (!byPriority.has(rank)) {
      byPriority.set(rank, {
        id: newId(),
        slots: [],
        groups: [],
        daysOff: [],
        notes: '',
      });
    }
    return byPriority.get(rank);
  };

  (preference.preferredSlots || []).forEach((slot, index) => {
    getCard(slot.priority || index + 1).slots.push({
      dayOfWeek: slot.dayOfWeek || WEEKDAYS[0],
      startTime: slot.startTime || DEFAULT_SLOT.startTime,
      endTime: slot.endTime || DEFAULT_SLOT.endTime,
    });
  });
  (preference.preferredGroups || []).forEach((group, index) => {
    getCard(group.priority || index + 1).groups.push(group.label || group.name || group);
  });
  (preference.desiredDaysOff || []).forEach((day, index) => {
    getCard(day.priority || index + 1).daysOff.push(day.label || day.dayOfWeek || day);
  });
  if (preference.notes) {
    getCard(preference.notesPriority || 1).notes = preference.notes;
  }

  return [...byPriority.entries()]
    .sort(([first], [second]) => first - second)
    .map(([, card]) => card);
};

const preferenceSummary = (card) => {
  const parts = [];
  if (card.slots.length) {
    parts.push(`Preferred times: ${card.slots.map((slot) => `${slot.dayOfWeek} ${slot.startTime}–${slot.endTime}`).join(', ')}`);
  }
  if (card.daysOff.length) parts.push(`Desired days off: ${card.daysOff.join(', ')}`);
  if (card.groups.length) parts.push(`Preferred groups: ${card.groups.join(', ')}`);
  if (card.notes) parts.push(`Notes: ${card.notes}`);
  return parts.join(' · ');
};

export default function StudentSchedulingPreferencesPage() {
  const [cards, setCards] = useState([]);
  const [draft, setDraft] = useState(emptyDraft);
  const [draggedIndex, setDraggedIndex] = useState(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const preferredDays = useMemo(
    () => new Set(cards.flatMap((card) => card.slots.map((slot) => slot.dayOfWeek))),
    [cards],
  );
  const desiredDaysOff = useMemo(
    () => new Set(cards.flatMap((card) => card.daysOff)),
    [cards],
  );
  const draftConflict = draft.preferredDays.find((day) => draft.daysOff.includes(day));

  useEffect(() => {
    let active = true;
    setLoading(true);
    listStudentSchedulingPreferences()
      .then((response) => {
        if (!active || !Array.isArray(response?.data)) return;
        if (response.data[0]) setCards(toPreferenceCards(response.data[0]));
      })
      .catch((loadError) => {
        if (active) setError(apiMessage(loadError, 'Could not load saved scheduling preferences.'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => { active = false; };
  }, []);

  const toggleDraftDay = (field, day) => {
    setDraft((current) => ({
      ...current,
      [field]: current[field].includes(day)
        ? current[field].filter((item) => item !== day)
        : [...current[field], day],
    }));
  };

  const addPreferenceCard = (event) => {
    event.preventDefault();
    setError('');
    setMessage('');

    if (draft.startTime >= draft.endTime && draft.preferredDays.length) {
      setError('Choose a time range where the end is after the start.');
      return;
    }
    if (draftConflict) {
      setError(`${draftConflict} cannot be both a preferred day and a desired day off.`);
      return;
    }
    const conflictingPreferredDay = draft.preferredDays.find((day) => desiredDaysOff.has(day));
    if (conflictingPreferredDay) {
      setError(`${conflictingPreferredDay} is already a desired day off in another preference.`);
      return;
    }
    const conflictingDayOff = draft.daysOff.find((day) => preferredDays.has(day));
    if (conflictingDayOff) {
      setError(`${conflictingDayOff} is already a preferred day in another preference.`);
      return;
    }

    const groups = draft.groups.split(',').map((group) => group.trim()).filter(Boolean);
    if (
      draft.preferredDays.length === 0
      && draft.daysOff.length === 0
      && groups.length === 0
      && !draft.notes.trim()
    ) {
      setError('Add at least one preference to the form before pressing Done.');
      return;
    }

    setCards((current) => [...current, {
      id: newId(),
      slots: draft.preferredDays.map((dayOfWeek) => ({
        dayOfWeek,
        startTime: draft.startTime,
        endTime: draft.endTime,
      })),
      daysOff: draft.daysOff,
      groups,
      notes: draft.notes.trim(),
    }]);
    setDraft(emptyDraft());
  };

  const moveCard = (fromIndex, toIndex) => {
    setCards((current) => {
      if (toIndex < 0 || toIndex >= current.length) return current;
      const reordered = [...current];
      const [moved] = reordered.splice(fromIndex, 1);
      reordered.splice(toIndex, 0, moved);
      return reordered;
    });
  };

  const savePreferences = async (event) => {
    event.preventDefault();
    setError('');
    setMessage('');
    if (cards.length === 0) {
      setError('Add at least one preference card before saving.');
      return;
    }

    setSaving(true);
    try {
      const response = await submitStudentSchedulingPreferences({
        preferredSlots: cards.flatMap((card, index) => card.slots.map((slot) => ({
          ...slot,
          isAvailable: true,
          priority: index + 1,
        }))),
        preferredGroups: cards.flatMap((card, index) => card.groups.map((label) => ({
          label,
          priority: index + 1,
        }))),
        desiredDaysOff: cards.flatMap((card, index) => card.daysOff.map((label) => ({
          label,
          priority: index + 1,
        }))),
        notes: cards.find((card) => card.notes)?.notes || '',
        notesPriority: (cards.findIndex((card) => card.notes) + 1) || 1,
      });
      setMessage(response.message || 'Scheduling preferences saved successfully.');
    } catch (saveError) {
      setError(apiMessage(saveError, 'Could not save the student scheduling preferences.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section style={{ maxWidth: 900, margin: '2rem auto', padding: '2rem', background: '#fff', borderRadius: 16, border: '1px solid #e2e8f0' }}>
      <header style={{ marginBottom: '1.5rem' }}>
        <h1 style={{ margin: 0, fontSize: '2rem' }}>Student scheduling preferences</h1>
        <p style={{ color: '#475569' }}>Fill in any preferences in the form. Each time you press Done, the completed box is added as one priority card.</p>
      </header>

      <form onSubmit={savePreferences} style={{ display: 'grid', gap: '1.2rem' }}>
        <section style={panelStyle}>
          <h2 style={sectionTitleStyle}>Add a preference box</h2>

          <fieldset style={fieldsetStyle}>
            <legend style={legendStyle}>Preferred days and time range</legend>
            <div style={checklistStyle}>
              {WEEKDAYS.map((day) => {
                const disabled = desiredDaysOff.has(day) && !draft.preferredDays.includes(day);
                return (
                  <label key={`preferred-${day}`} style={dayChoiceStyle}>
                    <input
                      type="checkbox"
                      checked={draft.preferredDays.includes(day)}
                      disabled={disabled}
                      onChange={() => toggleDraftDay('preferredDays', day)}
                    />
                    {day}
                  </label>
                );
              })}
            </div>
            <div style={fieldGridStyle}>
              <label style={labelStyle}>
                Start time
                <input type="time" value={draft.startTime} onChange={(event) => setDraft((current) => ({ ...current, startTime: event.target.value }))} style={inputStyle} />
              </label>
              <label style={labelStyle}>
                End time
                <input type="time" value={draft.endTime} onChange={(event) => setDraft((current) => ({ ...current, endTime: event.target.value }))} style={inputStyle} />
              </label>
            </div>
            <small style={hintStyle}>The selected time range applies to every preferred day checked above.</small>
          </fieldset>

          <fieldset style={fieldsetStyle}>
            <legend style={legendStyle}>Desired days off</legend>
            <div style={checklistStyle}>
              {WEEKDAYS.map((day) => {
                const disabled = preferredDays.has(day) && !draft.daysOff.includes(day);
                return (
                  <label key={`off-${day}`} style={dayChoiceStyle}>
                    <input
                      type="checkbox"
                      checked={draft.daysOff.includes(day)}
                      disabled={disabled}
                      onChange={() => toggleDraftDay('daysOff', day)}
                    />
                    {day}
                  </label>
                );
              })}
            </div>
          </fieldset>

          <label style={labelStyle}>
            Preferred groups
            <textarea
              value={draft.groups}
              onChange={(event) => setDraft((current) => ({ ...current, groups: event.target.value }))}
              rows={2}
              placeholder="Enter one or more groups, separated by commas"
              style={{ ...inputStyle, resize: 'vertical' }}
            />
          </label>

          <label style={labelStyle}>
            Notes
            <textarea
              value={draft.notes}
              onChange={(event) => setDraft((current) => ({ ...current, notes: event.target.value }))}
              rows={3}
              placeholder="Optional additional scheduling preference"
              style={{ ...inputStyle, resize: 'vertical' }}
            />
          </label>

          <button type="button" onClick={addPreferenceCard} style={primaryButtonStyle}>Done — add this preference box</button>
        </section>

        <section style={panelStyle}>
          <h2 style={sectionTitleStyle}>Preference priority</h2>
          <p style={{ marginTop: 0, color: '#475569' }}>The first box has the highest priority. Drag boxes to reorder them, or use the arrow buttons.</p>
          {cards.length === 0 && <p style={{ color: '#64748b' }}>Completed preference boxes will appear here.</p>}
          <ol style={{ display: 'grid', gap: '0.65rem', padding: 0, margin: 0, listStyle: 'none' }}>
            {cards.map((card, index) => (
              <li
                key={card.id}
                draggable
                onDragStart={() => setDraggedIndex(index)}
                onDragOver={(event) => event.preventDefault()}
                onDrop={() => {
                  if (draggedIndex !== null) moveCard(draggedIndex, index);
                  setDraggedIndex(null);
                }}
                onDragEnd={() => setDraggedIndex(null)}
                style={{ ...cardStyle, opacity: draggedIndex === index ? 0.5 : 1 }}
              >
                <span aria-hidden="true" style={dragHandleStyle}>⠿</span>
                <span style={rankStyle}>{index + 1}</span>
                <span style={{ flex: 1, overflowWrap: 'anywhere' }}>{preferenceSummary(card)}</span>
                <button type="button" aria-label={`Move preference ${index + 1} up`} disabled={index === 0} onClick={() => moveCard(index, index - 1)} style={smallButtonStyle}>↑</button>
                <button type="button" aria-label={`Move preference ${index + 1} down`} disabled={index === cards.length - 1} onClick={() => moveCard(index, index + 1)} style={smallButtonStyle}>↓</button>
                <button type="button" onClick={() => setCards((current) => current.filter((item) => item.id !== card.id))} style={removeButtonStyle}>Remove</button>
              </li>
            ))}
          </ol>
        </section>

        <div style={{ padding: '0.9rem 1rem', borderRadius: 10, background: '#f8fafc', border: '1px solid #e2e8f0' }}>
          <strong>Important rule:</strong> Preferences are not guaranteed and cannot override mandatory courses, prerequisites, published offerings, capacity, timetable-clash rules, credit-hour limits, or approved extra-hour rules.
        </div>

        {loading && <p style={{ margin: 0, color: '#475569' }}>Loading saved preferences…</p>}
        {error && <p role="alert" style={{ margin: 0, color: '#b91c1c', fontWeight: 600 }}>{error}</p>}
        {message && <p role="status" style={{ margin: 0, color: '#166534', fontWeight: 600 }}>{message}</p>}

        <button type="submit" disabled={saving || loading} style={primaryButtonStyle}>
          {saving ? 'Saving…' : 'Save preferences'}
        </button>
      </form>
    </section>
  );
}

const panelStyle = { display: 'grid', gap: '1rem', padding: '1rem', borderRadius: 12, border: '1px solid #e2e8f0', background: '#f8fafc' };
const sectionTitleStyle = { margin: 0, fontSize: '1.1rem' };
const fieldsetStyle = { display: 'grid', gap: '0.75rem', margin: 0, padding: '0.9rem', border: '1px solid #cbd5e1', borderRadius: 10 };
const legendStyle = { padding: '0 0.35rem', fontWeight: 700 };
const labelStyle = { display: 'grid', gap: '0.4rem', fontWeight: 600 };
const fieldGridStyle = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0.75rem' };
const checklistStyle = { display: 'flex', flexWrap: 'wrap', gap: '0.5rem' };
const dayChoiceStyle = { display: 'inline-flex', alignItems: 'center', gap: '0.4rem', padding: '0.35rem 0.65rem', border: '1px solid #cbd5e1', borderRadius: 999, background: '#fff' };
const hintStyle = { color: '#475569' };
const cardStyle = { display: 'flex', alignItems: 'center', gap: '0.65rem', padding: '0.8rem', border: '1px solid #cbd5e1', borderRadius: 10, background: '#fff', cursor: 'grab' };
const dragHandleStyle = { color: '#64748b', fontSize: '1.25rem', userSelect: 'none' };
const rankStyle = { display: 'grid', placeItems: 'center', width: 28, height: 28, flexShrink: 0, borderRadius: 999, background: '#dbeafe', color: '#1e3a8a', fontWeight: 700 };
const primaryButtonStyle = { justifySelf: 'start', padding: '0.75rem 1rem', border: 'none', borderRadius: 8, background: '#073b6b', color: '#fff', fontWeight: 700, cursor: 'pointer' };
const smallButtonStyle = { padding: '0.4rem 0.65rem', border: '1px solid #cbd5e1', borderRadius: 6, background: '#fff', cursor: 'pointer' };
const removeButtonStyle = { padding: '0.45rem 0.65rem', border: '1px solid #fca5a5', borderRadius: 6, background: '#fff1f2', color: '#991b1b', cursor: 'pointer' };
const inputStyle = { width: '100%', padding: '0.75rem 0.8rem', borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff', fontSize: '0.96rem', boxSizing: 'border-box' };
