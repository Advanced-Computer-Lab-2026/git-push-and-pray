import { useState } from 'react';
import Badge from '../../components/common/Badge';
import ExtraHoursPagination from '../../components/common/ExtraHoursPagination';
import LoadingState from '../../components/common/LoadingState';
import PageHero from '../../components/common/PageHero';
import SuccessToast from '../../components/common/SuccessToast';
import { peerTutorApi } from '../../services/peerTutorService';
import CourseSearch from './CourseSearch';
import { usePagedList } from './peerTutorHooks';
import './PeerTutor.css';

const STATUS_VARIANT = { approved: 'core', pending: 'elective', rejected: 'huma' };

export default function TutorProfilePage() {
  const [course, setCourse] = useState(null);
  const [check, setCheck] = useState(null);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const profiles = usePagedList((page) => peerTutorApi.myTutorProfiles(page));

  const selectCourse = async (picked) => {
    setCourse(picked);
    setCheck(null);
    setError('');
    try {
      setCheck(await peerTutorApi.checkEligibility(picked._id));
    } catch (err) {
      setError(err.message);
    }
  };

  const apply = async () => {
    try {
      await peerTutorApi.applyAsTutor(course._id);
      setToast('Application sent. Your advisor will review it.');
      profiles.refresh(1);
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="page">
      <PageHero title="Tutor Profile" subtitle="Check whether you can tutor a course, then apply. Your advisor approves every tutor." />
      <SuccessToast message={toast} onDismiss={() => setToast('')} />
      <div className="pt-grid">
        <section className="card pt-section">
          <h2>Apply to tutor</h2>
          <CourseSearch id="pt-apply-course" label="Course" search={peerTutorApi.searchAllCourses} onSelect={selectCourse} selectedId={course?._id} />
          {error && <p className="pt-error" role="alert">{error}</p>}
          {check && (
            <div className="pt-section">
              <p><strong>{check.course.code}</strong>: {check.eligible ? 'you are eligible.' : 'you are not eligible yet.'}</p>
              <p className="pt-muted">GPA {check.gpa ?? '—'} · course grade {check.courseGradePoint ?? '—'} (GUC scale, lower is better)</p>
              {check.reasons.length > 0 && <ul className="pt-list">{check.reasons.map((r) => <li key={r}>{r}</li>)}</ul>}
              <button type="button" className="btn-primary" disabled={!check.eligible} onClick={apply}>Apply as tutor</button>
            </div>
          )}
        </section>

        <section className="card pt-section">
          <h2>My applications</h2>
          {profiles.loading ? <LoadingState label="Loading applications" compact /> : (
            <ul className="pt-list">
              {profiles.items.map((p) => (
                <li key={p._id} className="pt-row">
                  <span>{p.course.code} · {p.course.name}</span>
                  <Badge variant={STATUS_VARIANT[p.status]}>{p.status}</Badge>
                  {p.rating && <span className="pt-muted">★ {p.rating}</span>}
                </li>
              ))}
              {profiles.items.length === 0 && <li className="pt-muted">You have not applied yet.</li>}
            </ul>
          )}
          {profiles.error && <p className="pt-error">{profiles.error}</p>}
          <ExtraHoursPagination page={profiles.page} totalPages={profiles.totalPages} onPageChange={profiles.setPage} />
        </section>
      </div>
    </div>
  );
}
