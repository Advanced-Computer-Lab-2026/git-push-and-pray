import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { listTemplates } from '../../services/scheduleTemplateService';
import './ScheduleTemplates.css';
import PageHero from '../../components/common/PageHero';
import LoadingState from '../../components/common/LoadingState';

const termLabel = (term) => (term ? `${term.season} ${term.academicYear}` : '—');

export default function TemplatesListPage() {
  const [templates, setTemplates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    listTemplates()
      .then(setTemplates)
      .catch(() => setError('Could not load the templates. Please refresh the page.'))
      .finally(() => setLoading(false));
  }, []);

  return (
    <section className="page template-page">
      <PageHero
        title="Standard schedule templates"
        subtitle="Create, edit, publish, and assign normal students to standard cohort schedule groups."
        actions={<Link to="/catalogue/templates/new" className="btn-primary">+ Create template</Link>}
      />

      {error && <p className="alert error">{error}</p>}

      {loading && <LoadingState as="p" compact className="hint" label="Loading templates" />}
      {!loading && !error && templates.length === 0 && <p className="hint">No templates yet. Create the first one.</p>}

      {templates.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>Term</th><th>Major</th><th>Semester</th><th>Group</th><th>Courses</th><th>Status</th><th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {templates.map((template) => (
              <tr key={template._id}>
                <td>{termLabel(template.term)}</td>
                <td>{template.major}</td>
                <td>{template.semester}</td>
                <td>{template.groupNumber}</td>
                <td>{template.courses.length}</td>
                <td>
                  <span className={`badge ${template.published ? 'published' : 'draft'}`}>
                    {template.published ? 'Published' : 'Draft'}
                  </span>
                </td>
                <td>
                  <div className="row-actions">
                    <Link to={`/catalogue/templates/${template._id}/edit`} className="btn-secondary btn-sm">Edit</Link>
                    <Link to={`/catalogue/templates/${template._id}/students`} className="btn-primary btn-sm">Students</Link>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
