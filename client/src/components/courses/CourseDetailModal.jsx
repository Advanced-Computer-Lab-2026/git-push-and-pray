import Modal from '../common/Modal';
import Badge from '../common/Badge';

const getBadgeVariant = (type) => {
  const t = (type || '').toLowerCase();
  if (t.includes('elect')) return 'elective';
  if (t.includes('huma')) return 'huma';
  return 'core';
};

// Course details open in a right-hand drawer (same dialog semantics as Modal), not a centred popup.
export default function CourseDetailModal({ isOpen, onClose, course, onEdit }) {
  if (!course) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`${course.code}: ${course.name}`}
      variant="side"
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
              Edit Course
            </button>
          )}
        </>
      }
    >
      <div className="course-detail">
        <p className="chip-row">
          <Badge variant={getBadgeVariant(course.courseType)}>{course.courseType?.toUpperCase() || 'CORE'}</Badge>
          <span className="muted">Faculty: <strong>{course.faculty || 'MET'}</strong></span>
          <span className="muted">Major: <strong>{course.major || 'All'}</strong></span>
          <span className="muted">Recommended: <strong>Semester {course.recommendedSemester || 1}</strong></span>
        </p>

        <section>
          <h3>Academic hours &amp; credits</h3>
          <dl className="hours-row">
            <div><dd>{course.creditHours || 4}</dd><dt>Credit hrs</dt></div>
            <div><dd>{course.lectureHours || 0}</dd><dt>Lecture</dt></div>
            <div><dd>{course.tutorialHours || 0}</dd><dt>Tutorial</dt></div>
            <div><dd>{course.labHours || 0}</dd><dt>Lab</dt></div>
          </dl>
        </section>

        <section>
          <h3>Offering seasons</h3>
          {course.offeringSeasons && course.offeringSeasons.length > 0 ? (
            <p className="chip-row">
              {course.offeringSeasons.map((season) => (
                <span key={season} className="badge badge-neutral">{season}</span>
              ))}
            </p>
          ) : (
            <p className="muted">None specified</p>
          )}
        </section>

        <section>
          <h3>Prerequisites required</h3>
          {course.prerequisites && course.prerequisites.length > 0 ? (
            <ul className="plain-list">
              {course.prerequisites.map((p) => (
                <li key={p._id || p}>
                  <span>
                    <strong>{typeof p === 'object' ? p.code : p}</strong>
                    {typeof p === 'object' && p.name && <span className="muted"> {p.name}</span>}
                  </span>
                  {typeof p === 'object' && p.creditHours && <span className="muted">{p.creditHours} credits</span>}
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">None (no prerequisites required).</p>
          )}
        </section>

        {course.dependentCourses && course.dependentCourses.length > 0 && (
          <section>
            <h3>Courses requiring {course.code} as prerequisite</h3>
            <p className="chip-row">
              {course.dependentCourses.map((dep) => (
                <span key={dep._id} className="badge badge-neutral">
                  {dep.code} - {dep.name} (Sem {dep.recommendedSemester})
                </span>
              ))}
            </p>
          </section>
        )}

        {course.description && (
          <section>
            <h3>Course description</h3>
            <p>{course.description}</p>
          </section>
        )}
      </div>
    </Modal>
  );
}
