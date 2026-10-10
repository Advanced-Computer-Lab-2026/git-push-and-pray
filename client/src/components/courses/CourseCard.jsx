import Badge from '../common/Badge';

export default function CourseCard({ course, onViewDetails, onEdit, onDelete }) {
  const getBadgeVariant = (type) => {
    const t = (type || '').toLowerCase();
    if (t.includes('elect')) return 'elective';
    if (t.includes('huma')) return 'huma';
    return 'core';
  };

  return (
    <div className="card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.75rem' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
            <span style={{ fontSize: '1.15rem', fontWeight: 800, color: 'var(--text-primary)', letterSpacing: '-0.01em' }}>
              {course.code}
            </span>
            <Badge variant={getBadgeVariant(course.courseType)}>
              {course.courseType?.toUpperCase() || 'CORE'}
            </Badge>
          </div>
          <h3 style={{ fontSize: '1rem', fontWeight: 600, color: 'var(--text-body)', lineHeight: 1.35 }}>
            {course.name}
          </h3>
        </div>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', margin: '0.5rem 0', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
        <span style={{ background: 'var(--bg-surface-elevated)', padding: '0.2rem 0.5rem', borderRadius: '4px', border: '1px solid var(--border-subtle)' }}>
          🏛 {course.faculty || 'MET'} ({course.major || 'All'})
        </span>
        <span style={{ background: 'var(--bg-surface-elevated)', padding: '0.2rem 0.5rem', borderRadius: '4px', border: '1px solid var(--border-subtle)' }}>
          📅 Semester {course.recommendedSemester || 1}
        </span>
        <span style={{ background: 'var(--bg-surface-elevated)', padding: '0.2rem 0.5rem', borderRadius: '4px', border: '1px solid var(--border-subtle)' }}>
          ⚡ {course.creditHours || 4} Total Hours
        </span>
      </div>

      <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', margin: '0.5rem 0' }}>
        <strong>Weekly Hours:</strong> {course.lectureHours || 0}L + {course.tutorialHours || 0}T + {course.labHours || 0}Lab
      </div>

      {course.prerequisites && course.prerequisites.length > 0 && (
        <div style={{ margin: '0.5rem 0', fontSize: '0.82rem' }}>
          <strong style={{ color: 'var(--text-primary)' }}>Prerequisites: </strong>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem', marginTop: '0.25rem' }}>
            {course.prerequisites.map((p) => (
              <span
                key={p._id || p}
                style={{
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  background: 'var(--primary-glow)',
                  color: 'var(--text-primary)',
                  padding: '0.15rem 0.45rem',
                  borderRadius: '4px',
                  border: '1px solid var(--border-color)',
                }}
              >
                {typeof p === 'object' ? p.code : p}
              </span>
            ))}
          </div>
        </div>
      )}

      <div style={{ marginTop: 'auto', paddingTop: '1rem', borderTop: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <button
          type="button"
          className="btn-secondary btn-sm"
          onClick={() => onViewDetails(course)}
          title="View full course details (Req 19.0)"
        >
          Details
        </button>

        {(onEdit || onDelete) && (
          <div style={{ display: 'flex', gap: '0.4rem' }}>
            {onEdit && (
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={() => onEdit(course)}
                title="Edit Course (Req 20.0)"
              >
                Edit
              </button>
            )}
            {onDelete && (
              <button
                type="button"
                className="btn-danger btn-sm"
                onClick={() => onDelete(course._id, course.code)}
                title="Delete Course (Req 21.0)"
              >
                Delete
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
