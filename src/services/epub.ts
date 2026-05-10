import JSZip from 'jszip';
import fs from 'fs/promises';
import path from 'path';
import mammoth from 'mammoth';
import type { ProjectConfig, ChapterMeta } from '../utils/project.js';
import type { DocxImage } from './files.js';

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function txtToXhtml(chapterNum: string, chapterTitle: string, text: string): string {
  const paragraphs = text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'))
    .map((line) => {
      if (line.startsWith('{{IMAGE:') && line.endsWith('}}')) {
        const imgName = line.slice(8, -2);
        return `<div class="image-container"><img src="images/${escapeXml(imgName)}" alt="${escapeXml(imgName)}"/></div>`;
      }
      if (line.includes('<em>')) {
        return `<p class="thought">${line}</p>`;
      }
      return `<p>${escapeXml(line)}</p>`;
    })
    .join('\n    ');

  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.1//EN" "http://www.w3.org/TR/xhtml11/DTD/xhtml11.dtd">
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="uk">
<head>
  <title>${escapeXml(chapterTitle)}</title>
  <link rel="stylesheet" type="text/css" href="styles.css"/>
</head>
<body>
  <h1>${chapterTitle ? `Розділ ${escapeXml(chapterNum)}: ${escapeXml(chapterTitle)}` : `Розділ ${escapeXml(chapterNum)}`}</h1>
  <div class="chapter-content">
    ${paragraphs}
  </div>
</body>
</html>`;
}

function generateVolumeXhtml(volume: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.1//EN" "http://www.w3.org/TR/xhtml11/DTD/xhtml11.dtd">
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="uk">
<head>
  <title>Том ${escapeXml(volume)}</title>
  <link rel="stylesheet" type="text/css" href="styles.css"/>
</head>
<body>
  <div class="volume-title">
    <h1>Том ${escapeXml(volume)}</h1>
  </div>
</body>
</html>`;
}

function generateStyles(): string {
  return `body {
  font-family: Georgia, serif;
  font-size: 1em;
  line-height: 1.6;
  margin: 1em 2em;
  color: #1a1a1a;
}
h1 {
  font-size: 1.4em;
  margin-bottom: 1.5em;
  text-align: center;
}
p {
  margin: 0.5em 0;
  text-indent: 1.5em;
}
p.thought {
  font-style: italic;
  text-indent: 1.5em;
}
.volume-title {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 80vh;
  text-align: center;
}
.volume-title h1 {
  font-size: 2em;
}
.chapter-content {
  margin-top: 1em;
}
.image-container {
  text-align: center;
  margin: 1em 0;
}
.image-container img {
  max-width: 100%;
}`;
}

async function extractTextFromXml(buffer: Buffer): Promise<string> {
  const zip = await JSZip.loadAsync(buffer);
  const docFile = zip.file('word/document.xml');
  if (!docFile) return '';
  const xml = await docFile.async('string');
  const paragraphs: string[] = [];
  const paraRegex = /<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g;
  let match;
  while ((match = paraRegex.exec(xml)) !== null) {
    const para = match[0];
    const texts = [...para.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)]
      .map((m) => (m[1] ?? '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'))
      .join('');
    if (texts.trim()) paragraphs.push(texts);
  }
  return paragraphs.join('\n');
}

async function readChapterContent(
  projectDir: string,
  chapterNumber: string,
): Promise<{ text: string; images: DocxImage[] }> {
  const docxPath = path.join(projectDir, 'chapters', `ch_${chapterNumber}.docx`);
  const txtPath = path.join(projectDir, 'chapters', `ch_${chapterNumber}.txt`);

  let buffer: Buffer | null = null;
  try {
    buffer = await fs.readFile(docxPath);
  } catch { /* no docx */ }

  if (buffer) {
    // Extract images (best effort, errors are non-fatal)
    const images: DocxImage[] = [];
    try {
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
    } catch { /* skip image extraction errors */ }

    // Extract text — try mammoth, fall back to direct XML parse
    let text = '';
    try {
      const textResult = await mammoth.extractRawText({ buffer });
      text = textResult.value;
    } catch {
      text = await extractTextFromXml(buffer);
    }

    return { text, images };
  }

  // Legacy .txt fallback
  try {
    const text = await fs.readFile(txtPath, 'utf-8');
    return { text, images: [] };
  } catch {
    return { text: '', images: [] };
  }
}

