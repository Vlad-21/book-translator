import JSZip from 'jszip';
import { Document, Packer, Paragraph, TextRun } from 'docx';

function escapeXml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function getParaText(paraXml: string): string {
  return [...paraXml.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map((m) => m[1]).join('');
}

function rebuildPara(paraXml: string, newText: string): string {
  const escaped = escapeXml(newText);
  const pOpenTag = paraXml.match(/^<w:p(?:\s[^>]*)?>/)?.[0] ?? '<w:p>';
  const pPr = paraXml.match(/<w:pPr>[\s\S]*?<\/w:pPr>/)?.[0] ?? '';

  let rPr = '';
  let pos = 0;
  while (true) {
    const rStart = paraXml.indexOf('<w:r', pos);
    if (rStart === -1) break;
    const rEnd = paraXml.indexOf('</w:r>', rStart);
    if (rEnd === -1) break;
    const run = paraXml.slice(rStart, rEnd + 6);
    if (run.includes('<w:t')) {
      rPr = run.match(/<w:rPr>[\s\S]*?<\/w:rPr>/)?.[0] ?? '';
      break;
    }
    pos = rEnd + 6;
  }

  return `${pOpenTag}${pPr}<w:r>${rPr}<w:t xml:space="preserve">${escaped}</w:t></w:r></w:p>`;
}

export async function applyTranslationToDocx(
  originalBuffer: Buffer,
  translatedText: string,
): Promise<Buffer> {
  const zip = await JSZip.loadAsync(originalBuffer);
  const docFile = zip.file('word/document.xml');
  if (!docFile) return createDocxFromText(translatedText);

  const xml = await docFile.async('string');
  const lines = translatedText.split('\n');
  let idx = 0;

  const newXml = xml.replace(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g, (para) => {
    if (/<w:drawing\b/.test(para) || /<w:fldChar\b/.test(para) || /<w:instrText\b/.test(para)) return para;
    const text = getParaText(para);
    if (!text.trim()) return para;
    return rebuildPara(para, lines[idx++] ?? '');
  });

  zip.file('word/document.xml', newXml);
  return zip.generateAsync({ type: 'nodebuffer' });
}

export async function createDocxFromText(text: string): Promise<Buffer> {
  const children: Paragraph[] = text
    .split('\n')
    .map((line) => new Paragraph({ children: [new TextRun(line)] }));
  const doc = new Document({ sections: [{ children }] });
  return Packer.toBuffer(doc);
}
