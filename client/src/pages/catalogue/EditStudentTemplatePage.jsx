import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { getTemplate, getTemplateOptions, updateTemplate } from '../../services/scheduleTemplateService';
import TemplateCourseSelector from '../Catalogue/TemplateCourseSelector';
import { allNumbers, buildTemplateCourses, commonNumbers, groupNumberOf, hasType, readTemplateSelection } from '../Catalogue/templateSlotGroups';
import './ScheduleTemplates.css';
import PageHero from '../../components/common/PageHero';
import LoadingState from '../../components/common/LoadingState';

export default function EditStudentTemplatePage() {
  const { id } = useParams();

  const [term, setTerm] = useState(null);
  const [offerings, setOfferings] = useState([]);
  const [form, setForm] = useState({ major: 'CS', semester: 1, groupNumber: '', published: false });
  const [selected, setSelected] = useState({});
  const [tutorialNumber, setTutorialNumber] = useState('');
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState(null);
  const [saving, setSaving] = useState(false);
  const [loadedCohort, setLoadedCohort] = useState('');

  useEffect(() => {
    async function load() {
      try {
        const template = await getTemplate(id);
        const options = await getTemplateOptions(template.term._id, { major: template.major, semester: template.semester });
        setLoadedCohort(`${template.major}|${template.semester}`);
        const templateOfferings = template.courses.map((course) => course.offering).filter(Boolean);
        const missing = templateOfferings.filter((own) => !options.offerings.some((offering) => offering._id === own._id));
        const selection = readTemplateSelection(template.courses);

        setTerm(template.term);
        setOfferings([...options.offerings, ...missing]);
        setForm({ major: template.major, semester: template.semester, groupNumber: String(template.groupNumber), published: template.published });
        setSelected(selection.selected);
        setTutorialNumber(selection.tutorialNumber);
      } catch (error) {
        setMessage({ type: 'error', text: error.response?.data?.message || 'Could not load this template.' });
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [id]);

  useEffect(() => {
    if (!term || !form.semester || `${form.major}|${form.semester}` === loadedCohort) return;
    setLoadedCohort(`${form.major}|${form.semester}`);
    setSelected({});
    setTutorialNumber('');
    getTemplateOptions(term._id, { major: form.major, semester: form.semester })
      .then((data) => setOfferings(data.offerings))
      .catch((error) => setMessage({ type: 'error', text: error.response?.data?.message || 'Could not load the courses for this semester.' }));
  }, [term, form.major, form.semester, loadedCohort]);

  const selectedOfferings = offerings.filter((offering) => selected[offering._id]);
  const groupChoices = selectedOfferings.some((offering) => hasType(offering, 'lecture'))
    ? commonNumbers(selectedOfferings, 'lecture')
    : allNumbers(offerings, 'lecture');

  useEffect(() => {
    if (form.groupNumber && !groupChoices.includes(groupNumberOf(form.groupNumber))) {
      setForm((current) => ({ ...current, groupNumber: '' }));
    }
  }, [form.groupNumber, groupChoices]);

  const updateField = (field) => (event) => setForm({ ...form, [field]: event.target.value });

  async function handleSubmit(event) {
    event.preventDefault();
    setMessage(null);

    const courses = buildTemplateCourses(offerings, selected, form.groupNumber, tutorialNumber);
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
      setMessage({ type: 'success', text: 'Changes saved. Students in this group have the updated schedule.' });
    } catch (error) {
      setMessage({ type: 'error', text: error.response?.data?.message || 'Could not save the changes.' });
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <section className="page template-page"><LoadingState as="p" className="hint" label="Loading template" /></section>;
  }

  return (
    <section className="page template-page">
      <Link to="/catalogue/templates" className="back-link page-nav-control">← Back to templates</Link>
      <PageHero
        title="Edit schedule template"
        subtitle="Update this group's courses and slots, then save or publish."
      />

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

            <label className="field">Group number (= lecture group)
              <select value={form.groupNumber} onChange={updateField('groupNumber')} required>
                <option value="">Select a group</option>
                {groupChoices.map((number) => <option key={number} value={number}>Group {number}</option>)}
              </select>
            </label>
          </div>

          <label className="checkbox-field">
            <input type="checkbox" checked={form.published} onChange={(event) => setForm({ ...form, published: event.target.checked })} />
            Published (students can be assigned to this group)
          </label>

          <h2 className="section-title">Courses</h2>
          {offerings.length === 0 && <p className="hint">No published courses in this term.</p>}

          <TemplateCourseSelector
            offerings={offerings}
            selected={selected}
            setSelected={setSelected}
            groupNumber={form.groupNumber}
            tutorialNumber={tutorialNumber}
            setTutorialNumber={setTutorialNumber}
          />

          <div className="actions">
            <Link to="/catalogue/templates" className="btn-secondary">Cancel</Link>
            <button type="submit" className="btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Save changes'}</button>
          </div>
        </form>
      )}
    </section>
  );
}