function getExtFromContentType(contentType: string): string {
  if (contentType === 'image/png') return 'png';
  if (contentType === 'image/gif') return 'gif';
  if (contentType === 'image/webp') return 'webp';
  return 'jpg';
}

function getImageMediaType(filename: string): string {
  const ext = filename.toLowerCase().split('.').pop();
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'png') return 'image/png';
  if (ext === 'gif') return 'image/gif';
  if (ext === 'webp') return 'image/webp';
  return 'image/jpeg';
}

interface EpubItem {
  id: string;
  label: string;
  isVolume?: boolean;
  volume?: string;
  ch?: ChapterMeta;
}

function generateContentOpf(
  config: ProjectConfig,
  items: EpubItem[],
  hasCover: boolean,
  imageFiles: string[],
): string {
  const manifestItems = items
    .map((item) => `<item id="${item.id}" href="${item.id}.xhtml" media-type="application/xhtml+xml"/>`)
    .join('\n    ');

  const spineItems = items
    .map((item) => `<itemref idref="${item.id}"/>`)
    .join('\n    ');

  const coverItem = hasCover
    ? `<item id="cover-image" href="cover.jpg" media-type="image/jpeg" properties="cover-image"/>`
    : '';

  const imageItems = imageFiles
    .map((imgRelPath) => {
      const mediaType = getImageMediaType(imgRelPath);
      const id = `img_${imgRelPath.replace(/[^a-zA-Z0-9]/g, '_')}`;
      return `<item id="${id}" href="images/${imgRelPath}" media-type="${mediaType}"/>`;
    })
    .join('\n    ');

  return `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" unique-identifier="bookid" version="2.0">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title>${escapeXml(config.title)}</dc:title>
    <dc:creator>${escapeXml(config.author ?? 'Невідомий автор')}</dc:creator>
    <dc:language>uk</dc:language>
    <dc:identifier id="bookid">${config.id}</dc:identifier>
  </metadata>
  <manifest>
    <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
    <item id="css" href="styles.css" media-type="text/css"/>
    ${coverItem}
    ${imageItems}
    ${manifestItems}
  </manifest>
  <spine toc="ncx">
    ${spineItems}
  </spine>
</package>`;
}

