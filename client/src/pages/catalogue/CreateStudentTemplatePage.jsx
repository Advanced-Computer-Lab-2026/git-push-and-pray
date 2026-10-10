import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { createTemplate, getTemplateOptions } from '../../services/scheduleTemplateService';

const slotLabel = (slot) => `${slot.day} ${slot.startTime}–${slot.endTime} · ${slot.location}`;

export default function CreateTemplatePage() {
  const [terms, setTerms] = useState([]);
  const [offerings, setOfferings] = useState([]);
  const [form, setForm] = useState({ term: '', major: 'CS', semester: 1, groupNumber: 1 });
  const [selected, setSelected] = useState({});
  const [message, setMessage] = useState(null);

  useEffect(() => { getTemplateOptions().then((data) => setTerms(data.terms)); }, []);
  useEffect(() => {
    setSelected({});
    if (form.term) getTemplateOptions(form.term).then((data) => setOfferings(data.offerings));
  }, [form.term]);

  const updateField = (field) => (event) => setForm({ ...form, [field]: event.target.value });
  const toggleCourse = (id) => setSelected((prev) => {
    const next = { ...prev };
    if (next[id]) delete next[id]; else next[id] = {};
    return next;
  });
  const chooseSlot = (offeringId, type, slotId) => setSelected((prev) => ({ ...prev, [offeringId]: { ...prev[offeringId], [type]: slotId } }));

  async function handleSubmit(event) {
    event.preventDefault();
    const courses = Object.entries(selected).map(([offering, slots]) => ({ offering, slots: Object.values(slots).filter(Boolean) }));
    try {
      await createTemplate({ ...form, semester: Number(form.semester), groupNumber: Number(form.groupNumber), courses });
      setMessage({ type: 'success', text: 'Template created.' });
    } catch (error) {
      setMessage({ type: 'error', text: error.response?.data?.message || 'Could not create the template.' });
    }
  }

  return <section className="page">
    <Link to="/catalogue">← Back to catalogue</Link>
    <h1>Create standard schedule template</h1>
    {message && <p className={message.type}>{message.text}</p>}
    <form onSubmit={handleSubmit}>
      <label>Term <select value={form.term} onChange={updateField('term')} required>
        <option value="">Select a term</option>
        {terms.map((term) => <option key={term._id} value={term._id}>{term.season} {term.academicYear}</option>)}
      </select></label>
      <label>Major <select value={form.major} onChange={updateField('major')}><option>CS</option><option>DMET</option></select></label>
      <label>Semester <input type="number" min="1" max="10" value={form.semester} onChange={updateField('semester')} required /></label>
      <label>Group number <input type="number" min="1" value={form.groupNumber} onChange={updateField('groupNumber')} required /></label>

      {offerings.map((offering) => {
        const types = [...new Set(offering.slots.map((slot) => slot.componentType))];
        return <fieldset key={offering._id}>
          <label><input type="checkbox" checked={Boolean(selected[offering._id])} onChange={() => toggleCourse(offering._id)} /> {offering.course.code} — {offering.course.name}</label>
          {selected[offering._id] && types.map((type) => <label key={type}>{type}
            <select value={selected[offering._id][type] || ''} onChange={(event) => chooseSlot(offering._id, type, event.target.value)} required>
              <option value="">Select a {type} slot</option>
              {offering.slots.filter((slot) => slot.componentType === type).map((slot) => <option key={slot._id} value={slot._id}>{slotLabel(slot)}</option>)}
            </select></label>)}
        </fieldset>;
      })}
      <button type="submit">Create template</button>
    </form>
  </section>;
}