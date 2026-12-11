import zlib from 'node:zlib';

/**
 * Minimal PDF text extraction without a new dependency: inflates FlateDecode content
 * streams and reads the strings drawn by Tj / TJ operators. Works for typical text PDFs
 * (e.g. exported lecture notes). Scanned PDFs or custom font encodings yield little text;
 * the advisor can paste the text instead.
 */
const decodeString = (raw) => raw
  .replace(/\\([nrtbf()\\])/g, (_, c) => ({ n: '\n', r: '\r', t: '\t', b: '', f: '', '(': '(', ')': ')', '\\': '\\' })[c])
  .replace(/\\(\d{1,3})/g, (_, oct) => String.fromCharCode(parseInt(oct, 8)));

function textFromContent(content) {
  const out = [];
  const operator = /\[((?:\\.|[^\]])*)\]\s*TJ|\(((?:\\.|[^\\)])*)\)\s*(?:Tj|'|")|(T\*|ET|Td|TD)/g;
  let match;
  while ((match = operator.exec(content))) {
    if (match[1] !== undefined) {
      const parts = match[1].match(/\((?:\\.|[^\\)])*\)/g) || [];
      out.push(parts.map((p) => decodeString(p.slice(1, -1))).join(''));
    } else if (match[2] !== undefined) {
      out.push(decodeString(match[2]));
    } else {
      out.push('\n');
    }
  }
  return out.join('');
}

export function extractPdfText(buffer) {
  const source = buffer.toString('latin1');
  if (!source.startsWith('%PDF')) throw new Error('The file is not a PDF.');
  const chunks = [];
  const stream = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let match;
  while ((match = stream.exec(source))) {
    const bytes = Buffer.from(match[1], 'latin1');
    let content;
    try {
      content = zlib.inflateSync(bytes).toString('latin1');
    } catch {
      content = match[1];
    }
    chunks.push(textFromContent(content));
  }
  return chunks.join('\n').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}
