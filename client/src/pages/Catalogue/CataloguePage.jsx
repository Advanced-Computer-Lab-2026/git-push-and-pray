import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { offeringService } from '../../services/offeringService';
import './catalogue.css';

export default function CataloguePage() {
  const [offerings, setOfferings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const fetchOfferings = async () => {
    try {
      setLoading(true);
      const data = await offeringService.getOfferings();
      setOfferings(data || []);
    } catch (err) {
      setErrorMessage(
        err.response?.data?.message || 'Failed to load course offerings from server.',
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOfferings();
  }, []);

  // Filtered offerings
  const filteredOfferings = offerings.filter((offering) => {
    const courseMatch =
      offering.course?.code?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      offering.course?.name?.toLowerCase().includes(searchTerm.toLowerCase());

    const statusMatch =
      statusFilter === 'all'
        ? true
        : statusFilter === 'published'
          ? offering.published === true
          : offering.published === false;

    return courseMatch && statusMatch;
  });

  return (
    <div className="catalogue-container">
      {/* Top Header */}
      <div className="catalogue-header">
        <div>
          <h1>Academic Catalogue & Course Offerings</h1>
          <p>
            Manage catalogue courses, term offerings, eligible groups, and scheduled lecture,
            tutorial, and lab slots.
          </p>
        </div>
        <div>
          <Link to="/catalogue/offerings/new" className="btn-primary">
            + Create Course Offering
          </Link>
        </div>
      </div>

      {/* Curriculum Banner */}
      <div className="curriculum-banner">
        <div className="curriculum-banner-icon">ℹ️</div>
        <div className="curriculum-banner-content">
          <h4>Requirement 22 Course Offerings</h4>
          <p>
            A course offering links a catalogue course to an academic term with assigned instructors,
            eligible groups, and lecture/tutorial/lab slots. Only published offerings can be
            scheduled. (2 hours = 1 slot).
          </p>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div
        className="form-card"
        style={{
          padding: '1rem 1.25rem',
          display: 'flex',
          gap: '1rem',
          alignItems: 'center',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
        }}
      >
        <div style={{ display: 'flex', gap: '0.75rem', flex: 1, minWidth: '260px' }}>
          <input
            type="text"
            className="form-control"
            placeholder="Search by course code or title..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            style={{ width: '100%', maxWidth: '360px' }}
          />
        </div>

        <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
          <label style={{ fontSize: '0.85rem', fontWeight: 600, color: '#475569' }}>
            Status:
          </label>
          <select
            className="form-control"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            style={{ width: '150px' }}
          >
            <option value="all">All Statuses</option>
            <option value="published">Published</option>
            <option value="draft">Draft</option>
          </select>
        </div>
      </div>

      {/* Feedback Messages */}
      {errorMessage && <div className="alert-box alert-error">⚠️ {errorMessage}</div>}

      {/* Offerings Table Card */}
      <div className="form-card" style={{ padding: '0' }}>
        {loading ? (
          <div className="empty-state">
            <p>Loading course offerings from database...</p>
          </div>
        ) : filteredOfferings.length === 0 ? (
          <div className="empty-state">
            <div className="empty-state-icon">📚</div>
            <h3>No course offerings found</h3>
            <p>
              {offerings.length === 0
                ? 'Get started by creating your first course offering for this term.'
                : 'No course offerings match your filter criteria.'}
            </p>
            <div style={{ marginTop: '1rem' }}>
              <Link to="/catalogue/offerings/new" className="btn-primary">
                + Create Course Offering
              </Link>
            </div>
          </div>
        ) : (
          <div className="table-responsive">
            <table className="offerings-table">
              <thead>
                <tr>
                  <th>Course Code & Title</th>
                  <th>Academic Term</th>
                  <th>Eligible Groups</th>
                  <th>Slots Configured</th>
                  <th>Total Capacity</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {filteredOfferings.map((offering) => {
                  const slots = offering.slots || [];
                  const lecCount = slots.filter((s) => s.componentType === 'lecture').length;
                  const tutCount = slots.filter((s) => s.componentType === 'tutorial').length;
                  const labCount = slots.filter((s) => s.componentType === 'lab').length;
                  const totalCap = slots.reduce((acc, s) => acc + (s.capacity || 0), 0);
                  const totalRemaining = slots.reduce(
                    (acc, s) => acc + (s.remainingCapacity ?? Math.max(0, (s.capacity || 0) - (s.assignedStudentsCount || 0))),
                    0,
                  );

                  return (
                    <tr key={offering._id}>
                      <td>
                        <strong>{offering.course?.code || 'N/A'}</strong>
                        <div style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>
                          {offering.course?.name} ({offering.course?.creditHours} hrs)
                        </div>
                      </td>
                      <td>
                        {offering.term?.season} {offering.term?.academicYear || offering.academicYear}
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: '0.25rem', flexWrap: 'wrap' }}>
                          {offering.eligibleGroups && offering.eligibleGroups.length > 0 ? (
                            offering.eligibleGroups.map((grp) => (
                              <span key={grp} className="chip" style={{ fontSize: '0.75rem', padding: '0.15rem 0.45rem' }}>
                                {grp}
                              </span>
                            ))
                          ) : (
                            <span style={{ color: 'var(--muted)', fontSize: '0.8rem' }}>None</span>
                          )}
                        </div>
                      </td>
                      <td>
                        <span style={{ fontWeight: 600 }}>{slots.length} slots</span>
                        <div style={{ fontSize: '0.78rem', color: '#64748b' }}>
                          {lecCount}L • {tutCount}T • {labCount}Lab
                        </div>
                      </td>
                      <td>
                        <span>{totalCap} seats</span>
                        <div style={{ fontSize: '0.78rem', color: '#166534', fontWeight: 600 }}>
                          {totalRemaining} available
                        </div>
                      </td>
                      <td>
                        {offering.published ? (
                          <span className="status-pill status-published">Published</span>
                        ) : (
                          <span className="status-pill status-draft">Draft</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
