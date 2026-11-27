import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { PassThrough } from 'node:stream';
import { buildPdf } from '../src/utils/pdf.js';

function session(startTime, endTime, courseCode = 'CSEN 501') {
  return { startTime, endTime, courseCode, courseName: 'Database Systems', type: 'lecture', room: 'H210' };
}

async function exportWeek(week) {
  const response = new PassThrough();
  const chunks = [];
  const headers = {};
  response.setHeader = (key, value) => { headers[key] = value; };
  response.on('data', chunk => chunks.push(chunk));
  const end = once(response, 'end');
  buildPdf({ title: 'Schedule test', week, res: response });
  await end;
  const pdf = Buffer.concat(chunks).toString('latin1');
  const text = [...pdf.matchAll(/\[([^\]]+)\]\s*TJ/g)].map(([, row]) =>
    [...row.matchAll(/<([\da-f]+)>/gi)].map(([, hex]) => Buffer.from(hex, 'hex').toString('latin1')).join(''),
  );
  return { headers, pdf, text };
}

test('downloaded timetable uses slot columns, free-slot markers and a single cell for days off', async () => {
  const { headers, pdf, text } = await exportWeek([
    { day: 'Saturday', sessions: [session('12:00', '13:30')] },
    { day: 'Sunday', sessions: [session('09:55', '11:00', 'CSEN 502')] },
    { day: 'Friday', sessions: [] },
  ]);

  assert.equal(headers['Content-Type'], 'application/pdf');
  assert.match(pdf, /^%PDF-/);
  assert.ok(text.indexOf('DAY') < text.indexOf('Slot 1'));
  assert.ok(text.indexOf('Slot 1') < text.indexOf('Custom slot'));
  assert.ok(text.indexOf('Custom slot') < text.indexOf('Slot 2'));
  assert.ok(text.indexOf('Slot 5') < text.indexOf('Saturday'));
  assert.equal(text.filter(line => line === 'Free slot').length, 8);
  assert.equal(text.filter(line => line === 'Day off').length, 1);
  assert.ok(text.includes('Friday'));
  assert.ok(text.includes('CSEN 501'));
});

test('downloaded timetable paginates many custom columns and repeats row and column headings', async () => {
  const { pdf, text } = await exportWeek([
    { day: 'Saturday', sessions: Array.from({ length: 4 }, (_, index) =>
      session(`0${index + 2}:00`, `0${index + 2}:30`, `CSEN ${601 + index}`)) },
  ]);
  assert.equal([...pdf.matchAll(/\/Type \/Page\b/g)].length, 2);
  assert.equal(text.filter(line => line === 'Saturday').length, 2);
  assert.equal(text.filter(line => line === 'DAY').length, 2);
  assert.ok(text.includes('CSEN 604'));
  assert.ok(text.includes('Slot 5'));
});
