import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { createTemplate, getTemplateOptions } from '../../services/scheduleTemplateService';
import TemplateCourseSelector from '../Catalogue/TemplateCourseSelector';
import { allNumbers, buildTemplateCourses, commonNumbers, groupNumberOf, hasType } from '../Catalogue/templateSlotGroups';
import './ScheduleTemplates.css';
import PageHero from '../../components/common/PageHero';
import LoadingState from '../../components/common/LoadingState';

export default function CreateStudentTemplatePage() {
  const [terms, setTerms] = useState([]);
  const [offerings, setOfferings] = useState([]);
  const [form, setForm] = useState({ term: '', major: 'CS', semester: 1, groupNumber: '' });
  const [selected, setSelected] = useState({});
  const [tutorialNumber, setTutorialNumber] = useState('');
  const [message, setMessage] = useState(null);
  const [loadingCourses, setLoadingCourses] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    getTemplateOptions()
      .then((data) => setTerms(data.terms))
      .catch((error) => setMessage({ type: 'error', text: error.response?.data?.message || 'Could not load terms. Please refresh the page.' }));
  }, []);

  useEffect(() => {
    setSelected({});
    setOfferings([]);
    setTutorialNumber('');
    if (!form.term || !form.semester) return;
    setLoadingCourses(true);
    getTemplateOptions(form.term, { major: form.major, semester: form.semester })
      .then((data) => setOfferings(data.offerings))
      .catch((error) => setMessage({ type: 'error', text: error.response?.data?.message || 'Could not load the courses for this term.' }))
      .finally(() => setLoadingCourses(false));
  }, [form.term, form.major, form.semester]);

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
      setMessage({ type: 'error', text: 'Select at least one course.' });
      return;
    }

    setSubmitting(true);
    try {
      await createTemplate({ ...form, semester: Number(form.semester), groupNumber: Number(form.groupNumber), courses });
      setMessage({ type: 'success', text: `Template for ${form.major} semester ${form.semester}, group ${form.groupNumber} was created.` });
      setSelected({});
      setTutorialNumber('');
    } catch (error) {
      setMessage({ type: 'error', text: error.response?.data?.message || 'Could not create the template.' });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="page template-page">
      <Link to="/catalogue/templates" className="back-link page-nav-control">← Back to templates</Link>
      <PageHero
        title="Create standard schedule template"
        subtitle="Pick the cohort and group, then choose each course's lecture, tutorial and lab slots."
      />

      {message && <p className={`alert ${message.type}`}>{message.text}</p>}

      <form onSubmit={handleSubmit}>
        <div className="form-grid">
          <label className="field">Term
            <select value={form.term} onChange={updateField('term')} required>
              <option value="">Select a term</option>
              {terms.map((term) => <option key={term._id} value={term._id}>{term.season} {term.academicYear}</option>)}
            </select>
          </label>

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
            <select value={form.groupNumber} onChange={updateField('groupNumber')} required disabled={groupChoices.length === 0}>
              <option value="">{groupChoices.length === 0 ? 'No lecture groups' : 'Select a group'}</option>
              {groupChoices.map((number) => <option key={number} value={number}>Group {number}</option>)}
            </select>
          </label>
        </div>

        <h2 className="section-title">Courses</h2>
        <p className="hint">Group {form.groupNumber || 'N'} attends lecture group {form.groupNumber || 'N'} in every course. Pick one tutorial group for all courses, and a lab group per course.</p>
        {!form.term && <p className="hint">Select a term to see its published courses.</p>}
        {form.term && loadingCourses && <LoadingState as="p" compact className="hint" label="Loading courses" />}
        {form.term && !loadingCourses && offerings.length === 0 && (
          <p className="hint">No published courses in this term yet. An administrator must create and publish course offerings first.</p>
        )}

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
          <button type="submit" className="btn-primary" disabled={submitting}>
            {submitting ? 'Creating…' : 'Create template'}
          </button>
        </div>
      </form>
    </section>
  );
}
