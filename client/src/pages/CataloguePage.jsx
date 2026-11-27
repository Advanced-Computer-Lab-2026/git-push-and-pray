import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';
import { courseService } from '../services/courseService';
import { termService } from '../services/termService';
import CourseFilters from '../components/courses/CourseFilters';
import CourseList from '../components/courses/CourseList';
import CourseModal from '../components/courses/CourseModal';
import CourseDetailModal from '../components/courses/CourseDetailModal';
import TermList from '../components/terms/TermList';
import TermModal from '../components/terms/TermModal';
import OfferingManagement from '../components/offerings/OfferingManagement';
import PageHero from '../components/common/PageHero';
import LoadingState from '../components/common/LoadingState';
import DeleteConfirmation from '../components/common/DeleteConfirmation';

export default function CataloguePage() {
  const { user } = useAuth();
  // Reqs 16-27: only Administrators change the catalogue, terms and offerings; others read them.
  const canManageCourses = user?.role === 'administrator';
  const [activeTab, setActiveTab] = useState('courses'); // 'courses' | 'terms' | 'offerings'

  // Courses state
  const [courses, setCourses] = useState([]);
  const [allCourses, setAllCourses] = useState([]);
  const [coursesLoading, setCoursesLoading] = useState(true);
  const [coursesError, setCoursesError] = useState('');
  const [filters, setFilters] = useState({
    search: '',
    courseType: 'all',
    major: 'all',
    semester: 'all',
    season: 'all',
  });

  const [selectedCourseForDetail, setSelectedCourseForDetail] = useState(null);
  const [courseToEdit, setCourseToEdit] = useState(null);
  const [isCourseModalOpen, setIsCourseModalOpen] = useState(false);

  // Terms state
  const [terms, setTerms] = useState([]);
  const [termsLoading, setTermsLoading] = useState(true);
  const [termsError, setTermsError] = useState('');
  const [termMailWarning, setTermMailWarning] = useState(false);
  const [termToEdit, setTermToEdit] = useState(null);
  const [termToDelete, setTermToDelete] = useState(null);
  const [isTermModalOpen, setIsTermModalOpen] = useState(false);

  // Fetch courses
  const fetchCourses = useCallback(async () => {
    try {
      setCoursesLoading(true);
      setCoursesError('');
      const response = await courseService.getCourses(filters);
      setCourses(response.data || []);

      // If we don't have all courses cached for prerequisites dropdown, fetch unfiltered
      if (allCourses.length === 0 || Object.values(filters).some((v) => v && v !== 'all')) {
        const allRes = await courseService.getCourses({});
        setAllCourses(allRes.data || []);
      }
    } catch (err) {
      setCoursesError(err.response?.data?.message || err.message || 'Failed to load courses.');
    } finally {
      setCoursesLoading(false);
    }
  }, [filters, allCourses.length]);

  // Fetch terms
  const fetchTerms = useCallback(async () => {
    try {
      setTermsLoading(true);
      setTermsError('');
      const response = await termService.getTerms();
      setTerms(response.data || []);
    } catch (err) {
      setTermsError(err.response?.data?.message || err.message || 'Failed to load terms.');
    } finally {
      setTermsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCourses();
  }, [fetchCourses]);

  useEffect(() => {
    fetchTerms();
  }, [fetchTerms]);

  // Filter handlers
  const handleFilterChange = (key, value) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
  };

  const handleResetFilters = () => {
    setFilters({
      search: '',
      courseType: 'all',
      major: 'all',
      semester: 'all',
      season: 'all',
    });
  };

  // Course actions (Req 18.0, 19.0, 20.0, 21.0)
  const handleCreateOrUpdateCourse = async (courseData) => {
    if (courseToEdit) {
      await courseService.updateCourse(courseToEdit._id, courseData);
    } else {
      await courseService.createCourse(courseData);
    }
    await fetchCourses();
    const allRes = await courseService.getCourses({});
    setAllCourses(allRes.data || []);
  };

  const handleDeleteCourse = async (courseId) => {
    await courseService.deleteCourse(courseId);
    await fetchCourses();
    const allRes = await courseService.getCourses({});
    setAllCourses(allRes.data || []);
  };

  const handleOpenEditCourse = (course) => {
    setCourseToEdit(course);
    setIsCourseModalOpen(true);
  };

  const handleOpenAddCourse = () => {
    setCourseToEdit(null);
    setIsCourseModalOpen(true);
  };

  const handleViewCourseDetails = async (course) => {
    try {
      const res = await courseService.getCourseById(course._id);
      setSelectedCourseForDetail(res.data);
    } catch {
      setSelectedCourseForDetail(course);
    }
  };

  // Term actions (Req 16.0, 17.0)
  const handleCreateOrUpdateTerm = async (termData) => {
    const response = termToEdit
      ? await termService.updateTerm(termToEdit._id, termData)
      : await termService.createTerm(termData);
    setTermMailWarning(response.mailWarning === true);
    await fetchTerms();
  };

  const handleDeleteTerm = async () => {
    await termService.deleteTerm(termToDelete._id);
    await fetchTerms();
  };

  const handleOpenEditTerm = (term) => {
    setTermToEdit(term);
    setIsTermModalOpen(true);
  };

  const handleOpenAddTerm = () => {
    setTermToEdit(null);
    setIsTermModalOpen(true);
  };

  return (
    <div>
      {/* Page Header */}
      <PageHero
        title="Curriculum & Terms Management"
      />

      {/* Tabs */}
      <div className="tab-bar">
        <button
          type="button"
          className={`tab-btn ${activeTab === 'courses' ? 'active' : ''}`}
          onClick={() => setActiveTab('courses')}
        >
          Course Catalogue ({allCourses.length || courses.length})
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'terms' ? 'active' : ''}`}
          onClick={() => setActiveTab('terms')}
        >
          Academic Terms & Deadlines ({terms.length})
        </button>
        {canManageCourses && (
          <button
            type="button"
            className={`tab-btn ${activeTab === 'offerings' ? 'active' : ''}`}
            onClick={() => setActiveTab('offerings')}
          >
            Course Offerings
          </button>
        )}
      </div>

      {/* Tab 1: Course Catalogue */}
      {activeTab === 'courses' && (
        <div>
          <CourseFilters
            filters={filters}
            onFilterChange={handleFilterChange}
            onReset={handleResetFilters}
          />

          {coursesError && (
            <div
              style={{
                padding: '1rem',
                background: '#fbecef',
                color: '#c22f4a',
                borderRadius: '10px',
                marginBottom: '1.5rem',
              }}
            >
              {coursesError}
            </div>
          )}

          {coursesLoading ? (
            <LoadingState label="Loading course catalogue" />
          ) : (
            <CourseList
              courses={courses}
              totalCount={allCourses.length || courses.length}
              onViewDetails={handleViewCourseDetails}
              onEdit={canManageCourses ? handleOpenEditCourse : undefined}
              onDelete={canManageCourses ? handleDeleteCourse : undefined}
              onAddNew={canManageCourses ? handleOpenAddCourse : undefined}
            />
          )}
        </div>
      )}

      {/* Tab 2: Academic Terms */}
      {activeTab === 'terms' && (
        <div>
          {termMailWarning && (
            <p className="alert-box alert-error" role="alert">
              The term was saved, but some probation warning emails could not be delivered. Contact support about email delivery.
            </p>
          )}
          {termsError && (
            <div
              style={{
                padding: '1rem',
                background: '#fbecef',
                color: '#c22f4a',
                borderRadius: '10px',
                marginBottom: '1.5rem',
              }}
            >
              {termsError}
            </div>
          )}

          {termsLoading ? (
            <LoadingState label="Loading academic terms" />
          ) : (
            <TermList
              terms={terms}
              onEdit={canManageCourses ? handleOpenEditTerm : undefined}
              onDelete={canManageCourses ? setTermToDelete : undefined}
              onAddNew={canManageCourses ? handleOpenAddTerm : undefined}
            />
          )}
        </div>
      )}

      {activeTab === 'offerings' && canManageCourses && (
        <OfferingManagement terms={terms} termsLoading={termsLoading} />
      )}

      {/* Modals */}
      <CourseModal
        isOpen={isCourseModalOpen}
        onClose={() => setIsCourseModalOpen(false)}
        onSave={handleCreateOrUpdateCourse}
        courseToEdit={courseToEdit}
        allCourses={allCourses}
      />

      <CourseDetailModal
        isOpen={Boolean(selectedCourseForDetail)}
        onClose={() => setSelectedCourseForDetail(null)}
        course={selectedCourseForDetail}
        onEdit={canManageCourses ? handleOpenEditCourse : undefined}
      />

      <TermModal
        isOpen={isTermModalOpen}
        onClose={() => setIsTermModalOpen(false)}
        onSave={handleCreateOrUpdateTerm}
        termToEdit={termToEdit}
      />
      {termToDelete && (
        <DeleteConfirmation title="Delete academic term" confirmLabel="Delete term"
          onCancel={() => setTermToDelete(null)} onConfirm={handleDeleteTerm}>
          Delete <strong>{termToDelete.season} {termToDelete.academicYear}</strong> from the academic calendar?
        </DeleteConfirmation>
      )}
    </div>
  );
}
