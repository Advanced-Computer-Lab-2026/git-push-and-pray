import { useEffect, useState } from 'react';
import CourseCard from './CourseCard';
import Modal from '../common/Modal';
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
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    setPage(1);
  }, [courses?.length]);

  const safeCourses = Array.isArray(courses) ? courses : [];
  const totalPages = Math.max(1, Math.ceil(safeCourses.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedCourses = safeCourses.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const handleDeletePrompt = (id, code) => {
    setDeleteError('');
    setDeleteCandidate({ id, code });
  };

  const handleConfirmDelete = async () => {
    if (!deleteCandidate) return;
    try {
      setIsDeleting(true);
      setDeleteError('');
      await onDelete(deleteCandidate.id);
      setDeleteCandidate(null);
    } catch (err) {
      setDeleteError(err.response?.data?.message || err.message || 'Failed to delete course.');
    } finally {
      setIsDeleting(false);
    }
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

      {/* Delete Confirmation Modal */}
      {deleteCandidate && (
        <Modal
          isOpen={true}
          onClose={() => setDeleteCandidate(null)}
          title="Delete Course"
          footer={
            <>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setDeleteCandidate(null)}
                disabled={isDeleting}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn-danger"
                onClick={handleConfirmDelete}
                disabled={isDeleting}
              >
                {isDeleting ? 'Deleting...' : 'Delete Permanently'}
              </button>
            </>
          }
        >
          {deleteError && (
            <div style={{ padding: '0.75rem', background: '#fbecef', color: '#c22f4a', borderRadius: '8px', marginBottom: '1rem', fontSize: '0.9rem' }}>
              {deleteError}
            </div>
          )}
          <p style={{ fontSize: '0.95rem', color: 'var(--text-body)', lineHeight: 1.5 }}>
            Are you sure you want to delete course <strong>{deleteCandidate.code}</strong> from the course catalogue?
          </p>
          <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: '0.5rem' }}>
            Note: If other courses list this course as a prerequisite, the deletion will be prevented to protect curriculum integrity.
          </p>
        </Modal>
      )}
    </div>
  );
}
