import { useState, useEffect } from 'react';
import Modal from '../common/Modal';

export default function CourseModal({ isOpen, onClose, onSave, courseToEdit, allCourses = [] }) {
  const [formData, setFormData] = useState({
    code: '',
    name: '',
    creditHours: 4,
    lectureHours: 2,
    tutorialHours: 2,
    labHours: 0,
    courseType: 'core',
    faculty: 'MET',
    major: 'All',
    recommendedSemester: 1,
    offeringSeasons: ['Winter', 'Spring'],
    prerequisites: [],
    description: '',
  });

  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (courseToEdit) {
      setFormData({
        code: courseToEdit.code || '',
        name: courseToEdit.name || '',
        creditHours: courseToEdit.creditHours || 4,
        lectureHours: courseToEdit.lectureHours || 2,
        tutorialHours: courseToEdit.tutorialHours || 2,
        labHours: courseToEdit.labHours || 0,
        courseType: courseToEdit.courseType || 'core',
        faculty: courseToEdit.faculty || 'MET',
        major: courseToEdit.major || 'All',
        recommendedSemester: courseToEdit.recommendedSemester || 1,
        offeringSeasons: courseToEdit.offeringSeasons || ['Winter', 'Spring'],
        prerequisites: (courseToEdit.prerequisites || []).map((p) => (typeof p === 'object' ? p._id : p)),
        description: courseToEdit.description || '',
      });
    } else {
      setFormData({
        code: '',
        name: '',
        creditHours: 4,
        lectureHours: 2,
        tutorialHours: 2,
        labHours: 0,
        courseType: 'core',
        faculty: 'MET',
        major: 'All',
        recommendedSemester: 1,
        offeringSeasons: ['Winter', 'Spring'],
        prerequisites: [],
        description: '',
      });
    }
    setError('');
  }, [courseToEdit, isOpen]);

  const handleInputChange = (field, value) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const handleSeasonToggle = (season) => {
    setFormData((prev) => {
      const exists = prev.offeringSeasons.includes(season);
      const updated = exists
        ? prev.offeringSeasons.filter((s) => s !== season)
        : [...prev.offeringSeasons, season];
      return { ...prev, offeringSeasons: updated };
    });
  };

  const handlePrerequisiteToggle = (prereqId) => {
    setFormData((prev) => {
      const exists = prev.prerequisites.includes(prereqId);
      const updated = exists
        ? prev.prerequisites.filter((id) => id !== prereqId)
        : [...prev.prerequisites, prereqId];
      return { ...prev, prerequisites: updated };
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!formData.code || !formData.name) {
      setError('Course Code and Name are required.');
      return;
    }

    if (formData.offeringSeasons.length === 0) {
      setError('Please select at least one offering season.');
      return;
    }

    try {
      setIsSubmitting(true);
      await onSave(formData);
      onClose();
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Failed to save course.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Candidates for prerequisites (cannot be the current course being edited)
  const availablePrereqs = allCourses.filter((c) => !courseToEdit || c._id !== courseToEdit._id);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={courseToEdit ? 'Edit Course in Catalogue (Req 20.0)' : 'Create Course in Catalogue (Req 18.0)'}
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </button>
          <button type="button" className="btn-primary" onClick={handleSubmit} disabled={isSubmitting}>
            {isSubmitting ? 'Saving...' : courseToEdit ? 'Save Changes' : 'Create Course'}
          </button>
        </>
      }
    >
      <form onSubmit={handleSubmit}>
        {error && (
          <div role="alert" className="alert-inline">
            {error}
          </div>
        )}

        <div className="form-row">
          <div className="form-group">
            <label>Course Code *</label>
            <input
              type="text"
              className="form-control"
              placeholder="e.g. CSEN 102"
              value={formData.code}
              onChange={(e) => handleInputChange('code', e.target.value.toUpperCase())}
              required
            />
          </div>

          <div className="form-group">
            <label>Course Name / Title *</label>
            <input
              type="text"
              className="form-control"
              placeholder="e.g. Introduction to Computer Science"
              value={formData.name}
              onChange={(e) => handleInputChange('name', e.target.value)}
              required
            />
          </div>
        </div>

        <div className="form-row-3">
          <div className="form-group">
            <label>Course Type *</label>
            <select
              className="form-control"
              value={formData.courseType}
              onChange={(e) => handleInputChange('courseType', e.target.value)}
            >
              <option value="core">Core</option>
              <option value="elective">Elective</option>
              <option value="huma">Humanities (Huma)</option>
            </select>
          </div>

          <div className="form-group">
            <label>Faculty</label>
            <input
              type="text"
              className="form-control"
              placeholder="e.g. MET"
              value={formData.faculty}
              onChange={(e) => handleInputChange('faculty', e.target.value)}
            />
          </div>

          <div className="form-group">
            <label>Major</label>
            <select
              className="form-control"
              value={formData.major}
              onChange={(e) => handleInputChange('major', e.target.value)}
            >
              <option value="All">All Majors</option>
              <option value="CS">CS (Computer Science)</option>
              <option value="DMET">DMET (Digital Media)</option>
            </select>
          </div>
        </div>

        <div className="form-row-3">
          <div className="form-group">
            <label>Recommended Sem.</label>
            <select
              className="form-control"
              value={formData.recommendedSemester}
              onChange={(e) => handleInputChange('recommendedSemester', Number(e.target.value))}
            >
              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((sem) => (
                <option key={sem} value={sem}>
                  Semester {sem}
                </option>
              ))}
            </select>
          </div>

          <div className="form-group">
            <label>Credit Hours / Total</label>
            <input
              type="number"
              className="form-control"
              min="1"
              max="12"
              value={formData.creditHours}
              onChange={(e) => handleInputChange('creditHours', Number(e.target.value))}
              required
            />
          </div>

          <div className="form-group">
            <label>Lecture Hours</label>
            <input
              type="number"
              className="form-control"
              min="0"
              value={formData.lectureHours}
              onChange={(e) => handleInputChange('lectureHours', Number(e.target.value))}
            />
          </div>
        </div>

        <div className="form-row">
          <div className="form-group">
            <label>Tutorial Hours</label>
            <input
              type="number"
              className="form-control"
              min="0"
              value={formData.tutorialHours}
              onChange={(e) => handleInputChange('tutorialHours', Number(e.target.value))}
            />
          </div>

          <div className="form-group">
            <label>Lab Hours</label>
            <input
              type="number"
              className="form-control"
              min="0"
              value={formData.labHours}
              onChange={(e) => handleInputChange('labHours', Number(e.target.value))}
            />
          </div>
        </div>

        <div className="form-group">
          <label>Offering Seasons *</label>
          <div className="check-list">
            {['Winter', 'Spring', 'Summer'].map((season) => (
              <label key={season} className="check-pill">
                <input
                  type="checkbox"
                  checked={formData.offeringSeasons.includes(season)}
                  onChange={() => handleSeasonToggle(season)}
                />
                {season}
              </label>
            ))}
          </div>
        </div>

        <div className="form-group">
          <label>Prerequisites (Multi-select)</label>
          <div className="prereq-picker">
            {availablePrereqs.map((c) => {
              const checked = formData.prerequisites.includes(c._id);
              return (
                <label key={c._id} className={`prereq-option${checked ? ' is-checked' : ''}`}>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => handlePrerequisiteToggle(c._id)}
                  />
                  <span>
                    <strong>{c.code}</strong> (Sem {c.recommendedSemester})
                  </span>
                </label>
              );
            })}
          </div>
        </div>

        <div className="form-group">
          <label>Description / Notes</label>
          <textarea
            className="form-control"
            rows="2"
            placeholder="Brief overview of course topics or advising requirements..."
            value={formData.description}
            onChange={(e) => handleInputChange('description', e.target.value)}
          />
        </div>
      </form>
    </Modal>
  );
}
