import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { getTemplate, getTemplateOptions, updateTemplate } from '../../services/scheduleTemplateService';
import './ScheduleTemplates.css';

const slotLabel = (slot) => `${slot.day} ${slot.startTime}–${slot.endTime} · ${slot.location}`;

export default function EditStudentTemplatePage() {
  const { id } = useParams();

  const [term, setTerm] = useState(null);
  const [offerings, setOfferings] = useState([]);
  const [form, setForm] = useState({ major: 'CS', semester: 1, groupNumber: 1, published: false });
  const [selected, setSelected] = useState({});
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    async function load() {
      try {
        const template = await getTemplate(id);
        const options = await getTemplateOptions(template.term._id);

        const templateOfferings = template.courses.map((course) => course.offering).filter(Boolean);
        const missing = templateOfferings.filter((own) => !options.offerings.some((o) => o._id === own._id));

        const initialSelected = {};
        for (const course of template.courses) {
          if (!course.offering) continue;
          initialSelected[course.offering._id] = {};
          for (const slotId of course.slots) {
            const slot = course.offering.slots.find((s) => s._id === slotId);
            if (slot) initialSelected[course.offering._id][slot.componentType] = slotId;
          }
        }

        setTerm(template.term);
        setOfferings([...options.offerings, ...missing]);
        setForm({ major: template.major, semester: template.semester, groupNumber: template.groupNumber, published: template.published });
        setSelected(initialSelected);
      } catch (error) {
        setMessage({ type: 'error', text: error.response?.data?.message || 'Could not load this template.' });
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [id]);

  const updateField = (field) => (event) => setForm({ ...form, [field]: event.target.value });

  const toggleCourse = (offeringId) => setSelected((prev) => {
    const next = { ...prev };
    if (next[offeringId]) delete next[offeringId];
    else next[offeringId] = {};
    return next;
  });

  const chooseSlot = (offeringId, type, slotId) => setSelected((prev) => ({
    ...prev,
    [offeringId]: { ...prev[offeringId], [type]: slotId },
  }));

  async function handleSubmit(event) {
    event.preventDefault();
    setMessage(null);

    const courses = Object.entries(selected).map(([offering, slots]) => ({
      offering,
      slots: Object.values(slots).filter(Boolean),
    }));

    if (courses.length === 0) {
      setMessage({ type: 'error', text: 'A template must contain at least one course.' });
      return;
    }

    setSaving(true);
    try {
      await updateTemplate(id, {
        major: form.major,
        semester: Number(form.semester),
        groupNumber: Number(form.groupNumber),
        published: form.published,
        courses,
      });
      setMessage({ type: 'success', text: 'Changes saved.' });
    } catch (error) {
      setMessage({ type: 'error', text: error.response?.data?.message || 'Could not save the changes.' });
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <section className="page template-page"><p className="hint">Loading template…</p></section>;
  }

  return (
    <section className="page template-page">
      <Link to="/catalogue/templates" className="back-link">← Back to templates</Link>
      <h1>Edit schedule template</h1>

      {message && <p className={`alert ${message.type}`}>{message.text}</p>}

      {term && (
        <form onSubmit={handleSubmit}>
          <div className="form-grid">
            <div className="field">Term
              <span className="read-only-value">{term.season} {term.academicYear}</span>
            </div>

            <label className="field">Major
              <select value={form.major} onChange={updateField('major')}>
                <option value="CS">CS</option>
                <option value="DMET">DMET</option>
              </select>
            </label>

            <label className="field">Semester
              <input type="number" min="1" max="10" value={form.semester} onChange={updateField('semester')} required />
            </label>

            <label className="field">Group number
              <input type="number" min="1" value={form.groupNumber} onChange={updateField('groupNumber')} required />
            </label>
          </div>

          <label className="checkbox-field">
            <input type="checkbox" checked={form.published} onChange={(event) => setForm({ ...form, published: event.target.checked })} />
            Published (students can be assigned to this group)
          </label>

          <h2 className="section-title">Courses</h2>
          {offerings.length === 0 && <p className="hint">No published courses in this term.</p>}

          <div className="course-list">
            {offerings.map((offering) => {
              const types = [...new Set(offering.slots.map((slot) => slot.componentType))];
              const isSelected = Boolean(selected[offering._id]);
              return (
                <div key={offering._id} className={`course-card ${isSelected ? 'selected' : ''}`}>
                  <label className="course-toggle">
                    <input type="checkbox" checked={isSelected} onChange={() => toggleCourse(offering._id)} />
                    {offering.course.code} — {offering.course.name}
                  </label>
                  {isSelected && (
                    <div className="slot-grid">
                      {types.map((type) => (
                        <label key={type} className="field">{type}
                          <select value={selected[offering._id][type] || ''} onChange={(event) => chooseSlot(offering._id, type, event.target.value)} required>
                            <option value="">Select a {type} slot</option>
                            {offering.slots
                              .filter((slot) => slot.componentType === type)
                              .map((slot) => <option key={slot._id} value={slot._id}>{slotLabel(slot)}</option>)}
                          </select>
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="actions">
            <Link to="/catalogue/templates" className="btn-secondary">Cancel</Link>
            <button type="submit" className="btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Save changes'}</button>
          </div>
        </form>
      )}
    </section>
  );
}
