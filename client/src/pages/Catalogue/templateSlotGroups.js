const slotTypeOf = (slot) => String(slot?.componentType ?? slot?.type ?? '').toLowerCase();

export function groupNumberOf(value) {
  const match = String(value ?? '').match(/\d+/);
  return match ? Number(match[0]) : null;
}

export function hasType(offering, type) {
  return (offering?.slots || []).some((slot) => slotTypeOf(slot) === type);
}

export function allNumbers(offerings, type) {
  return [...new Set(
    (offerings || []).flatMap((offering) => (offering.slots || [])
      .filter((slot) => slotTypeOf(slot) === type)
      .map((slot) => groupNumberOf(slot.groupNumber))
      .filter((number) => number !== null)),
  )].sort((first, second) => first - second);
}

export function commonNumbers(offerings, type) {
  const offeringsWithType = (offerings || []).filter((offering) => hasType(offering, type));
  if (offeringsWithType.length === 0) return [];

  const [first, ...rest] = offeringsWithType;
  return allNumbers([first], type).filter((number) =>
    rest.every((offering) => allNumbers([offering], type).includes(number)),
  );
}

export function lectureGroupForTutorial(offering, tutorialNumber) {
  const lectures = allNumbers([offering], 'lecture');
  const tutorials = allNumbers([offering], 'tutorial');
  if (lectures.length < 2 || tutorials.length < lectures.length) return null;
  const index = tutorials.indexOf(Number(tutorialNumber));
  if (index < 0) return null;
  const perLecture = Math.ceil(tutorials.length / lectures.length);
  return lectures[Math.min(Math.floor(index / perLecture), lectures.length - 1)];
}

export function tutorialFitsLecture(offerings, tutorialNumber, lectureNumber) {
  if (!lectureNumber) return true;
  return (offerings || [])
    .filter((offering) => hasType(offering, 'tutorial'))
    .every((offering) => {
      const owner = lectureGroupForTutorial(offering, tutorialNumber);
      return owner === null || owner === Number(lectureNumber);
    });
}

function selectedLabNumber(selection) {
  if (selection && typeof selection === 'object') return selection.labNumber;
  return selection;
}

export function buildTemplateCourses(offerings, selected, lectureNumber, tutorialNumber) {
  return (offerings || [])
    .filter((offering) => selected?.[offering._id])
    .map((offering) => {
      const selection = selected[offering._id];
      const slots = (offering.slots || []).filter((slot) => {
        const type = slotTypeOf(slot);
        const groupNumber = type === 'lecture'
          ? lectureNumber
          : type === 'tutorial'
            ? tutorialNumber
            : type === 'lab'
              ? selectedLabNumber(selection)
              : null;

        return groupNumber !== null && groupNumber !== '' &&
          groupNumberOf(slot.groupNumber) === groupNumberOf(groupNumber);
      });

      return { offering: offering._id, slots: slots.map((slot) => slot._id) };
    });
}

export function readTemplateSelection(courses) {
  const selected = {};
  let tutorialNumber = '';

  for (const course of courses || []) {
    const offering = course.offering;
    if (!offering || typeof offering !== 'object' || !offering._id) continue;

    const selectedSlotIds = new Set((course.slots || []).map((slot) => String(slot?._id ?? slot)));
    const selectedSlots = (offering.slots || []).filter((slot) => selectedSlotIds.has(String(slot._id)));
    if (selectedSlots.length === 0) continue;

    const lab = selectedSlots.find((slot) => slotTypeOf(slot) === 'lab');
    const tutorial = selectedSlots.find((slot) => slotTypeOf(slot) === 'tutorial');
    selected[offering._id] = { labNumber: lab ? groupNumberOf(lab.groupNumber) : '' };

    if (tutorial && tutorialNumber === '') {
      tutorialNumber = String(groupNumberOf(tutorial.groupNumber) ?? '');
    }
  }

  return { selected, tutorialNumber };
}
