import Modal from '../common/Modal';
import Badge from '../common/Badge';

export default function CourseDetailModal({ isOpen, onClose, course, onEdit }) {
  if (!course) return null;

  const getBadgeVariant = (type) => {
    const t = (type || '').toLowerCase();
    if (t.includes('elect')) return 'elective';
    if (t.includes('huma')) return 'huma';
    return 'core';
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`${course.code}: ${course.name}`}
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Close
          </button>
          {onEdit && (
            <button
              type="button"
              className="btn-primary"
              onClick={() => {
                onClose();
                onEdit(course);
              }}
            >
              Edit Course (Req 20.0)
            </button>
          )}
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <Badge variant={getBadgeVariant(course.courseType)}>
            {course.courseType?.toUpperCase() || 'CORE'}
          </Badge>
          <span style={{ fontSize: '0.9rem', color: 'var(--text-muted)' }}>
            Faculty: <strong>{course.faculty || 'MET'}</strong>
          </span>
          <span style={{ fontSize: '0.9rem', color: 'var(--text-muted)' }}>
            Major: <strong>{course.major || 'All'}</strong>
          </span>
          <span style={{ fontSize: '0.9rem', color: 'var(--text-muted)' }}>
            Recommended Semester: <strong>Semester {course.recommendedSemester || 1}</strong>
          </span>
        </div>

        <div style={{ background: 'var(--bg-surface-elevated)', padding: '1rem', borderRadius: '10px', border: '1px solid var(--border-subtle)' }}>
          <h4 style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '0.5rem' }}>
            Academic Hours & Credits
          </h4>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.5rem', textAlign: 'center' }}>
            <div style={{ background: 'var(--bg-surface)', padding: '0.5rem', borderRadius: '6px' }}>
              <div style={{ fontSize: '1.2rem', fontWeight: 800, color: 'var(--primary)' }}>{course.creditHours || 4}</div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Total / Credit Hrs</div>
            </div>
            <div style={{ background: 'var(--bg-surface)', padding: '0.5rem', borderRadius: '6px' }}>
              <div style={{ fontSize: '1.2rem', fontWeight: 800, color: 'var(--text-primary)' }}>{course.lectureHours || 0}</div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Lecture Hrs</div>
            </div>
            <div style={{ background: 'var(--bg-surface)', padding: '0.5rem', borderRadius: '6px' }}>
              <div style={{ fontSize: '1.2rem', fontWeight: 800, color: 'var(--text-primary)' }}>{course.tutorialHours || 0}</div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Tutorial Hrs</div>
            </div>
            <div style={{ background: 'var(--bg-surface)', padding: '0.5rem', borderRadius: '6px' }}>
              <div style={{ fontSize: '1.2rem', fontWeight: 800, color: 'var(--text-primary)' }}>{course.labHours || 0}</div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Lab Hrs</div>
            </div>
          </div>
        </div>

        <div>
          <h4 style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '0.4rem' }}>
            Offering Seasons
          </h4>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            {course.offeringSeasons && course.offeringSeasons.length > 0 ? (
              course.offeringSeasons.map((season) => (
                <span
                  key={season}
                  style={{
                    background: 'var(--bg-surface-elevated)',
                    border: '1px solid var(--border-color)',
                    padding: '0.3rem 0.75rem',
                    borderRadius: '6px',
                    fontSize: '0.85rem',
                    fontWeight: 600,
                    color: 'var(--text-primary)',
                  }}
                >
                  🌤 {season}
                </span>
              ))
            ) : (
              <span style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>None specified</span>
            )}
          </div>
        </div>

        <div>
          <h4 style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '0.4rem' }}>
            Prerequisites Required
          </h4>
          {course.prerequisites && course.prerequisites.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              {course.prerequisites.map((p) => (
                <div
                  key={p._id || p}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    background: 'var(--bg-surface-elevated)',
                    padding: '0.6rem 0.9rem',
                    borderRadius: '8px',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <div>
                    <span style={{ fontWeight: 700, color: 'var(--text-primary)', marginRight: '0.5rem' }}>
                      {typeof p === 'object' ? p.code : p}
                    </span>
                    {typeof p === 'object' && p.name && (
                      <span style={{ color: 'var(--text-body)', fontSize: '0.85rem' }}>{p.name}</span>
                    )}
                  </div>
                  {typeof p === 'object' && p.creditHours && (
                    <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                      {p.creditHours} Credits
                    </span>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>None (No prerequisites required).</p>
          )}
        </div>

        {course.dependentCourses && course.dependentCourses.length > 0 && (
          <div>
            <h4 style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '0.4rem' }}>
              Courses Requiring {course.code} as Prerequisite
            </h4>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
              {course.dependentCourses.map((dep) => (
                <span
                  key={dep._id}
                  style={{
                    background: 'var(--bg-surface-elevated)',
                    border: '1px solid var(--border-subtle)',
                    padding: '0.3rem 0.6rem',
                    borderRadius: '6px',
                    fontSize: '0.82rem',
                    color: 'var(--text-body)',
                  }}
                >
                  {dep.code} - {dep.name} (Sem {dep.recommendedSemester})
                </span>
              ))}
            </div>
          </div>
        )}

        {course.description && (
          <div>
            <h4 style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '0.4rem' }}>
              Course Description
            </h4>
            <p style={{ color: 'var(--text-body)', fontSize: '0.9rem', lineHeight: 1.5 }}>
              {course.description}
            </p>
          </div>
        )}
      </div>
    </Modal>
  );
}
