import JSZip from 'jszip';
import fs from 'fs/promises';
import path from 'path';
import type { ProjectConfig, ChapterMeta } from '../utils/project.js';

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
  <h1>Розділ ${escapeXml(chapterNum)}: ${escapeXml(chapterTitle)}</h1>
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
      items.push({ id: `ch${ch.number}`, label: `Розділ ${ch.number}: ${ch.title}`, ch });
    }
  }

  for (const ch of noVolume) {
    const chCoverName = `ch${ch.number}_cover.jpg`;
    if (await fileExists(path.join(imagesDir, chCoverName))) addImageFile(chCoverName);
    items.push({ id: `ch${ch.number}`, label: `Розділ ${ch.number}: ${ch.title}`, ch });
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

  // Images
  for (const relPath of allImageFiles) {
    const fullPath = path.join(imagesDir, relPath);
    try {
      zip.file(`OEBPS/images/${relPath}`, await fs.readFile(fullPath));
    } catch { /* skip missing */ }
  }

  zip.file('OEBPS/styles.css', generateStyles());

  // XHTML files
  for (const item of items) {
    if (item.isVolume) {
      zip.file(`OEBPS/${item.id}.xhtml`, generateVolumeXhtml(item.volume!));
    } else if (item.ch) {
      const chapterPath = path.join(projectDir, 'chapters', `${item.ch.number}.txt`);
      let content = '';
      try {
        content = await fs.readFile(chapterPath, 'utf-8');
      } catch { /* empty chapter */ }

      const chCoverName = `ch${item.ch.number}_cover.jpg`;
      const textWithCover = allImageFiles.includes(chCoverName)
        ? `{{IMAGE:${chCoverName}}}\n${content}`
        : content;

      zip.file(`OEBPS/${item.id}.xhtml`, txtToXhtml(item.ch.number, item.ch.title, textWithCover));
    }
  }

  zip.file('OEBPS/content.opf', generateContentOpf(config, items, hasCover, allImageFiles));
  zip.file('OEBPS/toc.ncx', generateTocNcx(config, items));

  const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
  const safeTitle = config.title.replace(/[^a-zA-Z0-9а-яА-ЯіІїЇєЄ\s]/g, '').trim();
  const epubPath = path.join(projectDir, `${safeTitle}.epub`);
  await fs.writeFile(epubPath, buffer);

  return epubPath;
}
