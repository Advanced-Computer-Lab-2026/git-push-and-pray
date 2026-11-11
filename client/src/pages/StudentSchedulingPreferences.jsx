import { useEffect, useMemo, useState } from 'react';
import Icon from '../components/common/Icon';
import './forms.css';
import {
  DEFAULT_TIME_RANGE,
  getMySchedulingPreferences,
  listPreferenceTerms,
  saveMySchedulingPreferences,
} from '../services/studentSchedulingPreferenceService';

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Saturday', 'Sunday'];
const apiMessage = (error, fallback) => error.response?.data?.message || fallback;
const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const termLabel = (term) => [term?.season, term?.academicYear].filter(Boolean).join(' ');
const emptyDraft = () => ({
  preferredDays: [],
  preferredStart: DEFAULT_TIME_RANGE.start,
  preferredEnd: DEFAULT_TIME_RANGE.end,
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

const ranges = (list) => list.map(({ start, end }) => `${start}-${end}`).join(', ');

const preferenceSummary = (card) => {
  const parts = [];
  if (card.preferredDays.length) parts.push(`Preferred days: ${card.preferredDays.join(', ')}`);
  if (card.preferredTimeRanges.length) parts.push(`Preferred times: ${ranges(card.preferredTimeRanges)}`);
  if (card.desiredDaysOff.length) parts.push(`Desired days off: ${card.desiredDaysOff.join(', ')}`);
  if (card.preferredGroups.length) parts.push(`Preferred groups: ${card.preferredGroups.join(', ')}`);
  if (card.note) parts.push(`Note: ${card.note}`);
  return parts.join(' · ');
};

export default function StudentSchedulingPreferencesPage() {
  useEffect(() => {
    document.title = 'Scheduling preferences · GUC Schedule';
  }, []);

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
      avoidedDays: [],
      avoidedTimeRanges: [],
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
    <div className="check-list">
      {WEEKDAYS.map((day) => (
        <label key={`${field}-${day}`} className="check-pill">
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
    <section className="form-page">
      <header className="page-header-container">
        <div className="page-title-group">
          <h1>Scheduling preferences</h1>
          <p className="page-subtitle">Fill in any preferences in the form. Each time you press Done, the completed box is added to your priority list.</p>
        </div>
      </header>

      <div className="form-section">
        <label className="field-stack">
          Academic term
          <select value={termId} onChange={(event) => setTermId(event.target.value)} className="form-control" disabled={terms.length === 0}>
            {terms.length === 0 && <option value="">No upcoming academic terms</option>}
            {terms.map((item) => (
              <option key={item._id} value={item._id}>
                {termLabel(item)}{item.isOpen ? '' : ' (advising closed)'}
              </option>
            ))}
          </select>
        </label>
        {term && (
          <p className={`term-state ${isOpen ? 'is-open' : 'is-closed'}`}>
            {term.advisingDeadline
              ? `${isOpen ? 'Open until' : 'Advising deadline passed on'} ${new Date(term.advisingDeadline).toLocaleString()}`
              : 'No advising deadline has been set for this term.'}
          </p>
        )}
        {lastUpdatedAt && <small className="field-hint">Last saved {new Date(lastUpdatedAt).toLocaleString()}</small>}
      </div>

      <form onSubmit={savePreferences} className="form-stack" noValidate>
        {isOpen && (
          <section className="form-section">
            <h2>Add a preference box</h2>

            <fieldset className="form-fieldset">
              <legend>Preferred days and time range</legend>
              {dayPicker('preferredDays', new Set([...desiredDaysOff, ...draft.daysOff]))}
              <div className="field-grid">
                <label className="field-stack">
                  Start time
                  <input type="time" value={draft.preferredStart} onChange={(event) => setDraft((current) => ({ ...current, preferredStart: event.target.value }))} className="form-control" />
                </label>
                <label className="field-stack">
                  End time
                  <input type="time" value={draft.preferredEnd} onChange={(event) => setDraft((current) => ({ ...current, preferredEnd: event.target.value }))} className="form-control" />
                </label>
              </div>
              <small className="field-hint">The selected time range applies to every preferred day checked above.</small>
            </fieldset>

            <fieldset className="form-fieldset">
              <legend>Desired days off</legend>
              {dayPicker('daysOff', new Set([...preferredDays, ...draft.preferredDays]))}
            </fieldset>

            <label className="field-stack">
              Preferred groups
              <textarea
                value={draft.groups}
                onChange={(event) => setDraft((current) => ({ ...current, groups: event.target.value }))}
                rows={2}
                placeholder="Enter one or more groups, separated by commas"
                className="form-control"
              />
            </label>

            <label className="field-stack">
              Note
              <textarea
                value={draft.note}
                onChange={(event) => setDraft((current) => ({ ...current, note: event.target.value }))}
                rows={3}
                maxLength={1000}
                placeholder="Optional additional scheduling preference"
                className="form-control"
              />
            </label>

            <button type="button" onClick={addPreferenceCard} className="btn-secondary form-inline-action">Add this preference</button>
          </section>
        )}

        <section className="form-section">
          <h2>Preference priority</h2>
          <p className="field-hint">The first box has the highest priority. Drag boxes to reorder them, or use the arrow buttons.</p>
          {cards.length === 0 && <p className="field-hint">Completed preference boxes will appear here.</p>}
          <ol className="priority-list">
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
                className={`priority-row${draggedIndex === index ? ' is-dragging' : ''}${isOpen ? ' is-draggable' : ''}`}
              >
                {isOpen && <Icon name="grip" size={18} className="drag-handle" />}
                <span className="rank">{index + 1}</span>
                <span className="priority-text">{preferenceSummary(card)}</span>
                {isOpen && (
                  <>
                    <button type="button" aria-label={`Move preference ${index + 1} up`} disabled={index === 0} onClick={() => moveCard(index, index - 1)} className="btn-secondary btn-sm icon-btn"><Icon name="arrowUp" size={16} /></button>
                    <button type="button" aria-label={`Move preference ${index + 1} down`} disabled={index === cards.length - 1} onClick={() => moveCard(index, index + 1)} className="btn-secondary btn-sm icon-btn"><Icon name="arrowDown" size={16} /></button>
                    <button type="button" onClick={() => setCards((current) => current.filter((item) => item.id !== card.id))} className="btn-danger btn-sm">Remove</button>
                  </>
                )}
              </li>
            ))}
          </ol>
        </section>

        <div className="form-note">
          <strong>Important rule:</strong> Preferences are not guaranteed and cannot override mandatory courses, prerequisites, published offerings, capacity, timetable-clash rules, credit-hour limits, or approved extra-hour rules.
        </div>

        {loading && <p className="field-hint" role="status">Loading saved preferences…</p>}
        {error && <p role="alert" className="form-error">{error}</p>}
        {message && <p role="status" className="form-success">{message}</p>}

        {isOpen && (
          <div className="sticky-submit">
            <button type="submit" disabled={saving || loading} className="btn-primary">
              {saving ? 'Saving…' : 'Save preferences'}
            </button>
          </div>
        )}
      </form>
    </section>
  );
}
