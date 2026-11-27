import PDFDocument from 'pdfkit';
import { buildTimetable, isFreeSlot, slotKey } from '../../../shared/scheduleTimetable.mjs';

const MARGIN = 32;
const DAY_WIDTH = 83;
const HEADER_HEIGHT = 31;
const CARD_HEIGHT = 68;
const CARD_GAP = 5;
const CELL_PADDING = 5;
const SLOTS_PER_PAGE = 7;
const CARDS_PER_ROW = 4;

const SESSION_PALETTE = {
  lecture: { bg: '#eaf3fc', border: '#d0e2f4', bar: '#467ba8', code: '#244f76' },
  tutorial: { bg: '#f4edfb', border: '#e3d4f3', bar: '#9165a8', code: '#613e78' },
  lab: { bg: '#e4f3ed', border: '#c6e6d8', bar: '#42886b', code: '#255c49' },
};

function textAt(doc, value, x, y, width, { size = 9, color = '#3a4048', bold = false, height = 12, align = 'left' } = {}) {
  doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(size).fillColor(color)
    .text(String(value), x, y, { width, height, ellipsis: true, align });
}

function cell(doc, x, y, width, height, fill) {
  doc.rect(x, y, width, height).fillAndStroke(fill, '#e4e7eb');
}

function dayOff(doc, x, y, width, height) {
  const middle = y + height / 2;
  const left = x + width / 2 - 32;
  doc.save().translate(left, middle - 8);
  doc.lineWidth(.9).circle(11, 6, 4).fillAndStroke('#f7dfb9', '#9a6a21');
  doc.path('M2 10c4 0 5-4 8-4s5 4 9 4 6-2 8-2').stroke('#89949f');
  doc.restore();
  textAt(doc, 'Day off', left + 31, middle - 5, 55, { bold: true, color: '#5a616b' });
}

function freeSlot(doc, x, y, width, height) {
  const middle = y + height / 2;
  doc.save().translate(x + width / 2 - 14, middle - 23).scale(.5);
  doc.lineWidth(1.5).path('M16 14h22v8a8 8 0 0 1-8 8h-6a8 8 0 0 1-8-8Z').fillAndStroke('#faebd4', '#9a6a21');
  doc.path('M38 16h3a4 4 0 0 1 0 8h-3M24 10c-2-2 2-3 0-5m7 5c-2-2 2-3 0-5').stroke('#9a6a21');
  doc.path('M12 31h31m-34-6h3m33 2h4').stroke('#89949f');
  doc.restore();
  textAt(doc, 'Free slot', x, middle, width, { bold: true, color: '#5a616b', align: 'center' });
}

function sessionCard(doc, session, x, y, width) {
  const type = String(session.type || 'lecture').toLowerCase();
  const palette = SESSION_PALETTE[type] || SESSION_PALETTE.lecture;
  doc.roundedRect(x, y, width, CARD_HEIGHT, 5).fillAndStroke(palette.bg, palette.border);
  doc.rect(x, y + 2, 3, CARD_HEIGHT - 4).fill(palette.bar);

  const textX = x + 8;
  const textWidth = width - 13;
  const name = session.courseName || session.courseCode || '';
  const kind = type.charAt(0).toUpperCase() + type.slice(1);
  textAt(doc, name, textX, y + 6, textWidth, { bold: true, height: 21 });
  if (session.courseName && session.courseCode) {
    textAt(doc, session.courseCode, textX, y + 26, textWidth, { size: 8, color: palette.code, bold: true });
  }
  textAt(doc, [kind, session.groupNumber].filter(Boolean).join(' · '), textX, y + 36, textWidth, { size: 8, bold: true });
  if (session.room) textAt(doc, session.room, textX, y + 46, textWidth, { size: 8 });
  if (session.instructor) textAt(doc, session.instructor, textX, y + (session.room ? 56 : 46), textWidth, { size: 8, height: 10 });
}

function drawHeading(doc, { title, termLabel, groupNumber, totalCreditHours }, width) {
  doc.roundedRect(MARGIN, MARGIN, width, 62, 12).fill('#111418');
  textAt(doc, 'My Processed Schedule', MARGIN + 20, MARGIN + 14, width - 40,
    { color: '#fff', size: 20, bold: true, height: 24 });
  const subtitle = [termLabel || title, groupNumber != null && groupNumber !== '' ? `Group ${groupNumber}` : '']
    .filter(Boolean).join(' - ');
  textAt(doc, subtitle, MARGIN + 20, MARGIN + 39, width - 40, { color: '#a9b0b8', size: 10 });
  const creditY = MARGIN + 71;
  doc.roundedRect(MARGIN, creditY, 148, 21, 10).fillAndStroke('#fff', '#e4e7eb');
  textAt(doc, `Total credit hours: ${totalCreditHours}`, MARGIN + 11, creditY + 6, 126, { bold: true });
  return creditY + 30;
}

