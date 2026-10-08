import PDFDocument from 'pdfkit';

export const safeFilename = (name) => name.replace(/[^a-z0-9._-]+/gi, '_');

// Starts an A4 PDF that streams straight into the response as a download
export const startPdf = (res, filename) => {
  const doc = new PDFDocument({ size: 'A4', margin: 40 });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  doc.pipe(res);
  return doc;
};

export const ensureSpace = (doc, height) => {
  if (doc.y + height > doc.page.height - doc.page.margins.bottom) doc.addPage();
};

// columns: [{ text, width, align? }] - widths should add up to 515 (A4 minus margins)
export const drawRow = (doc, columns, { bold = false, height = 18 } = {}) => {
  ensureSpace(doc, height);
  const left = doc.page.margins.left;
  const y = doc.y;
  doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(10);
  let x = left;
  for (const { text, width, align } of columns) {
    doc.text(String(text ?? ''), x, y, {
      width: width - 6,
      align: align ?? 'left',
      lineBreak: false,
      ellipsis: true,
    });
    x += width;
  }
  doc.x = left;
  doc.y = y + height;
};
