import { useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_TIME_RANGE,
  getMySchedulingPreferences,
  listPreferenceTerms,
  saveMySchedulingPreferences,
} from '../services/studentSchedulingPreferenceService';

const WEEKDAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const apiMessage = (error, fallback) => error.response?.data?.message || fallback;
const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const termLabel = (term) => [term?.season, term?.academicYear].filter(Boolean).join(' ');
const emptyDraft = () => ({
  preferredDays: [],
  preferredStart: DEFAULT_TIME_RANGE.start,
  preferredEnd: DEFAULT_TIME_RANGE.end,
  useAvoidedTime: false,
  avoidedDays: [],
  avoidedStart: '16:00',
  avoidedEnd: '18:00',
  daysOff: [],
  groups: '',
  note: '',
});

// One card = one priority. Cards are saved in their displayed order (first = priority 1).
const toCard = (preference) => ({
  id: newId(),
  preferredDays: preference.preferredDays || [],
  avoidedDays: preference.avoidedDays || [],
  preferredTimeRanges: preference.preferredTimeRanges || [],
  avoidedTimeRanges: preference.avoidedTimeRanges || [],
  preferredGroups: preference.preferredGroups || [],
  desiredDaysOff: preference.desiredDaysOff || [],
  note: preference.note || '',
});

const ranges = (list) => list.map(({ start, end }) => `${start}–${end}`).join(', ');

const preferenceSummary = (card) => {
  const parts = [];
  if (card.preferredDays.length) parts.push(`Preferred days: ${card.preferredDays.join(', ')}`);
  if (card.preferredTimeRanges.length) parts.push(`Preferred times: ${ranges(card.preferredTimeRanges)}`);
  if (card.avoidedDays.length) parts.push(`Avoided days: ${card.avoidedDays.join(', ')}`);
  if (card.avoidedTimeRanges.length) parts.push(`Avoided times: ${ranges(card.avoidedTimeRanges)}`);
  if (card.desiredDaysOff.length) parts.push(`Desired days off: ${card.desiredDaysOff.join(', ')}`);
  if (card.preferredGroups.length) parts.push(`Preferred groups: ${card.preferredGroups.join(', ')}`);
  if (card.note) parts.push(`Note: ${card.note}`);
  return parts.join(' · ');
};

