import PDFDocument from 'pdfkit';

const TEACHING_DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];

const getFilename = (title) => {
  const safeTitle = String(title)
    .trim()
    .replace(/[^A-Za-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');

  return `${safeTitle || 'schedule'}.pdf`;
};

const SESSION_PALETTE = {
  lecture: { bg: '#eaf3fc', border: '#d0e2f4', bar: '#467ba8', code: '#244f76' },
  tutorial: { bg: '#f4edfb', border: '#e3d4f3', bar: '#9165a8', code: '#613e78' },
  lab: { bg: '#e4f3ed', border: '#c6e6d8', bar: '#42886b', code: '#255c49' },
};

const capitalize = (value) => {
  const str = String(value ?? '').trim();
  return str ? str.charAt(0).toUpperCase() + str.slice(1).toLowerCase() : '';
};

export function buildPdf({
  title,
  termLabel = '',
  groupNumber = null,
  totalCreditHours = 0,
  week = null,
  headerLines = [],
  sections = [],
  res,
}) {
  const filename = getFilename(title);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

  const document = new PDFDocument({
    size: 'A4',
    layout: 'landscape',
    margin: 32,
    compress: false,
  });
  document.pipe(res);

  const pageWidth = document.page.width;
  const margin = 32;
  const contentWidth = pageWidth - margin * 2;

  // 1. Dark Hero Banner (matches "My Processed Schedule" header on the website)
  const heroY = margin;
  const heroHeight = 68;
  document
    .save()
    .roundedRect(margin, heroY, contentWidth, heroHeight, 12)
    .fill('#111418')
    .restore();

  document
    .fillColor('#ffffff')
    .font('Helvetica-Bold')
    .fontSize(20)
    .text('My Processed Schedule', margin + 22, heroY + 16, {
      width: contentWidth - 44,
      lineBreak: false,
    });

  const subtitleText = [
    termLabel || title,
    groupNumber != null && groupNumber !== '' ? `Group ${groupNumber}` : null,
  ]
    .filter(Boolean)
    .join(' - ');

  document
    .fillColor('#a9b0b8')
    .font('Helvetica')
    .fontSize(10.5)
    .text(subtitleText, margin + 22, heroY + 42, {
      width: contentWidth - 44,
      lineBreak: false,
    });

  // 2. Total Credit Hours Pill
  const pillY = heroY + heroHeight + 12;
  const pillText = `Total credit hours: ${totalCreditHours}`;
  const pillWidth = 148;
  const pillHeight = 24;
  document
    .save()
    .roundedRect(margin, pillY, pillWidth, pillHeight, 12)
    .fillAndStroke('#ffffff', '#e4e7eb')
    .restore();

  document
    .fillColor('#3a4048')
    .font('Helvetica-Bold')
    .fontSize(9.5)
    .text(pillText, margin + 12, pillY + 7, { width: pillWidth - 24, lineBreak: false });

  // Build normalized days array from week or sections
  const days = Array.isArray(week) && week.length > 0
    ? TEACHING_DAYS.map((day) => week.find((d) => d.day === day) || { day, sessions: [] })
    : TEACHING_DAYS.map((day) => {
        const sec = sections.find((s) => s.heading === day);
        const sessions = (sec?.rows || []).map((r) => {
          const [start = '', end = ''] = String(r[3] || '').split(' - ');
          return {
            courseCode: r[0] || '',
            courseName: r[1] || '',
            type: r[2] || 'lecture',
            startTime: start.trim(),
            endTime: end.trim(),
            room: r[4] || '',
            instructor: r[5] || '',
          };
        });
        return { day, sessions };
      });

  const times = [
    ...new Set(
      days.flatMap((d) =>
        (Array.isArray(d.sessions) ? d.sessions : [])
          .map((s) => s.startTime)
          .filter(Boolean),
      ),
    ),
  ].sort((a, b) => String(a).localeCompare(String(b)));

  // 3. Timetable Grid Table (TIME | SATURDAY | SUNDAY | MONDAY | TUESDAY | WEDNESDAY | THURSDAY)
  const tableTop = pillY + pillHeight + 12;
  const timeColWidth = 64;
  const dayColWidth = (contentWidth - timeColWidth) / TEACHING_DAYS.length;
  const headerRowHeight = 28;

  // Draw Table Header Background
  document
    .save()
    .rect(margin, tableTop, contentWidth, headerRowHeight)
    .fillAndStroke('#f3f4f6', '#e4e7eb')
    .restore();

  document
    .fillColor('#5a616b')
    .font('Helvetica-Bold')
    .fontSize(8.5)
    .text('TIME', margin + 10, tableTop + 10, { width: timeColWidth - 16, lineBreak: false });

  TEACHING_DAYS.forEach((day, idx) => {
    const colX = margin + timeColWidth + idx * dayColWidth;
    document
      .fillColor('#5a616b')
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .text(day.toUpperCase(), colX + 8, tableTop + 10, {
        width: dayColWidth - 16,
        lineBreak: false,
      });
  });

  let currentY = tableTop + headerRowHeight;
  const rowList = times.length > 0 ? times : ['—'];

  for (const time of rowList) {
    // Determine max sessions in any day for this time slot to size the row height
    let maxSessionsInRow = 1;
    for (const { sessions } of days) {
      const count = (sessions || []).filter((s) => s.startTime === time).length;
      if (count > maxSessionsInRow) maxSessionsInRow = count;
    }
    const cardHeight = 56;
    const cardGap = 6;
    const rowHeight = Math.max(70, maxSessionsInRow * cardHeight + (maxSessionsInRow - 1) * cardGap + 14);

    // Draw row background & grid cell borders
    document
      .save()
      .rect(margin, currentY, contentWidth, rowHeight)
      .fillAndStroke('#ffffff', '#e4e7eb')
      .restore();

    // Time column label
    document
      .fillColor('#111418')
      .font('Helvetica-Bold')
      .fontSize(9.5)
      .text(time, margin + 10, currentY + 12, { width: timeColWidth - 16, lineBreak: false });

    // Day columns
    days.forEach(({ sessions }, idx) => {
      const colX = margin + timeColWidth + idx * dayColWidth;
      document
        .save()
        .moveTo(colX, currentY)
        .lineTo(colX, currentY + rowHeight)
        .strokeColor('#e4e7eb')
        .lineWidth(1)
        .stroke()
        .restore();

      const matching = (Array.isArray(sessions) ? sessions : [])
        .filter((s) => s.startTime === time)
        .sort((a, b) => String(a.startTime).localeCompare(String(b.startTime)));

      matching.forEach((session, sIdx) => {
        const typeKey = String(session.type || 'lecture').toLowerCase();
        const palette = SESSION_PALETTE[typeKey] || SESSION_PALETTE.lecture;
        const cardX = colX + 6;
        const cardY = currentY + 7 + sIdx * (cardHeight + cardGap);
        const cardW = dayColWidth - 12;

        // Card container
        document
          .save()
          .roundedRect(cardX, cardY, cardW, cardHeight, 5)
          .fillAndStroke(palette.bg, palette.border)
          .restore();

        // Left colored accent stripe
        document
          .save()
          .rect(cardX, cardY + 2, 3, cardHeight - 4)
          .fill(palette.bar)
          .restore();

        const textX = cardX + 8;
        const textW = cardW - 12;

        document
          .fillColor(palette.code)
          .font('Helvetica-Bold')
          .fontSize(8.5)
          .text(String(session.courseCode || ''), textX, cardY + 6, {
            width: textW,
            lineBreak: false,
          });

        document
          .fillColor('#3a4048')
          .font('Helvetica-Bold')
          .fontSize(8)
          .text(capitalize(session.type), textX, cardY + 18, {
            width: textW,
            lineBreak: false,
          });

        document
          .fillColor('#5a616b')
          .font('Helvetica')
          .fontSize(7.5)
          .text(`${session.startTime} - ${session.endTime}`, textX, cardY + 30, {
            width: textW,
            lineBreak: false,
          });

        document
          .fillColor('#5a616b')
          .font('Helvetica')
          .fontSize(7.5)
          .text(String(session.room || '-'), textX, cardY + 41, {
            width: textW,
            lineBreak: false,
          });
      });
    });

    currentY += rowHeight;
  }

  document.end();
}
