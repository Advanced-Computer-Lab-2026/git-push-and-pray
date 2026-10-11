import { describe, expect, it } from 'vitest';
import {
  allNumbers,
  buildTemplateCourses,
  commonNumbers,
  hasType,
  readTemplateSelection,
} from './templateSlotGroups';

const offerings = [
  {
    _id: 'course-a',
    slots: [
      { _id: 'a-lecture-1', componentType: 'lecture', groupNumber: 'L1' },
      { _id: 'a-lecture-2', componentType: 'lecture', groupNumber: 'L1' },
      { _id: 'a-tutorial', componentType: 'tutorial', groupNumber: 'T2' },
      { _id: 'a-lab-1', componentType: 'lab', groupNumber: 'Lab3' },
      { _id: 'a-lab-2', componentType: 'lab', groupNumber: 'Lab3' },
      { _id: 'a-other-lab', componentType: 'lab', groupNumber: 'Lab4' },
    ],
  },
  {
    _id: 'course-b',
    slots: [
      { _id: 'b-lecture', componentType: 'lecture', groupNumber: 'G1' },
      { _id: 'b-tutorial', componentType: 'tutorial', groupNumber: 'T2' },
      { _id: 'b-other-tutorial', componentType: 'tutorial', groupNumber: 'T3' },
    ],
  },
];

describe('template slot groups', () => {
  it('lists sorted groups and finds groups common to offerings', () => {
    expect(allNumbers(offerings, 'lab')).toEqual([3, 4]);
    expect(commonNumbers(offerings, 'lecture')).toEqual([1]);
    expect(commonNumbers(offerings, 'tutorial')).toEqual([2]);
    expect(hasType(offerings[0], 'lab')).toBe(true);
  });

  it('builds full slot selections using a shared tutorial and per-course labs', () => {
    expect(buildTemplateCourses(offerings, {
      'course-a': { labNumber: '3' },
      'course-b': { labNumber: '' },
    }, '1', '2')).toEqual([
      { offering: 'course-a', slots: ['a-lecture-1', 'a-lecture-2', 'a-tutorial', 'a-lab-1', 'a-lab-2'] },
      { offering: 'course-b', slots: ['b-lecture', 'b-tutorial'] },
    ]);
  });

  it('restores selections from saved slot IDs', () => {
    const [firstOffering] = offerings;
    expect(readTemplateSelection([{
      offering: firstOffering,
      slots: ['a-lecture-1', 'a-lecture-2', 'a-tutorial', 'a-lab-1', 'a-lab-2'],
    }])).toEqual({
      selected: { 'course-a': { labNumber: 3 } },
      tutorialNumber: '2',
    });
  });
});