export default function StudentSchedulingPreferencesPage() {
  const [terms, setTerms] = useState([]);
  const [termId, setTermId] = useState('');
  const [cards, setCards] = useState([]);
  const [lastUpdatedAt, setLastUpdatedAt] = useState(null);
  const [draft, setDraft] = useState(emptyDraft);
  const [draggedIndex, setDraggedIndex] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const term = terms.find((item) => item._id === termId) || null;
  const isOpen = Boolean(term?.isOpen);

  const preferredDays = useMemo(() => new Set(cards.flatMap((card) => card.preferredDays)), [cards]);
  const desiredDaysOff = useMemo(() => new Set(cards.flatMap((card) => card.desiredDaysOff)), [cards]);

  // Load the plannable terms; default to the first one whose advising season is still open.
  useEffect(() => {
    let active = true;
    listPreferenceTerms()
      .then((response) => {
        if (!active) return;
        const list = response?.data || [];
        setTerms(list);
        setTermId((list.find((item) => item.isOpen) || list[0])?._id || '');
        if (list.length === 0) setLoading(false);
      })
      .catch((loadError) => {
        if (!active) return;
        setError(apiMessage(loadError, 'Could not load academic terms.'));
        setLoading(false);
      });
    return () => { active = false; };
  }, []);

  // Load the saved preferences of the selected term.
  useEffect(() => {
    if (!termId) return undefined;
    let active = true;
    setLoading(true);
    setMessage('');
    setError('');
    getMySchedulingPreferences(termId)
      .then((response) => {
        if (!active) return;
        setCards((response?.data?.preferences || []).map(toCard));
        setLastUpdatedAt(response?.data?.lastUpdatedAt || null);
      })
      .catch((loadError) => {
        if (active) setError(apiMessage(loadError, 'Could not load saved scheduling preferences.'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [termId]);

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

    if (draft.preferredDays.length && draft.preferredStart >= draft.preferredEnd) {
      setError('Choose a preferred time range where the end is after the start.');
      return;
    }
    if (draft.useAvoidedTime && draft.avoidedStart >= draft.avoidedEnd) {
      setError('Choose an avoided time range where the end is after the start.');
      return;
    }
    const bothWays = draft.preferredDays.find((day) => draft.avoidedDays.includes(day));
    if (bothWays) {
      setError(`${bothWays} cannot be both preferred and avoided.`);
      return;
    }
    const dayOffClash = draft.preferredDays.find((day) => draft.daysOff.includes(day) || desiredDaysOff.has(day))
      || draft.daysOff.find((day) => preferredDays.has(day));
    if (dayOffClash) {
      setError(`${dayOffClash} cannot be both a preferred day and a desired day off.`);
      return;
    }

    const card = {
      id: newId(),
      preferredDays: draft.preferredDays,
      preferredTimeRanges: draft.preferredDays.length ? [{ start: draft.preferredStart, end: draft.preferredEnd }] : [],
      avoidedDays: draft.avoidedDays,
      avoidedTimeRanges: draft.useAvoidedTime ? [{ start: draft.avoidedStart, end: draft.avoidedEnd }] : [],
      desiredDaysOff: draft.daysOff,
      preferredGroups: draft.groups.split(',').map((group) => group.trim()).filter(Boolean),
      note: draft.note.trim(),
    };
    if (!preferenceSummary(card)) {
      setError('Add at least one preference to the form before pressing Done.');
      return;
    }

    setCards((current) => [...current, card]);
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
      const response = await saveMySchedulingPreferences(
        termId,
        cards.map((card, index) => ({
          priority: index + 1,
          preferredDays: card.preferredDays,
          avoidedDays: card.avoidedDays,
          preferredTimeRanges: card.preferredTimeRanges,
          avoidedTimeRanges: card.avoidedTimeRanges,
          preferredGroups: card.preferredGroups,
          desiredDaysOff: card.desiredDaysOff,
          note: card.note,
        })),
      );
      setLastUpdatedAt(response?.data?.lastUpdatedAt || null);
      setMessage(response.message || 'Scheduling preferences saved successfully.');
    } catch (saveError) {
      setError(apiMessage(saveError, 'Could not save the scheduling preferences.'));
    } finally {
      setSaving(false);
    }
  };

  const dayPicker = (field, blocked) => (
    <div style={checklistStyle}>
      {WEEKDAYS.map((day) => (
        <label key={`${field}-${day}`} style={dayChoiceStyle}>
          <input
            type="checkbox"
            checked={draft[field].includes(day)}
            disabled={!isOpen || (blocked?.has(day) && !draft[field].includes(day))}
            onChange={() => toggleDraftDay(field, day)}
          />
          {day}
        </label>
      ))}
    </div>
  );

  return (
    <section style={{ maxWidth: 900, margin: '2rem auto', padding: '2rem', background: '#fff', borderRadius: 16, border: '1px solid #e2e8f0' }}>
      <header style={{ marginBottom: '1.5rem' }}>
        <h1 style={{ margin: 0, fontSize: '2rem' }}>Student scheduling preferences</h1>
        <p style={{ color: '#475569' }}>Fill in any preferences in the form. Each time you press Done, the completed box is added as one priority card.</p>
      </header>

      <div style={{ ...panelStyle, marginBottom: '1.2rem' }}>
        <label style={labelStyle}>
          Academic term
          <select value={termId} onChange={(event) => setTermId(event.target.value)} style={inputStyle} disabled={terms.length === 0}>
            {terms.length === 0 && <option value="">No upcoming academic terms</option>}
            {terms.map((item) => (
              <option key={item._id} value={item._id}>
                {termLabel(item)}{item.isOpen ? '' : ' (advising closed)'}
              </option>
            ))}
          </select>
        </label>
        {term && (
          <p style={{ margin: 0, color: isOpen ? '#166534' : '#b91c1c', fontWeight: 600 }}>
            {term.advisingDeadline
              ? `${isOpen ? 'Open until' : 'Advising deadline passed on'} ${new Date(term.advisingDeadline).toLocaleString()}`
              : 'No advising deadline has been set for this term.'}
          </p>
        )}
        {lastUpdatedAt && <small style={hintStyle}>Last saved {new Date(lastUpdatedAt).toLocaleString()}</small>}
      </div>

      <form onSubmit={savePreferences} style={{ display: 'grid', gap: '1.2rem' }}>
        {isOpen && (
          <section style={panelStyle}>
            <h2 style={sectionTitleStyle}>Add a preference box</h2>

            <fieldset style={fieldsetStyle}>
              <legend style={legendStyle}>Preferred days and time range</legend>
              {dayPicker('preferredDays', new Set([...desiredDaysOff, ...draft.avoidedDays, ...draft.daysOff]))}
              <div style={fieldGridStyle}>
                <label style={labelStyle}>
                  Start time
                  <input type="time" value={draft.preferredStart} onChange={(event) => setDraft((current) => ({ ...current, preferredStart: event.target.value }))} style={inputStyle} />
                </label>
                <label style={labelStyle}>
                  End time
                  <input type="time" value={draft.preferredEnd} onChange={(event) => setDraft((current) => ({ ...current, preferredEnd: event.target.value }))} style={inputStyle} />
                </label>
              </div>
              <small style={hintStyle}>The selected time range applies to every preferred day checked above.</small>
            </fieldset>

            <fieldset style={fieldsetStyle}>
              <legend style={legendStyle}>Avoided days and time range</legend>
              {dayPicker('avoidedDays', new Set(draft.preferredDays))}
              <label style={{ ...dayChoiceStyle, justifySelf: 'start' }}>
                <input
                  type="checkbox"
                  checked={draft.useAvoidedTime}
                  onChange={(event) => setDraft((current) => ({ ...current, useAvoidedTime: event.target.checked }))}
                />
                Avoid a time range
              </label>
              {draft.useAvoidedTime && (
                <div style={fieldGridStyle}>
                  <label style={labelStyle}>
                    From
                    <input type="time" value={draft.avoidedStart} onChange={(event) => setDraft((current) => ({ ...current, avoidedStart: event.target.value }))} style={inputStyle} />
                  </label>
                  <label style={labelStyle}>
                    To
                    <input type="time" value={draft.avoidedEnd} onChange={(event) => setDraft((current) => ({ ...current, avoidedEnd: event.target.value }))} style={inputStyle} />
                  </label>
                </div>
              )}
            </fieldset>

            <fieldset style={fieldsetStyle}>
              <legend style={legendStyle}>Desired days off</legend>
              {dayPicker('daysOff', new Set([...preferredDays, ...draft.preferredDays]))}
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
              Note
              <textarea
                value={draft.note}
                onChange={(event) => setDraft((current) => ({ ...current, note: event.target.value }))}
                rows={3}
                maxLength={1000}
                placeholder="Optional additional scheduling preference"
                style={{ ...inputStyle, resize: 'vertical' }}
              />
            </label>

            <button type="button" onClick={addPreferenceCard} style={primaryButtonStyle}>Done — add this preference box</button>
          </section>
        )}

        <section style={panelStyle}>
          <h2 style={sectionTitleStyle}>Preference priority</h2>
          <p style={{ marginTop: 0, color: '#475569' }}>The first box has the highest priority. Drag boxes to reorder them, or use the arrow buttons.</p>
          {cards.length === 0 && <p style={{ color: '#64748b' }}>Completed preference boxes will appear here.</p>}
          <ol style={{ display: 'grid', gap: '0.65rem', padding: 0, margin: 0, listStyle: 'none' }}>
            {cards.map((card, index) => (
              <li
                key={card.id}
                draggable={isOpen}
                onDragStart={() => setDraggedIndex(index)}
                onDragOver={(event) => event.preventDefault()}
                onDrop={() => {
                  if (draggedIndex !== null) moveCard(draggedIndex, index);
                  setDraggedIndex(null);
                }}
                onDragEnd={() => setDraggedIndex(null)}
                style={{ ...cardStyle, opacity: draggedIndex === index ? 0.5 : 1, cursor: isOpen ? 'grab' : 'default' }}
              >
                {isOpen && <span aria-hidden="true" style={dragHandleStyle}>⠿</span>}
                <span style={rankStyle}>{index + 1}</span>
                <span style={{ flex: 1, overflowWrap: 'anywhere' }}>{preferenceSummary(card)}</span>
                {isOpen && (
                  <>
                    <button type="button" aria-label={`Move preference ${index + 1} up`} disabled={index === 0} onClick={() => moveCard(index, index - 1)} style={smallButtonStyle}>↑</button>
                    <button type="button" aria-label={`Move preference ${index + 1} down`} disabled={index === cards.length - 1} onClick={() => moveCard(index, index + 1)} style={smallButtonStyle}>↓</button>
                    <button type="button" onClick={() => setCards((current) => current.filter((item) => item.id !== card.id))} style={removeButtonStyle}>Remove</button>
                  </>
                )}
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

        {isOpen && (
          <button type="submit" disabled={saving || loading} style={primaryButtonStyle}>
            {saving ? 'Saving…' : 'Save preferences'}
          </button>
        )}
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
const cardStyle = { display: 'flex', alignItems: 'center', gap: '0.65rem', padding: '0.8rem', border: '1px solid #cbd5e1', borderRadius: 10, background: '#fff' };
const dragHandleStyle = { color: '#64748b', fontSize: '1.25rem', userSelect: 'none' };
const rankStyle = { display: 'grid', placeItems: 'center', width: 28, height: 28, flexShrink: 0, borderRadius: 999, background: '#dbeafe', color: '#1e3a8a', fontWeight: 700 };
const primaryButtonStyle = { justifySelf: 'start', padding: '0.75rem 1rem', border: 'none', borderRadius: 8, background: '#073b6b', color: '#fff', fontWeight: 700, cursor: 'pointer' };
const smallButtonStyle = { padding: '0.4rem 0.65rem', border: '1px solid #cbd5e1', borderRadius: 6, background: '#fff', cursor: 'pointer' };
const removeButtonStyle = { padding: '0.45rem 0.65rem', border: '1px solid #fca5a5', borderRadius: 6, background: '#fff1f2', color: '#991b1b', cursor: 'pointer' };
const inputStyle = { width: '100%', padding: '0.75rem 0.8rem', borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff', fontSize: '0.96rem', boxSizing: 'border-box' };
