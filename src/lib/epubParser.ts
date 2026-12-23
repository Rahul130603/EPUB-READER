import JSZip from 'jszip';
import type {
  AccessibilityInfo,
  EpubChapter,
  EpubMetadata,
  EpubTocItem,
  EpubType,
  ParsedEpub,
  SmilPar,
} from '../types/epub';

/** Normalize relative zip path (resolves ../ and ./ segments) */
function resolvePath(basePath: string, relativePath: string): string {
  if (!relativePath) return basePath;
  const cleanRel = relativePath.split('#')[0].split('?')[0];
  if (!cleanRel) return basePath;
  if (cleanRel.startsWith('http://') || cleanRel.startsWith('https://') || cleanRel.startsWith('data:')) {
    return cleanRel;
  }
  const baseParts = basePath.split('/');
  baseParts.pop(); // remove filename
  const relParts = cleanRel.replace(/^\//, '').split('/');
  for (const part of relParts) {
    if (part === '.' || part === '') continue;
    if (part === '..') baseParts.pop();
    else baseParts.push(part);
  }
  return baseParts.join('/');
}

/** Parse SMIL clock value (e.g. "00:00:04.500", "4.5s", "1200ms") into seconds */
function parseSmilTime(val: string | null): number {
  if (!val) return 0;
  const trimmed = val.trim();
  if (trimmed.endsWith('ms')) return parseFloat(trimmed) / 1000;
  if (trimmed.endsWith('s')) return parseFloat(trimmed);
  if (trimmed.includes(':')) {
    const parts = trimmed.split(':').map(Number);
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    if (parts.length === 2) return parts[0] * 60 + parts[1];
  }
  const num = parseFloat(trimmed);
  return Number.isFinite(num) ? num : 0;
}

function getMimeType(path: string): string {
  const ext = path.split('.').pop()?.toLowerCase() ?? '';
  switch (ext) {
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'png':
      return 'image/png';
    case 'gif':
      return 'image/gif';
    case 'webp':
      return 'image/webp';
    case 'svg':
      return 'image/svg+xml';
    case 'mp3':
      return 'audio/mpeg';
    case 'wav':
      return 'audio/wav';
    case 'm4a':
      return 'audio/mp4';
    case 'ogg':
      return 'audio/ogg';
    case 'mp4':
      return 'video/mp4';
    case 'css':
      return 'text/css';
    case 'js':
      return 'text/javascript';
    default:
      return 'application/octet-stream';
  }
}

function pickAccentForType(type: EpubType, seedTitle: string): string {
  const palette: Record<EpubType, string[]> = {
    reflowable: ['#586f5b', '#4b5d4e', '#6c584c', '#3d5a52'],
    'fixed-layout': ['#c2593a', '#a44a3f', '#b5654d', '#8c4338'],
    'media-overlay': ['#3b6978', '#466963', '#2e525c', '#5e8e82'],
    interactive: ['#9c6b30', '#7f5539', '#b08968', '#8f6b32'],
  };
  const choices = palette[type];
  let hash = 0;
  for (let i = 0; i < seedTitle.length; i++) hash = (hash * 31 + seedTitle.charCodeAt(i)) >>> 0;
  return choices[hash % choices.length];
}

function getZipFileCaseInsensitive(zip: JSZip, path: string): JSZip.JSZipObject | null {
  const exact = zip.file(path);
  if (exact) return exact;
  const decoded = decodeURIComponent(path);
  const exactDecoded = zip.file(decoded);
  if (exactDecoded) return exactDecoded;
  const target = decoded.toLowerCase();
  const match = Object.keys(zip.files).find((k) => k.toLowerCase() === target);
  return match ? zip.file(match) : null;
}

/** Parse an EPUB ArrayBuffer into structured chapters, TOC, SMIL overlays, and detected type */
export async function parseEpubFile(buffer: ArrayBuffer): Promise<ParsedEpub> {
  const zip = await JSZip.loadAsync(buffer);
  const domParser = new DOMParser();
  const blobUrls: string[] = [];
  const audioBlobs: Record<string, string> = {};

  // 1. Read META-INF/container.xml to locate OPF package file
  const containerFile = getZipFileCaseInsensitive(zip, 'META-INF/container.xml');
  if (!containerFile) {
    throw new Error('Invalid EPUB: missing META-INF/container.xml');
  }
  const containerXml = await containerFile.async('string');
  const containerDoc = domParser.parseFromString(containerXml, 'application/xml');
  const rootfileEl = containerDoc.querySelector('rootfile');
  const opfPath = rootfileEl?.getAttribute('full-path');
  if (!opfPath) {
    throw new Error('Invalid EPUB: could not locate OPF package path');
  }

  // 2. Parse OPF document
  const opfFile = getZipFileCaseInsensitive(zip, opfPath);
  if (!opfFile) {
    throw new Error(`Invalid EPUB: missing OPF file at ${opfPath}`);
  }
  const opfXml = await opfFile.async('string');
  const opfDoc = domParser.parseFromString(opfXml, 'application/xml');

  const getText = (selector: string): string => {
    const el = opfDoc.querySelector(selector);
    return el?.textContent?.trim() ?? '';
  };

  const getDcText = (localName: string): string => {
    const byNs = opfDoc.getElementsByTagNameNS('*', localName)[0]?.textContent?.trim();
    if (byNs) return byNs;
    const byTag = opfDoc.getElementsByTagName(`dc:${localName}`)[0]?.textContent?.trim();
    if (byTag) return byTag;
    return getText(`metadata > ${localName}`) || getText(localName);
  };

  // Check rendition:layout & EPUB Accessibility metadata
  let renditionLayout = 'reflowable' as 'reflowable' | 'pre-paginated';
  let renditionSpread = 'auto';
  const accessModes: string[] = [];
  const a11yFeatures: string[] = [];
  let a11yHazard: string | undefined;
  let a11ySummary: string | undefined;
  let conformsTo: string | undefined;

  opfDoc.querySelectorAll('meta').forEach((m) => {
    const prop = m.getAttribute('property') ?? '';
    const name = m.getAttribute('name') ?? '';
    const val = (m.textContent || m.getAttribute('content') || '').trim();
    if (prop === 'rendition:layout' && val === 'pre-paginated') {
      renditionLayout = 'pre-paginated';
    }
    if (prop === 'rendition:spread' && val) {
      renditionSpread = val;
    }
    if (name === 'fixed-layout' && val === 'true') {
      renditionLayout = 'pre-paginated';
    }
    if (prop === 'schema:accessMode' && val && !accessModes.includes(val)) {
      accessModes.push(val);
    }
    if (prop === 'schema:accessibilityFeature' && val && !a11yFeatures.includes(val)) {
      a11yFeatures.push(val);
    }
    if (prop === 'schema:accessibilityHazard' && val) {
      a11yHazard = val;
    }
    if (prop === 'schema:accessibilitySummary' && val) {
      a11ySummary = val;
    }
  });

  opfDoc.querySelectorAll('link[rel="dcterms:conformsTo"]').forEach((l) => {
    const href = l.getAttribute('href')?.trim();
    if (href) conformsTo = href;
  });

  const spineEl = opfDoc.querySelector('spine');
  const pageProgDir = (spineEl?.getAttribute('page-progression-direction') ?? 'default') as
    | 'ltr'
    | 'rtl'
    | 'default';

  const metadata: EpubMetadata = {
    title: getDcText('title') || 'Untitled Book',
    author: getDcText('creator') || 'Unknown Author',
    language: getDcText('language') || 'en',
    publisher: getDcText('publisher') || undefined,
    description: getDcText('description') || undefined,
    renditionLayout,
    renditionSpread,
    pageProgressionDirection: pageProgDir,
  };

  // 3. Build manifest map
  interface ManifestItem {
    id: string;
    href: string;
    mediaType: string;
    properties: string[];
    mediaOverlay?: string;
    fullPath: string;
  }
  const manifest = new Map<string, ManifestItem>();
  let coverHref: string | undefined;
  let navPath: string | undefined;
  let ncxPath: string | undefined;

  // Check EPUB 2 cover meta
  let coverMetaId: string | undefined;
  opfDoc.querySelectorAll('meta[name="cover"]').forEach((m) => {
    coverMetaId = m.getAttribute('content') ?? undefined;
  });

  opfDoc.querySelectorAll('manifest > item').forEach((item) => {
    const id = item.getAttribute('id') ?? '';
    const href = item.getAttribute('href') ?? '';
    const mediaType = item.getAttribute('media-type') ?? '';
    const propStr = item.getAttribute('properties') ?? '';
    const properties = propStr.split(/\s+/).filter(Boolean);
    const mediaOverlay = item.getAttribute('media-overlay') ?? undefined;
    const fullPath = resolvePath(opfPath, href);

    manifest.set(id, { id, href, mediaType, properties, mediaOverlay, fullPath });

    if (properties.includes('cover-image') || (coverMetaId && id === coverMetaId)) {
      coverHref = fullPath;
    }
    if (properties.includes('nav')) {
      navPath = fullPath;
    }
    if (mediaType === 'application/x-dtbncx+xml') {
      ncxPath = fullPath;
    }
  });

  // Extract cover image as data URL so it persists cleanly in IndexedDB
  let coverDataUrl: string | undefined;
  if (coverHref) {
    const coverFile = getZipFileCaseInsensitive(zip, coverHref);
    if (coverFile) {
      const b64 = await coverFile.async('base64');
      coverDataUrl = `data:${getMimeType(coverHref)};base64,${b64}`;
    }
  }

  // Helper to inline asset as data URL (safe inside srcdoc/sandboxed iframes)
  const dataUrlCache = new Map<string, string>();
  async function getAssetDataUrl(path: string): Promise<string | null> {
    if (dataUrlCache.has(path)) return dataUrlCache.get(path)!;
    const f = getZipFileCaseInsensitive(zip, path);
    if (!f) return null;
    const b64 = await f.async('base64');
    const url = `data:${getMimeType(path)};base64,${b64}`;
    dataUrlCache.set(path, url);
    return url;
  }

  // Helper to get audio blob URL (for HTMLAudioElement streaming)
  async function getAudioBlobUrl(path: string): Promise<string | null> {
    if (audioBlobs[path]) return audioBlobs[path];
    const f = getZipFileCaseInsensitive(zip, path);
    if (!f) return null;
    const blob = await f.async('blob');
    const typedBlob = new Blob([blob], { type: getMimeType(path) });
    const url = URL.createObjectURL(typedBlob);
    audioBlobs[path] = url;
    blobUrls.push(url);
    return url;
  }

  // 4. Parse spine chapters (skip non-linear items like nav.xhtml when linear="no")
  const spineRefs = Array.from(opfDoc.querySelectorAll('spine > itemref')).filter(
    (ref) => ref.getAttribute('linear')?.toLowerCase() !== 'no'
  );
  const chapters: EpubChapter[] = [];
  const detectedSet = new Set<EpubType>();
  let totalImages = 0;
  let totalImagesWithAlt = 0;
  let totalAriaLandmarks = 0;
  let hasLangTag = Boolean(metadata.language);

  for (let i = 0; i < spineRefs.length; i++) {
    const ref = spineRefs[i];
    const idref = ref.getAttribute('idref') ?? '';
    const refProps = (ref.getAttribute('properties') ?? '').split(/\s+/).filter(Boolean);
    const item = manifest.get(idref);
    if (!item) continue;

    const chapterFile = getZipFileCaseInsensitive(zip, item.fullPath);
    if (!chapterFile) continue;

    const rawHtml = await chapterFile.async('string');
    const isXml = item.mediaType.includes('xml');
    const doc = domParser.parseFromString(rawHtml, isXml ? 'application/xhtml+xml' : 'text/html');
    const parserError = doc.querySelector('parsererror');
    const finalDoc = parserError ? domParser.parseFromString(rawHtml, 'text/html') : doc;

    // Detect chapter features
    const hasScriptTag = finalDoc.querySelectorAll('script').length > 0;
    const hasScriptProp = item.properties.includes('scripted') || refProps.includes('scripted');
    const hasMath = finalDoc.querySelectorAll('math').length > 0 || item.properties.includes('mathml');
    const hasVideo = finalDoc.querySelectorAll('video').length > 0;
    const hasCanvas = finalDoc.querySelectorAll('canvas').length > 0;
    const hasInteractiveForm = finalDoc.querySelectorAll('input, button, select').length > 0;
    const isPrePaginated =
      renditionLayout === 'pre-paginated' || refProps.includes('rendition:layout-pre-paginated');

    // Extract native Fixed-Layout viewport dimensions from <meta name="viewport"> or <svg viewBox>
    let viewportWidth: number | undefined;
    let viewportHeight: number | undefined;
    const vpMeta = finalDoc.querySelector('meta[name="viewport"]');
    if (vpMeta) {
      const content = vpMeta.getAttribute('content') ?? '';
      const wMatch = content.match(/width\s*=\s*(\d+(?:\.\d+)?)/i);
      const hMatch = content.match(/height\s*=\s*(\d+(?:\.\d+)?)/i);
      if (wMatch && hMatch) {
        viewportWidth = parseFloat(wMatch[1]);
        viewportHeight = parseFloat(hMatch[1]);
      }
    }
    if (!viewportWidth || !viewportHeight) {
      const svgEl = finalDoc.querySelector('svg[viewBox]');
      const vb = svgEl?.getAttribute('viewBox')?.trim().split(/[\s,]+/).map(Number);
      if (vb && vb.length === 4 && vb[2] > 0 && vb[3] > 0) {
        viewportWidth = vb[2];
        viewportHeight = vb[3];
      }
    }

    const detectedFeatures: string[] = [];
    if (hasScriptTag || hasScriptProp) detectedFeatures.push('JavaScript');
    if (hasMath) detectedFeatures.push('MathML');
    if (hasVideo) detectedFeatures.push('Video');
    if (hasCanvas) detectedFeatures.push('Canvas');
    if (hasInteractiveForm) detectedFeatures.push('Interactive Controls');
    if (isPrePaginated) detectedFeatures.push('Fixed-Layout');

    // Parse SMIL media overlay if present
    let smilPars: SmilPar[] = [];
    let smilPath: string | undefined;
    if (item.mediaOverlay) {
      const smilItem = manifest.get(item.mediaOverlay);
      if (smilItem) {
        smilPath = smilItem.fullPath;
        const smilFile = getZipFileCaseInsensitive(zip, smilItem.fullPath);
        if (smilFile) {
          const smilXml = await smilFile.async('string');
          const smilDoc = domParser.parseFromString(smilXml, 'application/xml');
          const pars = Array.from(smilDoc.querySelectorAll('par'));
          for (let pIdx = 0; pIdx < pars.length; pIdx++) {
            const par = pars[pIdx];
            const textEl = par.querySelector('text');
            const audioEl = par.querySelector('audio');
            if (!textEl || !audioEl) continue;
            const rawTextSrc = textEl.getAttribute('src') ?? '';
            const textId = rawTextSrc.includes('#') ? rawTextSrc.split('#')[1] : '';
            const rawAudioSrc = audioEl.getAttribute('src') ?? '';
            const audioPath = resolvePath(smilItem.fullPath, rawAudioSrc);
            await getAudioBlobUrl(audioPath);

            smilPars.push({
              id: par.getAttribute('id') ?? `par-${pIdx}`,
              textId,
              textSrc: rawTextSrc,
              audioSrc: audioPath,
              clipBegin: parseSmilTime(audioEl.getAttribute('clipBegin')),
              clipEnd: parseSmilTime(audioEl.getAttribute('clipEnd')),
            });
          }
          if (smilPars.length > 0) {
            detectedFeatures.push('Read-Aloud (SMIL)');
          }
        }
      }
    }

    // Inline relative CSS stylesheets
    const links = Array.from(finalDoc.querySelectorAll('link[rel="stylesheet"]'));
    for (const link of links) {
      const href = link.getAttribute('href');
      if (!href) continue;
      const cssPath = resolvePath(item.fullPath, href);
      const cssFile = getZipFileCaseInsensitive(zip, cssPath);
      if (cssFile) {
        const cssText = await cssFile.async('string');
        const styleEl = finalDoc.createElement('style');
        styleEl.textContent = cssText;
        link.replaceWith(styleEl);
      }
    }

    // Inline images (img[src], image[href], source[src]) & scan accessibility stats
    const imgs = Array.from(finalDoc.querySelectorAll('img'));
    for (const img of imgs) {
      totalImages += 1;
      const alt = img.getAttribute('alt')?.trim();
      if (alt) totalImagesWithAlt += 1;
      const src = img.getAttribute('src');
      if (!src || src.startsWith('data:') || src.startsWith('http')) continue;
      const imgPath = resolvePath(item.fullPath, src);
      const dataUrl = await getAssetDataUrl(imgPath);
      if (dataUrl) img.setAttribute('src', dataUrl);
    }
    totalAriaLandmarks += finalDoc.querySelectorAll('[role], main, aside, figure, nav').length;
    if (
      finalDoc.documentElement?.getAttribute('lang') ||
      finalDoc.documentElement?.getAttribute('xml:lang') ||
      finalDoc.querySelector('[lang], [xml\\:lang]')
    ) {
      hasLangTag = true;
    }

    // Extract title
    const heading = finalDoc.querySelector('h1, h2, title');
    const title = heading?.textContent?.trim() || `Chapter ${chapters.length + 1}`;

    const plainText = (finalDoc.body?.textContent ?? '').replace(/\s+/g, ' ').trim();

    if (isPrePaginated) detectedSet.add('fixed-layout');
    if (smilPars.length > 0) detectedSet.add('media-overlay');
    if (hasScriptTag || hasScriptProp || hasMath || hasVideo || hasCanvas) detectedSet.add('interactive');
    if (!isPrePaginated && smilPars.length === 0 && !hasScriptTag && !hasScriptProp) {
      detectedSet.add('reflowable');
    }

    // If a reflowable chapter is HUGE (> 120 KB HTML, e.g. whole book packed into 1 XHTML),
    // split it into crisp readable parts so CSS multi-column layout never hits browser width limits!
    const isHugeReflow =
      !isPrePaginated &&
      !hasScriptTag &&
      !hasScriptProp &&
      smilPars.length === 0 &&
      (finalDoc.body?.innerHTML.length ?? 0) > 120000;

    if (isHugeReflow && finalDoc.body) {
      // Unwrap single wrapper chain (<main><article><section>...) to reach block children
      let container: Element = finalDoc.body;
      while (
        container.children.length === 1 &&
        ['main', 'article', 'section', 'div'].includes(container.children[0].tagName.toLowerCase())
      ) {
        container = container.children[0];
      }
      const blocks = Array.from(container.children);
      if (blocks.length > 10) {
        const CHUNK_TARGET_CHARS = 38000;
        let currentHtml = '';
        let currentText = '';
        let partNum = 1;
        let partTitle = title;

        const flushPart = () => {
          if (!currentHtml.trim()) return;
          chapters.push({
            index: chapters.length,
            id: `${item.id}-part-${partNum}`,
            href: item.fullPath,
            title: partNum === 1 ? partTitle : `${title} (Part ${partNum})`,
            mediaType: item.mediaType,
            properties: [...item.properties, ...refProps],
            hasScript: false,
            hasMediaOverlay: false,
            smilPath,
            smilPars: [],
            isPrePaginated: false,
            viewportWidth,
            viewportHeight,
            detectedFeatures,
            htmlContent: currentHtml,
            plainText: currentText.replace(/\s+/g, ' ').trim(),
          });
          partNum += 1;
          currentHtml = '';
          currentText = '';
        };

        for (const block of blocks) {
          const bHtml = block.outerHTML;
          const bText = block.textContent ?? '';
          const tag = block.tagName.toLowerCase();
          if (currentHtml.length > CHUNK_TARGET_CHARS && ['h1', 'h2', 'h3', 'section', 'p', 'figure'].includes(tag)) {
            flushPart();
            if (['h1', 'h2', 'h3'].includes(tag) && bText.trim()) {
              partTitle = bText.trim().slice(0, 64);
            }
          }
          currentHtml += bHtml;
          currentText += ' ' + bText;
        }
        flushPart();
        continue;
      }
    }

    // Standard chapter HTML
    const htmlContent = hasScriptTag || isPrePaginated
      ? finalDoc.documentElement.outerHTML
      : finalDoc.body?.innerHTML ?? rawHtml;

    chapters.push({
      index: chapters.length,
      id: item.id,
      href: item.fullPath,
      title,
      mediaType: item.mediaType,
      properties: [...item.properties, ...refProps],
      hasScript: hasScriptTag || hasScriptProp || hasCanvas || hasVideo || hasMath,
      hasMediaOverlay: smilPars.length > 0,
      smilPath,
      smilPars,
      isPrePaginated,
      viewportWidth,
      viewportHeight,
      detectedFeatures,
      htmlContent,
      plainText,
    });
  }

  // Determine primary EPUB type (priority: media-overlay -> interactive -> fixed-layout -> reflowable)
  let primaryType: EpubType = 'reflowable';
  if (chapters.some((c) => c.hasMediaOverlay)) {
    primaryType = 'media-overlay';
  } else if (chapters.some((c) => c.hasScript)) {
    primaryType = 'interactive';
  } else if (renditionLayout === 'pre-paginated' || chapters.some((c) => c.isPrePaginated)) {
    primaryType = 'fixed-layout';
  }
  const detectedTypes = Array.from(detectedSet);
  if (detectedTypes.length === 0) detectedTypes.push(primaryType);

  // 5. Parse TOC (prefer EPUB 3 nav.xhtml, fallback to EPUB 2 NCX, fallback to chapters)
  const toc: EpubTocItem[] = [];
  // Check TOC mapping using both exact href and target element IDs (supports split giant chapters)
  const hrefToChapterIdx = new Map<string, number>();
  chapters.forEach((ch) => {
    if (!hrefToChapterIdx.has(ch.href.toLowerCase())) {
      hrefToChapterIdx.set(ch.href.toLowerCase(), ch.index);
    }
  });

  if (navPath) {
    const navFile = getZipFileCaseInsensitive(zip, navPath);
    if (navFile) {
      const navHtml = await navFile.async('string');
      const navDoc = domParser.parseFromString(navHtml, 'application/xhtml+xml');
      const tocNav =
        navDoc.querySelector('nav[*|type="toc"]') || navDoc.querySelector('nav');
      tocNav?.querySelectorAll('ol > li > a').forEach((a, idx) => {
        const href = a.getAttribute('href') ?? '';
        const frag = href.includes('#') ? href.split('#')[1] : '';
        const fullHref = resolvePath(navPath!, href);
        let chapterIndex = hrefToChapterIdx.get(fullHref.toLowerCase()) ?? 0;
        if (frag) {
          const fragMatch = chapters.findIndex(
            (c) =>
              c.href.toLowerCase() === fullHref.toLowerCase() &&
              c.htmlContent.includes(`id="${frag}"`)
          );
          if (fragMatch !== -1) chapterIndex = fragMatch;
        }
        toc.push({
          id: `toc-${idx}`,
          label: a.textContent?.trim() || `Section ${idx + 1}`,
          href: frag ? `${fullHref}#${frag}` : fullHref,
          chapterIndex,
        });
      });
    }
  }

  if (toc.length === 0 && ncxPath) {
    const ncxFile = getZipFileCaseInsensitive(zip, ncxPath);
    if (ncxFile) {
      const ncxXml = await ncxFile.async('string');
      const ncxDoc = domParser.parseFromString(ncxXml, 'application/xml');
      ncxDoc.querySelectorAll('navMap > navPoint').forEach((np, idx) => {
        const label = np.querySelector('navLabel > text')?.textContent?.trim() || `Section ${idx + 1}`;
        const src = np.querySelector('content')?.getAttribute('src') ?? '';
        const fullHref = resolvePath(ncxPath!, src);
        const chapterIndex = hrefToChapterIdx.get(fullHref.toLowerCase()) ?? 0;
        toc.push({ id: `ncx-${idx}`, label, href: fullHref, chapterIndex });
      });
    }
  }

  if (toc.length === 0) {
    chapters.forEach((ch) => {
      toc.push({
        id: `ch-${ch.index}`,
        label: ch.title,
        href: ch.href,
        chapterIndex: ch.index,
      });
    });
  }

  const accentColor = pickAccentForType(primaryType, metadata.title);
  const accessibility: AccessibilityInfo = {
    isAccessible: Boolean(conformsTo || a11yFeatures.length >= 2 || a11ySummary),
    conformsTo,
    accessModes,
    features: a11yFeatures,
    hazard: a11yHazard,
    summary: a11ySummary,
    imageCount: totalImages,
    imagesWithAlt: totalImagesWithAlt,
    ariaLandmarkCount: totalAriaLandmarks,
    hasLangTag,
  };

  return {
    metadata,
    primaryType,
    detectedTypes,
    accessibility,
    coverDataUrl,
    accentColor,
    chapters,
    toc,
    audioBlobs,
    blobUrls,
  };
}
