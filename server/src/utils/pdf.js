import PDFDocument from 'pdfkit';

const getFilename = (title) => {
  const safeTitle = String(title)
    .trim()
    .replace(/[^A-Za-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');

  return `${safeTitle || 'schedule'}.pdf`;
};

export function buildPdf({ title, headerLines, sections, res }) {
  const filename = getFilename(title);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

  const document = new PDFDocument({ margin: 48 });
  document.pipe(res);

  document.font('Helvetica-Bold').fontSize(20).text(title);
  document.moveDown(0.5);

  document.font('Helvetica').fontSize(10);
  for (const line of headerLines) {
    document.text(line);
  }

  document.moveDown();
  for (const section of sections) {
    document.font('Helvetica-Bold').fontSize(14).text(section.heading);
    document.moveDown(0.35);

    document.font('Helvetica').fontSize(10);
    for (const row of section.rows) {
      document.text(row.join(' | '));
    }

    document.moveDown();
  }

  document.end();
}