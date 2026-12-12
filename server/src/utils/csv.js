/**
 * Spreadsheet-safe CSV serializer matching the existing project convention
 * (UTF-8 BOM + formula-injection neutralization + CRLF line endings).
 */
export function csvCell(value) {
  const text = value === undefined || value === null ? '' : String(value);
  const spreadsheetSafeText = /^[\s]*[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${spreadsheetSafeText.replace(/"/g, '""')}"`;
}

export function formatCsv({ headers = [], rows = [] }) {
  const matrix = headers.length ? [headers, ...rows] : rows;
  return `\uFEFF${matrix.map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`;
}
