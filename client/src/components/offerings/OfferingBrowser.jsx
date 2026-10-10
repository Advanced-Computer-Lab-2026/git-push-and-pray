import { useEffect, useState } from 'react';
import Badge from '../common/Badge';
import Modal from '../common/Modal';
import { offeringService } from '../../services/offeringService';
import { termService } from '../../services/termService';
import './offerings.css';

function errorMessage(error, fallback) {
  return error.response?.data?.message || error.message || fallback;
}

function termLabel(term) {
  return `${term.season} ${term.academicYear}`;
}

function slotCounts(slots = []) {
  return {
    lectures: slots.filter((slot) => slot.componentType === 'lecture').length,
    tutorials: slots.filter((slot) => slot.componentType === 'tutorial').length,
    labs: slots.filter((slot) => slot.componentType === 'lab').length,
  };
}

function remainingCapacity(slot) {
  return slot.remainingCapacity ?? Math.max(0, slot.capacity - (slot.assignedStudentsCount || 0));
}

function OfferingDetails({ offering }) {
  const slots = offering.slots || [];

  return (
    <div className="offering-details">
      <section className="offering-detail-section">
        <h3>Offering information</h3>
        <dl className="offering-info-grid">
          <div>
            <dt>Course</dt>
            <dd>{offering.course?.code} — {offering.course?.name}</dd>
          </div>
          <div>
            <dt>Academic term</dt>
            <dd>{offering.term ? termLabel(offering.term) : offering.academicYear}</dd>
          </div>
          <div>
            <dt>Instructors</dt>
            <dd>
              {offering.instructors?.length
                ? offering.instructors.map((instructor) => instructor.fullName).join(', ')
                : 'Not assigned'}
            </dd>
          </div>
          <div>
            <dt>Eligible groups</dt>
            <dd>
              {offering.eligibleGroups?.length
                ? offering.eligibleGroups.join(', ')
                : 'No groups specified'}
            </dd>
          </div>
          <div>
            <dt>Publication</dt>
            <dd>
              <Badge variant={offering.published ? 'active' : 'upcoming'}>
                {offering.published ? 'Published' : 'Draft'}
              </Badge>
            </dd>
          </div>
        </dl>
      </section>

      <section className="offering-detail-section">
        <div className="offering-section-heading">
          <div>
            <h3>Lecture, tutorial & lab groups</h3>
            <p>{slots.length} group{slots.length === 1 ? '' : 's'} configured</p>
          </div>
        </div>

        {slots.length === 0 ? (
          <p className="offering-empty-note">No groups have been added to this offering.</p>
        ) : (
          <div className="offering-slot-list">
            {slots.map((slot) => (
              <article className="offering-slot-card" key={slot._id || `${slot.componentType}-${slot.groupNumber}`}>
                <div className="offering-slot-heading">
                  <div>
                    <span className={`offering-type-badge offering-type-${slot.componentType}`}>
                      {slot.componentType}
                    </span>
                    <strong>Group {slot.groupNumber}</strong>
                  </div>
                  <span className="offering-capacity">
                    {remainingCapacity(slot)} / {slot.capacity} seats available
                  </span>
                </div>
                <dl className="offering-slot-info">
                  <div><dt>Day</dt><dd>{slot.day}</dd></div>
                  <div><dt>Time</dt><dd>{slot.startTime} – {slot.endTime}</dd></div>
                  <div><dt>Room</dt><dd>{slot.location || slot.room || 'Not assigned'}</dd></div>
                  <div><dt>Assigned</dt><dd>{slot.assignedStudentsCount || 0}</dd></div>
                </dl>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export default function OfferingBrowser() {
  const [terms, setTerms] = useState([]);
  const [selectedTermId, setSelectedTermId] = useState('');
  const [offerings, setOfferings] = useState([]);
  const [selectedOffering, setSelectedOffering] = useState(null);
  const [termsLoading, setTermsLoading] = useState(true);
  const [offeringsLoading, setOfferingsLoading] = useState(false);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [termsError, setTermsError] = useState('');
  const [offeringsError, setOfferingsError] = useState('');
  const [detailsError, setDetailsError] = useState('');

  useEffect(() => {
    let isCurrent = true;

    async function loadTerms() {
      try {
        setTermsLoading(true);
        setTermsError('');
        const response = await termService.getTerms();
        if (!isCurrent) return;
        const availableTerms = response.data || [];
        setTerms(availableTerms);
        setSelectedTermId((current) =>
          availableTerms.some((term) => term._id === current)
            ? current
            : availableTerms[0]?._id || '',
        );
      } catch (error) {
        if (isCurrent) setTermsError(errorMessage(error, 'Failed to load academic terms.'));
      } finally {
        if (isCurrent) setTermsLoading(false);
      }
    }

    loadTerms();
    return () => {
      isCurrent = false;
    };
  }, []);

  useEffect(() => {
    let isCurrent = true;

    async function loadOfferings() {
      if (!selectedTermId) {
        setOfferings([]);
        setOfferingsLoading(false);
        return;
      }

      try {
        setOfferingsLoading(true);
        setOfferingsError('');
        setSelectedOffering(null);
        const data = await offeringService.getOfferings({ term: selectedTermId });
        if (isCurrent) setOfferings(data || []);
      } catch (error) {
        if (isCurrent) {
          setOfferingsError(errorMessage(error, 'Failed to load offerings for this term.'));
          setOfferings([]);
        }
      } finally {
        if (isCurrent) setOfferingsLoading(false);
      }
    }

    loadOfferings();
    return () => {
      isCurrent = false;
    };
  }, [selectedTermId]);

  async function viewOffering(offeringId) {
    try {
      setDetailsError('');
      setDetailsLoading(true);
      const offering = await offeringService.getOfferingById(offeringId);
      setSelectedOffering(offering);
    } catch (error) {
      setDetailsError(errorMessage(error, 'Failed to load offering details.'));
    } finally {
      setDetailsLoading(false);
    }
  }

  const selectedTerm = terms.find((term) => term._id === selectedTermId);

  return (
    <section className="offering-browser">
      <header className="offering-browser-header">
        <div>
          <h2>Course Offerings</h2>
          <p>Choose an academic term to view its offerings, publication status, groups, and capacity.</p>
        </div>
        <div className="offering-term-picker">
          <label htmlFor="offering-term">Academic term</label>
          <select
            id="offering-term"
            className="filter-select"
            value={selectedTermId}
            onChange={(event) => setSelectedTermId(event.target.value)}
            disabled={termsLoading || terms.length === 0}
          >
            <option value="">Select a term</option>
            {terms.map((term) => (
              <option key={term._id} value={term._id}>{termLabel(term)}</option>
            ))}
          </select>
        </div>
      </header>

      <div className="offering-requirement-banner">
        <span aria-hidden="true">i</span>
        <p>
          Requirement 23: view offerings for a selected term and inspect all lecture, tutorial,
          and lab groups. Remaining seats are calculated from each group&apos;s capacity and assigned students.
        </p>
      </div>

      {termsError && <div className="offering-alert" role="alert">{termsError}</div>}
      {offeringsError && <div className="offering-alert" role="alert">{offeringsError}</div>}

      <div className="card offering-list-card">
        {termsLoading || offeringsLoading ? (
          <div className="offering-state" role="status">Loading course offerings…</div>
        ) : !terms.length ? (
          <div className="offering-state">
            <span className="offering-empty-icon" aria-hidden="true">▤</span>
            <h3>No academic terms available</h3>
            <p>Create an academic term before viewing term offerings.</p>
          </div>
        ) : !offerings.length ? (
          <div className="offering-state">
            <span className="offering-empty-icon" aria-hidden="true">▤</span>
            <h3>No offerings for {selectedTerm ? termLabel(selectedTerm) : 'this term'}</h3>
            <p>There are no course offerings associated with the selected academic term.</p>
          </div>
        ) : (
          <div className="offering-table-scroll">
            <table className="offering-table">
              <thead>
                <tr>
                  <th scope="col">Course</th>
                  <th scope="col">Instructor(s)</th>
                  <th scope="col">Eligible groups</th>
                  <th scope="col">Teaching groups</th>
                  <th scope="col">Capacity</th>
                  <th scope="col">Status</th>
                  <th scope="col"><span className="visually-hidden">Details</span></th>
                </tr>
              </thead>
              <tbody>
                {offerings.map((offering) => {
                  const slots = offering.slots || [];
                  const counts = slotCounts(slots);
                  const capacity = slots.reduce((total, slot) => total + (slot.capacity || 0), 0);
                  const remaining = slots.reduce((total, slot) => total + remainingCapacity(slot), 0);

                  return (
                    <tr key={offering._id}>
                      <td>
                        <strong>{offering.course?.code || 'Course'}</strong>
                        <span className="offering-cell-secondary">{offering.course?.name || 'Course name unavailable'}</span>
                      </td>
                      <td>
                        {offering.instructors?.length
                          ? offering.instructors.map((instructor) => instructor.fullName).join(', ')
                          : 'Not assigned'}
                      </td>
                      <td>
                        {offering.eligibleGroups?.length
                          ? offering.eligibleGroups.join(', ')
                          : 'Not specified'}
                      </td>
                      <td>{counts.lectures}L · {counts.tutorials}T · {counts.labs}Lab</td>
                      <td>
                        <strong>{remaining}</strong> / {capacity}
                        <span className="offering-cell-secondary">seats available</span>
                      </td>
                      <td>
                        <Badge variant={offering.published ? 'active' : 'upcoming'}>
                          {offering.published ? 'Published' : 'Draft'}
                        </Badge>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn-secondary btn-sm"
                          onClick={() => viewOffering(offering._id)}
                          disabled={detailsLoading}
                        >
                          View details
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {detailsError && <div className="offering-alert" role="alert">{detailsError}</div>}

      <Modal
        isOpen={detailsLoading || Boolean(selectedOffering)}
        onClose={() => {
          if (!detailsLoading) setSelectedOffering(null);
        }}
        title={detailsLoading ? 'Loading offering details' : `${selectedOffering?.course?.code || 'Course offering'} details`}
      >
        {detailsLoading ? (
          <div className="offering-state" role="status">Loading offering details…</div>
        ) : selectedOffering ? (
          <OfferingDetails offering={selectedOffering} />
        ) : null}
      </Modal>
    </section>
  );
}
