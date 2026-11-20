import { useState } from 'react';
import { requestBachelorCompanions, saveBachelorProject } from '../../services/mandatoryCourseSelectionService';

export default function BachelorProjectPanel({ studentId, term, planning, editable, onUpdate }) {
  const [courseId, setCourseId] = useState('');
  const [companionIds, setCompanionIds] = useState([]);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const submit = async (event) => {
    event.preventDefault();
    setFeedback(null);
    setBusy(true);
    try {
      if (planning.season) {
        await requestBachelorCompanions(studentId, term.id, companionIds);
        setCompanionIds([]);
        setFeedback({ message: 'Companion courses submitted for extra-hours approval and settlement.' });
      } else {
        const { data } = await saveBachelorProject(studentId, term.id, courseId);
        onUpdate(data);
        setFeedback({ message: 'Bachelor project added to the draft.' });
      }
    } catch (error) {
      setFeedback({ error: true, message: error.response?.data?.message || 'Could not save the bachelor project selection.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="dcs-panel" aria-labelledby="bachelor-project-title">
      <h2 id="bachelor-project-title">Bachelor project</h2>
      {planning.season && <p>Scheduled in {planning.season} {term.academicYear}.</p>}
      {!planning.season && !planning.eligibility.eligible && <p>{planning.eligibility.reason}</p>}
      {!planning.season && planning.eligibility.eligible && planning.projectChoices.length === 0 && (
        <p>Select a Winter or Spring term with a published bachelor project offering.</p>
      )}
      {!planning.season && planning.eligibility.eligible && planning.projectChoices.length > 0 && (
        <form onSubmit={submit} className="dcs-lookup-form">
          <div className="dcs-lookup-field">
            <label htmlFor="bachelor-offering">Project offering in {term.label}</label>
            <select id="bachelor-offering" className="form-control" value={courseId}
              disabled={!editable || busy} onChange={(event) => setCourseId(event.target.value)}>
              <option value="">Choose an offering</option>
              {planning.projectChoices.map((course) => (
                <option key={course.id} value={course.id}>{course.code} — {course.name}</option>
              ))}
            </select>
          </div>
          <button className="btn-primary" disabled={!editable || busy || !courseId}>Add bachelor project</button>
        </form>
      )}
      {planning.season && editable && planning.companionChoices.length > 0 && (
        <form onSubmit={submit}>
          <fieldset disabled={busy}>
            <legend>Companion courses</legend>
            <p>Up to two core and two humanities courses. Courses are added after approval and payment or installment confirmation.</p>
            <div className="dcs-course-list">
              {planning.companionChoices.map((course) => (
                <label key={course.id} className="dcs-course-check">
                  <input type="checkbox" checked={companionIds.includes(course.id)}
                    onChange={(event) => setCompanionIds(event.target.checked
                      ? [...companionIds, course.id] : companionIds.filter((id) => id !== course.id))} />
                  {course.code} — {course.name} ({course.hours} hrs)
                </label>
              ))}
            </div>
            <button className="btn-primary" disabled={!companionIds.length || companionIds.length > 4}>Request extra hours</button>
          </fieldset>
        </form>
      )}
      {feedback && <p role={feedback.error ? 'alert' : 'status'}>{feedback.message}</p>}
    </section>
  );
}
