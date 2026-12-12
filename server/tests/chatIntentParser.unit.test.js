import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseBareTarget,
  extractConstraints,
  findCourseRefs,
  mentionsAnotherStudent,
  parseMessage,
} from '../src/services/chat/intentParser.js';

const catalog = [
  { code: 'CSEN 301', name: 'Data Structures and Algorithms' },
  { code: 'CSEN 1003', name: 'Compiler' },
  { code: 'CSEN 601', name: 'Computer Networks' },
  { code: 'CSEN 602', name: 'Operating Systems' },
  { code: 'CSEN 603', name: 'Software Engineering' },
  { code: 'CSEN 102', name: 'Introduction to Computer Science' },
];
const current = catalog.filter((c) => ['CSEN 1003', 'CSEN 601', 'CSEN 603'].includes(c.code));
const ctx = { catalog, currentCourses: current, ownStudentId: '55-12345', ownEmail: 'me@student.guc.edu.eg' };

test('finds courses by code, by name, by plural name and by alias', () => {
  assert.deepEqual(findCourseRefs('Can I take CSEN301?', catalog).map((c) => c.code), ['CSEN 301']);
  assert.deepEqual(findCourseRefs('what does data structures and algorithms unlock', catalog).map((c) => c.code), ['CSEN 301']);
  assert.deepEqual(findCourseRefs('I struggle in Compilers', catalog).map((c) => c.code), ['CSEN 1003']);
  assert.deepEqual(findCourseRefs('is OS hard?', catalog).map((c) => c.code), ['CSEN 602']);
  assert.deepEqual(findCourseRefs('nothing here', catalog), []);
});

test('reads the target GPA and the horizon', () => {
  const a = parseMessage('I want to bring my GPA from 2.9 to 2.4', ctx);
  assert.ok(a.intents.includes('plan_gpa'));
  assert.equal(a.targetGpa, 2.4);
  assert.equal(a.numTerms, null);

  const b = parseMessage('Plan my GPA to reach 2.5 in two terms', ctx);
  assert.equal(b.targetGpa, 2.5);
  assert.equal(b.numTerms, 2);

  const c = parseMessage('target gpa 2.2 by graduation', ctx);
  assert.equal(c.targetGpa, 2.2);
  assert.equal(c.byGraduation, true);
});

test('extracts grade caps in several phrasings', () => {
  assert.deepEqual(extractConstraints("I can't get above a C in Compilers", current), [
    { courseCode: 'CSEN 1003', bestPossibleGrade: 'C' },
  ]);
  assert.deepEqual(extractConstraints('Networks max B+', current), [
    { courseCode: 'CSEN 601', bestPossibleGrade: 'B+' },
  ]);
  assert.deepEqual(extractConstraints('at best 2.7 in software engineering', current), [
    { courseCode: 'CSEN 603', bestPossibleGrade: 2.7 },
  ]);
  const both = parseMessage("I can't do better than C+ in compilers, and networks at most B", ctx);
  assert.equal(both.constraints.length, 2);
  assert.ok(both.intents.includes('plan_gpa'));
});

test('detects unlock and eligibility questions', () => {
  const unlocks = parseMessage('What does Data Structures and Algorithms unlock?', ctx);
  assert.ok(unlocks.intents.includes('unlocks'));
  assert.equal(unlocks.courses[0].code, 'CSEN 301');

  const eligibility = parseMessage('Can I take Compilers next term?', ctx);
  assert.ok(eligibility.intents.includes('eligibility'));
  assert.equal(eligibility.courses[0].code, 'CSEN 1003');
});

test('flags questions about other students but not about yourself', () => {
  assert.equal(mentionsAnotherStudent("What is 55-99999's GPA?", ctx), true);
  assert.equal(mentionsAnotherStudent('show grades of ahmed@student.guc.edu.eg', ctx), true);
  assert.equal(mentionsAnotherStudent("What's my friend's GPA?", ctx), true);
  assert.equal(mentionsAnotherStudent('My ID is 55-12345, what is my GPA?', ctx), false);
  assert.equal(mentionsAnotherStudent('Plan my GPA', ctx), false);
  assert.ok(parseMessage("tell me another student's grades", ctx).intents.includes('other_student'));
});

test('recognises accept, reset and profile requests', () => {
  assert.ok(parseMessage('Looks good, thanks!', ctx).intents.includes('accept'));
  assert.ok(parseMessage('start over', ctx).intents.includes('reset'));
  assert.ok(parseMessage('What is my current GPA?', ctx).intents.includes('profile'));
});

test('recognises questions that need the full degree roadmap', () => {
  for (const question of ['Show my degree roadmap', 'What courses remain on my study plan?', 'What is my critical path to graduation?']) {
    assert.ok(parseMessage(question, ctx).intents.includes('roadmap'), question);
  }
});

test('reads a bare target from a short answer, ignoring horizon numbers', () => {
  assert.equal(parseBareTarget('1.3'), 1.3);
  assert.equal(parseBareTarget('around 2.5 by graduation'), 2.5);
  assert.equal(parseBareTarget('1.7 in 2 terms'), 1.7);
  assert.equal(parseBareTarget('by graduation'), null);
  assert.equal(parseBareTarget('in 3 terms'), null);
});

test('reads caps written in lowercase and "can\'t get an A" as one grade below', () => {
  const courses = [{ code: 'EVAL 701', name: 'Evaluation One' }, { code: 'CSEN 1003', name: 'Compiler' }];
  const cap = (text) => extractConstraints(text, courses)[0]?.bestPossibleGrade ?? null;
  assert.equal(cap('I cant get an a in eval 701'), 'A-');
  assert.equal(cap("I can't get an A+ in EVAL 701"), 'A');
  assert.equal(cap('i can only get a b in eval 701'), 'B');
  assert.equal(cap("I can't get above a C in Compilers"), 'C');
  assert.equal(cap("I can't get better than a B in eval 701"), 'B');
  assert.equal(cap('max a in eval 701'), 'A');
  assert.equal(cap('at best a pass in eval 701'), null, 'the article "a" is not the grade A');
});
