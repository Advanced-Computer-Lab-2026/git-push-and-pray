import { useEffect, useState } from 'react';
import CourseCard from './CourseCard';
import DeleteConfirmation from '../common/DeleteConfirmation';
import ExtraHoursPagination from '../common/ExtraHoursPagination';

const PAGE_SIZE = 12;

export default function CourseList({
  courses,
  onViewDetails,
  onEdit,
  onDelete,
  onAddNew,
  totalCount,
}) {
  const [deleteCandidate, setDeleteCandidate] = useState(null);
  const [page, setPage] = useState(1);

  useEffect(() => {
    setPage(1);
  }, [courses?.length]);

  const safeCourses = Array.isArray(courses) ? courses : [];
  const totalPages = Math.max(1, Math.ceil(safeCourses.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedCourses = safeCourses.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const handleDeletePrompt = (id, code) => {
    setDeleteCandidate({ id, code });
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.75rem' }}>
        <div>
          <h2 style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--text-primary)' }}>
            Course Catalogue & Electives
          </h2>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>
            Showing {courses.length} of {totalCount} total courses.
          </p>
        </div>
        {onAddNew && (
          <button type="button" className="btn-primary" onClick={onAddNew}>
            + Add New Course
          </button>
        )}
      </div>

      {(!courses || courses.length === 0) ? (
        <div className="card" style={{ textAlign: 'center', padding: '3rem 1.5rem' }}>
          <p style={{ color: 'var(--text-muted)', fontSize: '1.05rem', marginBottom: '1rem' }}>
            No courses match the selected search and filter criteria.
          </p>
          {onAddNew && (
            <button type="button" className="btn-primary" style={{ margin: '0 auto' }} onClick={onAddNew}>
              + Add Course to Catalogue
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="cards-grid">
            {pagedCourses.map((course) => (
              <CourseCard
                key={course._id}
                course={course}
                onViewDetails={onViewDetails}
                onEdit={onEdit}
                onDelete={handleDeletePrompt}
              />
            ))}
          </div>
          <ExtraHoursPagination
            page={safePage}
            totalPages={totalPages}
            onPageChange={setPage}
            variant="card"
          />
        </>
      )}

      {deleteCandidate && (
        <DeleteConfirmation title="Delete course" confirmLabel="Delete permanently"
          onCancel={() => setDeleteCandidate(null)} onConfirm={() => onDelete(deleteCandidate.id)}
          detail="Courses used as prerequisites cannot be deleted.">
          Remove <strong>{deleteCandidate.code}</strong> from the course catalogue?
        </DeleteConfirmation>
      )}
    </div>
  );
}
