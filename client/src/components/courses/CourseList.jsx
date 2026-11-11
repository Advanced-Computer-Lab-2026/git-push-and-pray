import { useState } from 'react';
import ConfirmDialog from '../common/ConfirmDialog';
import DataTable from '../common/DataTable';
import Badge from '../common/Badge';
import { EmptyState } from '../common/States';

const badgeVariant = (type) => {
  const t = (type || '').toLowerCase();
  if (t.includes('elect')) return 'elective';
  if (t.includes('huma')) return 'huma';
  return 'core';
};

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

  const columns = [
    { key: 'code', header: 'Code', render: (course) => <strong>{course.code}</strong> },
    { key: 'name', header: 'Course' },
    {
      key: 'courseType',
      header: 'Type',
      render: (course) => <Badge variant={badgeVariant(course.courseType)}>{course.courseType?.toUpperCase() || 'CORE'}</Badge>,
    },
    { key: 'major', header: 'Major', render: (course) => `${course.faculty || 'MET'} (${course.major || 'All'})` },
    { key: 'semester', header: 'Semester', render: (course) => course.recommendedSemester || 1 },
    {
      key: 'hours',
      header: 'Credit hours',
      render: (course) => (
        <>
          {course.creditHours || 4}
          <span className="field-hint"> · {course.lectureHours || 0}L + {course.tutorialHours || 0}T + {course.labHours || 0}Lab</span>
        </>
      ),
    },
    {
      key: 'prerequisites',
      header: 'Prerequisites',
      render: (course) => (course.prerequisites?.length
        ? course.prerequisites.map((p) => (typeof p === 'object' ? p.code : p)).join(', ')
        : 'None'),
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (course) => (
        <div className="row-actions">
          <button type="button" className="btn-secondary btn-sm" onClick={() => onViewDetails(course)}>
            Details
          </button>
          {onEdit && (
            <button type="button" className="btn-secondary btn-sm" onClick={() => onEdit(course)}>
              Edit
            </button>
          )}
          {onDelete && (
            <button
              type="button"
              className="btn-danger btn-sm"
              onClick={() => {
                setDeleteError('');
                setDeleteCandidate({ id: course._id, code: course.code });
              }}
            >
              Delete
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div>
      <div className="section-head">
        <div>
          <h2>Course Catalogue &amp; Electives</h2>
          <p className="field-hint">Showing {courses.length} of {totalCount} total courses.</p>
        </div>
        {onAddNew && (
          <button type="button" className="btn-primary" onClick={onAddNew}>
            + Add New Course
          </button>
        )}
      </div>

      {(!courses || courses.length === 0) ? (
        <EmptyState
          title="No courses match the selected search and filter criteria."
          action={onAddNew && <button type="button" className="btn-primary" onClick={onAddNew}>+ Add Course to Catalogue</button>}
        />
      ) : (
        <DataTable columns={columns} rows={courses} getRowKey={(course) => course._id} caption="Course catalogue" pageSize={15} />
      )}

      {/* Delete confirmation: destructive and irreversible, so a dialog is appropriate */}
      <ConfirmDialog
        isOpen={Boolean(deleteCandidate)}
        onCancel={() => setDeleteCandidate(null)}
        onConfirm={handleConfirmDelete}
        loading={isDeleting}
        title="Delete Course"
        confirmLabel="Delete Permanently"
        message={
          <>
            {deleteError && <span role="alert" className="form-error" style={{ display: 'block', marginBottom: '0.75rem' }}>{deleteError}</span>}
            Are you sure you want to delete course <strong>{deleteCandidate?.code}</strong> from the course catalogue?
            <span className="field-hint" style={{ display: 'block', marginTop: '0.5rem' }}>
              If other courses list this course as a prerequisite, the deletion will be prevented to protect curriculum integrity.
            </span>
          </>
        }
      />
    </div>
  );
}
