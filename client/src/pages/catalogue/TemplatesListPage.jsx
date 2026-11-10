import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import DataTable from '../../components/common/DataTable';
import StatusChip from '../../components/common/StatusChip';
import { EmptyState, ErrorState, LoadingSkeleton } from '../../components/common/States';
import { listTemplates } from '../../services/scheduleTemplateService';
import './ScheduleTemplates.css';

const termLabel = (term) => (term ? `${term.season} ${term.academicYear}` : '—');

const COLUMNS = [
  { key: 'term', header: 'Term', render: (template) => termLabel(template.term) },
  { key: 'major', header: 'Major' },
  { key: 'semester', header: 'Semester' },
  { key: 'groupNumber', header: 'Group' },
  { key: 'courses', header: 'Courses', render: (template) => template.courses.length },
  {
    key: 'status',
    header: 'Status',
    render: (template) => (
      <StatusChip tone={template.published ? 'success' : 'neutral'}>{template.published ? 'Published' : 'Draft'}</StatusChip>
    ),
  },
  {
    key: 'actions',
    header: 'Actions',
    render: (template) => (
      <div className="row-actions">
        <Link to={`/catalogue/templates/${template._id}/edit`} className="table-link">Edit</Link>
        <Link to={`/catalogue/templates/${template._id}/students`} className="table-link">Students</Link>
      </div>
    ),
  },
];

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
      <div className="page-header">
        <h1>Standard schedule templates</h1>
        <Link to="/catalogue/templates/new" className="btn-primary">+ Create template</Link>
      </div>

      {error && <ErrorState title="Templates unavailable" message={error} />}
      {loading && <LoadingSkeleton lines={5} label="Loading templates" />}
      {!loading && !error && templates.length === 0 && (
        <EmptyState
          title="No templates yet"
          description="Create the first standard schedule template."
          action={<Link to="/catalogue/templates/new" className="btn-primary">Create template</Link>}
        />
      )}

      {templates.length > 0 && (
        <DataTable columns={COLUMNS} rows={templates} getRowKey={(template) => template._id} caption="Standard schedule templates" pageSize={10} />
      )}
    </section>
  );
}
