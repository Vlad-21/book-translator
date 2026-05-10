import fs from 'fs/promises';
import mammoth from 'mammoth';
// @ts-expect-error pdf-parse has no types
import pdfParse from 'pdf-parse';

export interface DocxImage {
  buffer: Buffer;
  contentType: string;
}

export async function extractDocxImages(buffer: Buffer): Promise<DocxImage[]> {
  const images: DocxImage[] = [];
  const promises: Promise<void>[] = [];

  await mammoth.convertToHtml(
    { buffer },
    {
      convertImage: mammoth.images.imgElement((image) => {
        const p = image.read('base64').then((base64) => {
          images.push({
            buffer: Buffer.from(base64 as string, 'base64'),
            contentType: image.contentType,
          });
        });
        promises.push(p as Promise<void>);
        return Promise.resolve({ src: '' });
      }),
    },
  );

  await Promise.all(promises);
  return images;
}

export async function extractText(filePath: string, mimeType: string): Promise<string> {
  if (mimeType === 'text/plain' || filePath.endsWith('.txt')) {
    return await fs.readFile(filePath, 'utf-8');
  }

  if (
    mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    filePath.endsWith('.docx')
  ) {
    const buffer = await fs.readFile(filePath);
    const result = await mammoth.extractRawText({ buffer });
    return result.value;
  }

  if (mimeType === 'application/pdf' || filePath.endsWith('.pdf')) {
    const buffer = await fs.readFile(filePath);
    const data = await pdfParse(buffer) as { text: string };
    return data.text;
  }

  throw new Error(`Unsupported file type: ${mimeType}`);
}

export function getMimeType(filename: string): string {
  const ext = filename.toLowerCase().split('.').pop();
  switch (ext) {
    case 'txt': return 'text/plain';
    case 'docx': return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    case 'pdf': return 'application/pdf';
    default: return 'application/octet-stream';
  }
}

export function isSupportedFormat(filename: string): boolean {
  const ext = filename.toLowerCase().split('.').pop();
  return ext === 'docx';
}