function generateTocNcx(config: ProjectConfig, items: EpubItem[]): string {
  const navPoints = items
    .map(
      (item, i) => `<navPoint id="navPoint-${i + 1}" playOrder="${i + 1}">
      <navLabel><text>${escapeXml(item.label)}</text></navLabel>
      <content src="${item.id}.xhtml"/>
    </navPoint>`,
    )
    .join('\n    ');

  return `<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
  <head>
    <meta name="dtb:uid" content="${config.id}"/>
  </head>
  <docTitle><text>${escapeXml(config.title)}</text></docTitle>
  <navMap>
    ${navPoints}
  </navMap>
</ncx>`;
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

export async function buildEpub(projectDir: string, config: ProjectConfig): Promise<string> {
  const translatedChapters = config.chapters.filter((ch) => ch.status === 'translated');
  if (translatedChapters.length === 0) throw new Error('Немає перекладених розділів');

  const imagesDir = path.join(projectDir, 'images');
  const items: EpubItem[] = [];
  const allImageFiles: string[] = [];

  function addImageFile(relPath: string) {
    if (!allImageFiles.includes(relPath)) allImageFiles.push(relPath);
  }

  // Group by volume
  const volumeGroups = new Map<string, ChapterMeta[]>();
  const noVolume: ChapterMeta[] = [];

  for (const ch of translatedChapters) {
    if (ch.volume) {
      if (!volumeGroups.has(ch.volume)) volumeGroups.set(ch.volume, []);
      volumeGroups.get(ch.volume)!.push(ch);
    } else {
      noVolume.push(ch);
    }
  }

  // Build items list: volumes first, then no-volume chapters
  for (const vol of [...volumeGroups.keys()].sort()) {
    // Collect volume gallery images
    const volImgDir = path.join(imagesDir, `vol${vol}`);
    try {
      const volFiles = await fs.readdir(volImgDir);
      for (const f of volFiles.sort()) {
        if (/\.(jpg|jpeg|png|gif|webp)$/i.test(f)) {
          addImageFile(`vol${vol}/${f}`);
        }
      }
    } catch { /* no gallery */ }

    items.push({ id: `vol${vol}`, label: `Том ${vol}`, isVolume: true, volume: vol });

    for (const ch of volumeGroups.get(vol)!) {
      const chCoverName = `ch${ch.number}_cover.jpg`;
      if (await fileExists(path.join(imagesDir, chCoverName))) addImageFile(chCoverName);
      items.push({ id: `ch${ch.number}`, label: ch.title ? `Розділ ${ch.number}: ${ch.title}` : `Розділ ${ch.number}`, ch });
    }
  }

  for (const ch of noVolume) {
    const chCoverName = `ch${ch.number}_cover.jpg`;
    if (await fileExists(path.join(imagesDir, chCoverName))) addImageFile(chCoverName);
    items.push({ id: `ch${ch.number}`, label: ch.title ? `Розділ ${ch.number}: ${ch.title}` : `Розділ ${ch.number}`, ch });
  }

  const zip = new JSZip();
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
  zip.file(
    'META-INF/container.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`,
  );

  // Cover
  const coverPath = path.join(imagesDir, 'cover.jpg');
  const hasCover = await fileExists(coverPath);
  if (hasCover) zip.file('OEBPS/cover.jpg', await fs.readFile(coverPath));

  zip.file('OEBPS/styles.css', generateStyles());

  // XHTML files — docx-embedded images are added to zip here, disk images tracked for later
  for (const item of items) {
    if (item.isVolume) {
      zip.file(`OEBPS/${item.id}.xhtml`, generateVolumeXhtml(item.volume!));
    } else if (item.ch) {
      const { text: content, images: docxImages } = await readChapterContent(projectDir, item.ch.number);

      // Embed docx-internal images directly into zip
      let docxImgMarkers = '';
      for (let i = 0; i < docxImages.length; i++) {
        const img = docxImages[i]!;
        const ext = getExtFromContentType(img.contentType);
        const imgName = `ch${item.ch.number}_docx_${i}.${ext}`;
        addImageFile(imgName);
        zip.file(`OEBPS/images/${imgName}`, img.buffer);
        docxImgMarkers += `{{IMAGE:${imgName}}}\n`;
      }

      const chCoverName = `ch${item.ch.number}_cover.jpg`;
      const coverMarker = allImageFiles.includes(chCoverName) ? `{{IMAGE:${chCoverName}}}\n` : '';
      const fullText = coverMarker + docxImgMarkers + content;

      zip.file(`OEBPS/${item.id}.xhtml`, txtToXhtml(item.ch.number, item.ch.title, fullText));
    }
  }

  // Disk images (gallery illustrations, chapter covers)
  for (const relPath of allImageFiles) {
    if (zip.files[`OEBPS/images/${relPath}`]) continue; // already added (docx-embedded)
    const fullPath = path.join(imagesDir, relPath);
    try {
      zip.file(`OEBPS/images/${relPath}`, await fs.readFile(fullPath));
    } catch { /* skip missing */ }
  }

  zip.file('OEBPS/content.opf', generateContentOpf(config, items, hasCover, allImageFiles));
  zip.file('OEBPS/toc.ncx', generateTocNcx(config, items));

  const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
  const safeTitle = config.title.replace(/[^a-zA-Z0-9а-яА-ЯіІїЇєЄ\s]/g, '').trim();
  const epubPath = path.join(projectDir, `${safeTitle}.epub`);
  await fs.writeFile(epubPath, buffer);

  return epubPath;
}
