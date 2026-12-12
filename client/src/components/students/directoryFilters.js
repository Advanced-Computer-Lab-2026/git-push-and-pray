export const filterFields = [
  { key: 'studentType', label: 'Student type' },
  { key: 'advisor', label: 'Assigned advisor' },
  { key: 'major', label: 'Major' },
  { key: 'currentSemester', label: 'Current semester' },
  { key: 'academicStanding', label: 'Academic standing' },
  { key: 'workflowStatus', label: 'Workflow status' },
  { key: 'blockingStep', label: 'Blocking step' },
  { key: 'accountStatus', label: 'Account status' },
];

const UNASSIGNED = '__unassigned__';
// Reqs 4, 6, 14: only advising students have an advisor; a normal student's advisor cell is blank.
const ADVISING_STUDENT = 'Advising Student';
export const hasAdvisorField = (student) => student.studentType === ADVISING_STUDENT;

export const filterValue = (student, key) => {
  // Normal students are not "unassigned": they have no advisor field, so advisor filters skip them.
  if (key === 'advisor') return hasAdvisorField(student) ? student.advisorId || student.advisor || UNASSIGNED : '';
  if (key === 'blockingStep') return student.blockingStep || 'None';
  return student[key] == null ? '' : String(student[key]);
};

const filterLabel = (student, key, value) => {
  if (key === 'advisor' && value === UNASSIGNED) return 'Unassigned';
  if (key === 'advisor') return student.advisor || value;
  return value;
};

export const directoryOptions = (students) => Object.fromEntries(
    filterFields.map(({ key }) => {
      const options = new Map();
      students.forEach((student) => {
        const value = filterValue(student, key);
        if (value) options.set(value, filterLabel(student, key, value));
      });
      return [key, [...options.entries()].sort((first, second) => first[1].localeCompare(second[1]))];
    }),
  );
