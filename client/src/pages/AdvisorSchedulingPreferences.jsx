import { useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_SLOT,
  listAdvisorSchedulingPreferences,
  submitAdvisorSchedulingPreferences,
} from '../services/advisorSchedulingPreferenceService';

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const apiMessage = (error, fallback) => error.response?.data?.message || fallback;

export default function AdvisorSchedulingPreferencesPage() {
  const [advisorId, setAdvisorId] = useState('');
  const [notes, setNotes] = useState('');
  const [preferredGroupsText, setPreferredGroupsText] = useState('');
  const [selectedDaysOff, setSelectedDaysOff] = useState([]);
  const [slots, setSlots] = useState([{ ...DEFAULT_SLOT, priority: 1 }]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const hasPreferredSlots = useMemo(
    () => slots.some((slot) => slot.dayOfWeek && slot.startTime && slot.endTime),
    [slots],
  );
  const preferredDaysOffConflict = useMemo(
    () => selectedDaysOff.find((day) => slots.some((slot) => slot.dayOfWeek === day)),
    [selectedDaysOff, slots],
  );

  useEffect(() => {
    if (!advisorId.trim()) {
      return undefined;
    }

    let active = true;
    setLoading(true);
    listAdvisorSchedulingPreferences({ advisorId: advisorId.trim() })
      .then((response) => {
        if (!active || !Array.isArray(response?.data)) return;
        const latest = response.data[0];
        if (!latest) return;
        setNotes(latest.notes || '');
        setPreferredGroupsText((latest.preferredGroups || []).map((item) => item.label || item.name || item).join(', '));
        setSelectedDaysOff((latest.desiredDaysOff || []).map((item) => item.label || item.dayOfWeek || item));
        setSlots((latest.preferredSlots || []).length ? latest.preferredSlots.map((slot, index) => ({
          dayOfWeek: slot.dayOfWeek || WEEKDAYS[0],
          startTime: slot.startTime || '09:00',
          endTime: slot.endTime || '11:00',
          isAvailable: slot.isAvailable !== false,
          priority: Number(slot.priority || index + 1),
        })) : [{ ...DEFAULT_SLOT, priority: 1 }]);
      })
      .catch(() => {
        if (active) {
          setMessage('');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => { active = false; };
  }, [advisorId]);

  const updateSlot = (index, field, value) => {
    setSlots((current) => current.map((slot, slotIndex) => (
      slotIndex === index ? { ...slot, [field]: value } : slot
    )));
  };

  const addSlot = () => {
    setSlots((current) => [...current, { ...DEFAULT_SLOT, dayOfWeek: current[current.length - 1]?.dayOfWeek || DEFAULT_SLOT.dayOfWeek, priority: current.length + 1 }]);
  };

  const removeSlot = (index) => {
    setSlots((current) => (current.length <= 1 ? [{ ...DEFAULT_SLOT, priority: 1 }] : current.filter((_, slotIndex) => slotIndex !== index).map((slot, slotIndex) => ({ ...slot, priority: slotIndex + 1 }))));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    setMessage('');

    if (!advisorId.trim()) {
      setError('Advisor ID is required.');
      return;
    }

    if (!hasPreferredSlots) {
      setError('Add at least one valid preferred slot.');
      return;
    }

    if (preferredDaysOffConflict) {
      setError(`${preferredDaysOffConflict} cannot be both a preferred day and a desired day off.`);
      return;
    }

    setSaving(true);
    try {
      const preferredGroups = preferredGroupsText
        .split(',')
        .map((group) => group.trim())
        .filter(Boolean)
        .map((group, index) => ({ label: group, priority: index + 1 }));

      const payload = {
        advisorId: advisorId.trim(),
        preferredSlots: slots.map((slot) => ({
          dayOfWeek: slot.dayOfWeek,
          startTime: slot.startTime,
          endTime: slot.endTime,
          isAvailable: slot.isAvailable !== false,
          priority: Number(slot.priority || 1),
        })),
        preferredGroups,
        desiredDaysOff: selectedDaysOff.map((day, index) => ({ label: day, priority: index + 1 })),
        notes,
      };

      const response = await submitAdvisorSchedulingPreferences(payload);
      setMessage(response.message || 'Scheduling preference saved successfully.');
      if (response.data?._id) {
        setAdvisorId(advisorId.trim());
      }
    } catch (submitError) {
      setError(apiMessage(submitError, 'Could not save the advisor scheduling preferences.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section style={{ maxWidth: 900, margin: '2rem auto', padding: '2rem', background: '#fff', borderRadius: 16, border: '1px solid #e2e8f0' }}>
      <div style={{ marginBottom: '1.5rem' }}>
        <h1 style={{ margin: 0, fontSize: '2rem' }}>Advisor scheduling preferences</h1>
      </div>

      <form onSubmit={handleSubmit} style={{ display: 'grid', gap: '1.2rem' }}>
        <label style={{ display: 'grid', gap: '0.4rem', fontWeight: 600 }}>
          Advisor ID
          <input value={advisorId} onChange={(event) => setAdvisorId(event.target.value)} placeholder="64f..." style={inputStyle} />
        </label>

        <label style={{ display: 'grid', gap: '0.4rem', fontWeight: 600 }}>
          Preferred groups (comma-separated)
          <textarea value={preferredGroupsText} onChange={(event) => setPreferredGroupsText(event.target.value)} rows={3} placeholder="Group A, Group B, Group C" style={{ ...inputStyle, resize: 'vertical' }} />
        </label>

        <div style={{ display: 'grid', gap: '0.4rem' }}>
          <span style={{ fontWeight: 600 }}>Desired days off</span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
            {WEEKDAYS.map((day) => {
              const checked = selectedDaysOff.includes(day);
              return (
                <label key={day} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', padding: '0.35rem 0.65rem', borderRadius: 999, border: checked ? '1px solid #0f766e' : '1px solid #cbd5e1', background: checked ? '#ccfbf1' : '#fff', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={!checked && slots.some((slot) => slot.dayOfWeek === day)}
                    onChange={() => setSelectedDaysOff((current) => (checked ? current.filter((item) => item !== day) : [...current, day]))}
                  />
                  {day}
                </label>
              );
            })}
          </div>
          <small style={{ color: '#475569' }}>A day with a preferred slot cannot also be selected as a desired day off.</small>
        </div>

        <div style={{ display: 'grid', gap: '0.75rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <h2 style={{ margin: 0, fontSize: '1.1rem' }}>Preferred slots</h2>
            <button type="button" onClick={addSlot} style={{ padding: '0.55rem 0.8rem', borderRadius: 8, border: '1px solid #cbd5e1', background: '#f8fafc', cursor: 'pointer' }}>
              + Add slot
            </button>
          </div>

          {slots.map((slot, index) => (
            <div key={`${slot.dayOfWeek}-${index}`} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.75rem', alignItems: 'end', padding: '0.9rem', background: '#f8fafc', borderRadius: 10, border: '1px solid #e2e8f0' }}>
              <label style={{ display: 'grid', gap: '0.3rem', fontWeight: 600 }}>
                Day
                <select value={slot.dayOfWeek} onChange={(event) => updateSlot(index, 'dayOfWeek', event.target.value)} style={inputStyle}>
                  {WEEKDAYS.map((day) => (
                    <option key={day} value={day}>{day}</option>
                  ))}
                </select>
              </label>

              <label style={{ display: 'grid', gap: '0.3rem', fontWeight: 600 }}>
                Start time
                <input type="time" value={slot.startTime} onChange={(event) => updateSlot(index, 'startTime', event.target.value)} style={inputStyle} />
              </label>

              <label style={{ display: 'grid', gap: '0.3rem', fontWeight: 600 }}>
                End time
                <input type="time" value={slot.endTime} onChange={(event) => updateSlot(index, 'endTime', event.target.value)} style={inputStyle} />
              </label>

              <label style={{ display: 'grid', gap: '0.3rem', fontWeight: 600 }}>
                Priority
                <input type="number" min="1" value={slot.priority || 1} onChange={(event) => updateSlot(index, 'priority', Number(event.target.value) || 1)} style={inputStyle} />
              </label>

              <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 600, minHeight: '42px' }}>
                <input
                  type="checkbox"
                  checked={slot.isAvailable !== false}
                  onChange={(event) => updateSlot(index, 'isAvailable', event.target.checked)}
                />
                Available
              </label>

              <button type="button" onClick={() => removeSlot(index)} style={{ padding: '0.7rem 0.8rem', borderRadius: 8, border: '1px solid #fca5a5', background: '#fff1f2', color: '#991b1b', cursor: 'pointer' }}>
                Remove
              </button>
            </div>
          ))}
        </div>

        <label style={{ display: 'grid', gap: '0.4rem', fontWeight: 600 }}>
          Notes
          <textarea value={notes} onChange={(event) => setNotes(event.target.value)} rows={4} placeholder="Optional notes for the advisor availability" style={{ ...inputStyle, resize: 'vertical' }} />
        </label>

        <div style={{ padding: '0.9rem 1rem', borderRadius: 10, background: '#f8fafc', border: '1px solid #e2e8f0' }}>
          <strong>Important rule:</strong> Preferences are not guaranteed and cannot override mandatory courses, prerequisites, published offerings, capacity, timetable-clash rules, credit-hour limits, or approved extra-hour rules.
        </div>

        {loading && <p style={{ margin: 0, color: '#475569' }}>Loading saved preferences…</p>}
        {error && <p style={{ margin: 0, color: '#b91c1c', fontWeight: 600 }}>{error}</p>}
        {message && <p style={{ margin: 0, color: '#166534', fontWeight: 600 }}>{message}</p>}

        <button type="submit" disabled={saving} style={{ padding: '0.85rem 1.2rem', borderRadius: 10, border: 'none', background: '#073b6b', color: '#fff', fontWeight: 700, cursor: saving ? 'not-allowed' : 'pointer' }}>
          {saving ? 'Saving…' : 'Save scheduling preferences'}
        </button>
      </form>
    </section>
  );
}

const inputStyle = {
  width: '100%',
  padding: '0.75rem 0.8rem',
  borderRadius: 8,
  border: '1px solid #cbd5e1',
  background: '#fff',
  fontSize: '0.96rem',
  boxSizing: 'border-box',
};
