import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import PageHero from '../../components/common/PageHero';
import LoadingState from '../../components/common/LoadingState';
import { listTemplates } from '../../services/scheduleTemplateService';
import './ScheduleTemplates.css';

const termLabel = term => [term?.season, term?.academicYear].filter(Boolean).join(' ') || '—';

export default function TemplatesListPage() {
  const [templates, setTemplates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let current = true;
    listTemplates()
      .then(data => { if (current) setTemplates(data); })
      .catch(() => { if (current) setError('Could not load the templates. Please refresh the page.'); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, []);

  return (
    <section className="page template-page templates-index">
      <PageHero
        title="Standard schedule templates"
        iconPath="/catalogue/templates"
        actions={<Link to="/catalogue/templates/new" className="btn-primary templates-create">
          <span aria-hidden="true">+</span> Create template
        </Link>}
      />

      <div className="templates-panel" aria-busy={loading}>
        {error && <p className="templates-state templates-error" role="alert">{error}</p>}
        {loading && <LoadingState as="p" compact className="templates-state" label="Loading templates" />}
        {!loading && !error && templates.length === 0 && (
          <div className="templates-state">
            <h2>No templates yet</h2>
            <p>Create a template to set up a cohort schedule.</p>
          </div>
        )}

        {templates.length > 0 && (
          <table className="templates-table" role="table" aria-label="Standard schedule templates">
            <thead role="rowgroup">
              <tr role="row">
                <th scope="col" role="columnheader">Term</th>
                <th scope="col" role="columnheader">Cohort</th>
                <th scope="col" role="columnheader">Courses</th>
                <th scope="col" role="columnheader">Status</th>
                <th scope="col" role="columnheader">Actions</th>
              </tr>
            </thead>
            <tbody role="rowgroup">
              {templates.map(template => {
                const term = termLabel(template.term);
                const identifier = `${term}, ${template.major}, semester ${template.semester}, group ${template.groupNumber}`;
                const courseCount = template.courses.length;
                return (
                  <tr key={template._id} role="row">
                    <td role="cell" className="templates-term">{term}</td>
                    <td role="cell" className="templates-cohort">
                      <div>
                        <strong>{template.major}</strong>
                        <span>Semester {template.semester}</span>
                        <span>Group {template.groupNumber}</span>
                      </div>
                    </td>
                    <td role="cell" className="templates-courses">
                      {courseCount}<span className="templates-mobile-label"> {courseCount === 1 ? 'course' : 'courses'}</span>
                    </td>
                    <td role="cell" className="templates-status">
                      <span className={`badge ${template.published ? 'published' : 'draft'}`}>
                        {template.published ? 'Published' : 'Draft'}
                      </span>
                    </td>
                    <td role="cell" className="templates-actions">
                      <div>
                        <Link to={`/catalogue/templates/${template._id}/edit`} aria-label={`Edit ${identifier}`}>Edit</Link>
                        <Link to={`/catalogue/templates/${template._id}/students`} aria-label={`Students for ${identifier}`}>Students</Link>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
