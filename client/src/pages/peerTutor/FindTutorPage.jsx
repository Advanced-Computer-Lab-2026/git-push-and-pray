import { useState } from 'react';
import ExtraHoursPagination from '../../components/common/ExtraHoursPagination';
import LoadingState from '../../components/common/LoadingState';
import PageHero from '../../components/common/PageHero';
import SuccessToast from '../../components/common/SuccessToast';
import { peerTutorApi } from '../../services/peerTutorService';
import CourseSearch from './CourseSearch';
import { usePagedList } from './peerTutorHooks';
import './PeerTutor.css';

const noTutors = async () => ({ items: [], pagination: { totalPages: 1 } });

export default function FindTutorPage() {
  const [course, setCourse] = useState(null);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const tutors = usePagedList((page) => (course ? peerTutorApi.courseTutors(course._id, page) : noTutors()), [course?._id]);

  const request = async (tutorId) => {
    setError('');
    try {
      await peerTutorApi.requestPairing(tutorId, course._id);
      setToast('Request sent. Your advisor will approve the pairing.');
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="page">
      <PageHero title="Find a Tutor" subtitle="Pick a course to see approved peer tutors. Tutors see only the topics you need help with, never your grades." />
      <SuccessToast message={toast} onDismiss={() => setToast('')} />
      <section className="card pt-section">
        <CourseSearch id="pt-find-course" label="Course" search={peerTutorApi.searchCourses} onSelect={setCourse} selectedId={course?._id} />
        {error && <p className="pt-error" role="alert">{error}</p>}
        {course && (tutors.loading ? <LoadingState label="Loading tutors" compact /> : (
          <div className="pt-table-wrap">
            <table className="pt-table">
              <thead><tr><th>Tutor</th><th>Rating</th><th aria-label="Actions" /></tr></thead>
              <tbody>
                {tutors.items.map((t) => (
                  <tr key={t._id}>
                    <td>{t.tutor.fullName}</td>
                    <td>{t.rating ? `★ ${t.rating}` : 'New'}</td>
                    <td><button type="button" className="btn-primary btn-sm" onClick={() => request(t.tutor._id)}>Request tutor</button></td>
                  </tr>
                ))}
                {tutors.items.length === 0 && <tr><td colSpan={3} className="pt-muted">No tutors for this course yet.</td></tr>}
              </tbody>
            </table>
          </div>
        ))}
        {tutors.error && <p className="pt-error">{tutors.error}</p>}
        {course && <ExtraHoursPagination page={tutors.page} totalPages={tutors.totalPages} onPageChange={tutors.setPage} />}
      </section>
    </div>
  );
}
