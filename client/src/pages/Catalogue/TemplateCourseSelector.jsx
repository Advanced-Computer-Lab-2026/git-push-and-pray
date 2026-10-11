import { useEffect } from 'react';
import { allNumbers, commonNumbers, groupNumberOf, hasType, tutorialFitsLecture } from './templateSlotGroups';

const slotSummary = (slot) => `${slot.day} ${slot.startTime}–${slot.endTime}`;

export default function TemplateCourseSelector({
  offerings,
  selected,
  setSelected,
  groupNumber,
  tutorialNumber,
  setTutorialNumber,
}) {
  const selectedOfferings = offerings.filter((offering) => selected[offering._id]);
  const tutorialOfferings = selectedOfferings.some((offering) => hasType(offering, 'tutorial'))
    ? selectedOfferings
    : offerings;
  const tutorialChoices = commonNumbers(tutorialOfferings, 'tutorial')
    .filter((number) => tutorialFitsLecture(tutorialOfferings, number, groupNumber));
  const hasTutorials = offerings.some((offering) => hasType(offering, 'tutorial'));

  useEffect(() => {
    if (tutorialNumber && !tutorialChoices.includes(groupNumberOf(tutorialNumber))) {
      setTutorialNumber('');
    }
  }, [tutorialChoices, tutorialNumber, setTutorialNumber]);

  const toggleOffering = (offering, checked) => {
    setSelected((current) => {
      const next = { ...current };
      if (checked) {
        const firstLabNumber = allNumbers([offering], 'lab')[0];
        next[offering._id] = { labNumber: firstLabNumber === undefined ? '' : String(firstLabNumber) };
      } else {
        delete next[offering._id];
      }
      return next;
    });
  };

  const updateLabNumber = (offeringId, labNumber) => {
    setSelected((current) => ({
      ...current,
      [offeringId]: { ...current[offeringId], labNumber },
    }));
  };

  return (
    <>
      {hasTutorials && (
        <label className="field">
          Shared tutorial group
          <select
            value={tutorialNumber}
            onChange={(event) => setTutorialNumber(event.target.value)}
            disabled={tutorialChoices.length === 0}
          >
            <option value="">
              {tutorialChoices.length === 0 ? 'No common tutorial groups' : 'Select a tutorial group'}
            </option>
            {tutorialChoices.map((number) => (
              <option key={number} value={number}>Group {number}</option>
            ))}
          </select>
        </label>
      )}

      <div className="course-list">
        {offerings.map((offering) => {
          const isSelected = Boolean(selected[offering._id]);
          const course = offering.course || {};
          const labChoices = allNumbers([offering], 'lab');
          const lectureSlots = (offering.slots || []).filter((slot) =>
            String(slot.componentType ?? slot.type ?? '').toLowerCase() === 'lecture' &&
            groupNumber && String(slot.groupNumber).match(/\d+/)?.[0] === String(groupNumber),
          );

          return (
            <article className={`course-card${isSelected ? ' selected' : ''}`} key={offering._id}>
              <label className="course-toggle">
                <input
                  type="checkbox"
                  checked={isSelected}
                  onChange={(event) => toggleOffering(offering, event.target.checked)}
                />
                <span>{course.code ? `${course.code} — ` : ''}{course.name || 'Unnamed course'}</span>
              </label>

              {isSelected && (
                <div className="slot-grid">
                  {hasType(offering, 'lecture') && (
                    <div>
                      <strong>Lecture group {groupNumber || '—'}</strong>
                      {lectureSlots.map((slot) => <div key={slot._id}>{slotSummary(slot)}</div>)}
                      {lectureSlots.length === 0 && <div className="hint">No lecture sessions for this group.</div>}
                    </div>
                  )}

                  {hasType(offering, 'lab') && (
                    <label className="field">
                      Lab group
                      <select
                        value={selected[offering._id]?.labNumber ?? ''}
                        onChange={(event) => updateLabNumber(offering._id, event.target.value)}
                      >
                        <option value="">Select a lab group</option>
                        {labChoices.map((number) => <option key={number} value={number}>Group {number}</option>)}
                      </select>
                    </label>
                  )}

                  {hasTutorials && hasType(offering, 'tutorial') && (
                    <div>
                      <strong>Tutorial group {tutorialNumber || '—'}</strong>
                      {(offering.slots || [])
                        .filter((slot) =>
                          String(slot.componentType ?? slot.type ?? '').toLowerCase() === 'tutorial' &&
                          tutorialNumber &&
                          String(slot.groupNumber).match(/\d+/)?.[0] === String(tutorialNumber),
                        )
                        .map((slot) => <div key={slot._id}>{slotSummary(slot)}</div>)}
                    </div>
                  )}
                </div>
              )}
            </article>
          );
        })}
      </div>
    </>
  );
}