function drawColumnHeaders(doc, slots, y, slotWidth) {
  cell(doc, MARGIN, y, DAY_WIDTH, HEADER_HEIGHT, '#eceef1');
  textAt(doc, 'DAY', MARGIN + 8, y + 11, DAY_WIDTH - 16, { size: 8.5, bold: true });
  slots.forEach((slot, index) => {
    const x = MARGIN + DAY_WIDTH + index * slotWidth;
    cell(doc, x, y, slotWidth, HEADER_HEIGHT, '#eceef1');
    textAt(doc, slot.number ? `Slot ${slot.number}` : 'Custom slot', x + 7, y + 5, slotWidth - 14, { size: 8.5, bold: true });
    textAt(doc, `${slot.startTime} – ${slot.endTime}`, x + 7, y + 17, slotWidth - 14, { size: 8, color: '#5a616b' });
  });
  return y + HEADER_HEIGHT;
}

function drawDay(doc, day, slots, y, slotWidth, height, offset) {
  cell(doc, MARGIN, y, DAY_WIDTH, height, '#eceef1');
  textAt(doc, day.day, MARGIN + 8, y + height / 2 - 5, DAY_WIDTH - 16, { bold: true });

  if (day.dayOff) {
    const width = slots.length * slotWidth;
    cell(doc, MARGIN + DAY_WIDTH, y, width, height, '#eceef1');
    dayOff(doc, MARGIN + DAY_WIDTH, y, width, height);
    return;
  }

  slots.forEach((slot, index) => {
    const x = MARGIN + DAY_WIDTH + index * slotWidth;
    const sessions = day.sessionsBySlot.get(slotKey(slot));
    const free = !sessions && isFreeSlot(slot, day.sessions);
    cell(doc, x, y, slotWidth, height, free ? '#f6f7f8' : '#fff');
    if (free && offset === 0) freeSlot(doc, x, y, slotWidth, height);
    sessions?.slice(offset, offset + CARDS_PER_ROW).forEach((session, index) => {
      sessionCard(doc, session, x + CELL_PADDING, y + CELL_PADDING + index * (CARD_HEIGHT + CARD_GAP), slotWidth - 2 * CELL_PADDING);
    });
  });
}

export function buildPdf({ title, termLabel = '', groupNumber = null, totalCreditHours = 0, week, res }) {
  const filename = String(title).trim().replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'schedule';
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}.pdf"`);

  const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: MARGIN, compress: false });
  doc.pipe(res);
  const { days, slots } = buildTimetable(week);
  const width = doc.page.width - 2 * MARGIN;
  const pageBottom = doc.page.height - MARGIN;
  const heading = { title, termLabel, groupNumber, totalCreditHours };

  for (let firstSlot = 0; firstSlot < slots.length; firstSlot += SLOTS_PER_PAGE) {
    const pageSlots = slots.slice(firstSlot, firstSlot + SLOTS_PER_PAGE);
    const slotWidth = (width - DAY_WIDTH) / pageSlots.length;
    const startTable = () => drawColumnHeaders(doc, pageSlots, drawHeading(doc, heading, width), slotWidth);
    if (firstSlot > 0) doc.addPage();
    let y = startTable();

    for (const day of days) {
      const cardCount = Math.max(0, ...pageSlots.map(slot => day.sessionsBySlot.get(slotKey(slot))?.length || 0));
      for (let offset = 0; offset < Math.max(1, cardCount); offset += CARDS_PER_ROW) {
        const count = Math.min(cardCount - offset, CARDS_PER_ROW);
        const height = count
          ? count * CARD_HEIGHT + (count - 1) * CARD_GAP + 2 * CELL_PADDING
          : day.dayOff ? 29 : 43;
        if (y + height > pageBottom) {
          doc.addPage();
          y = startTable();
        }
        drawDay(doc, day, pageSlots, y, slotWidth, height, offset);
        y += height;
      }
    }
  }
  doc.end();
}
