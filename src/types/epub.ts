export type EpubType = 'reflowable' | 'fixed-layout' | 'media-overlay' | 'interactive';

export type ThemeMode = 'botanical' | 'nocturne';

export type FontFamilyChoice = 'literata' | 'tamil' | 'sans';

export interface EpubMetadata {
  title: string;
  author: string;
  language: string;
  publisher?: string;
  description?: string;
  identifier?: string;
  renditionLayout?: 'reflowable' | 'pre-paginated';
  renditionSpread?: string;
  pageProgressionDirection?: 'ltr' | 'rtl' | 'default';
}

export interface EpubTocItem {
  id: string;
  label: string;
  href: string;
  chapterIndex: number;
  subitems?: EpubTocItem[];
}

export interface SmilPar {
  id: string;
  textId: string;
  textSrc: string;
  audioSrc: string;
  clipBegin: number; // seconds
  clipEnd: number;   // seconds
}

export interface EpubChapter {
  index: number;
  id: string;
  href: string;
  title: string;
  mediaType: string;
  properties: string[];
  hasScript: boolean;
  hasMediaOverlay: boolean;
  smilPath?: string;
  smilPars: SmilPar[];
  isPrePaginated: boolean;
  viewportWidth?: number;
  viewportHeight?: number;
  detectedFeatures: string[];
  /** Self-contained HTML string with inlined CSS/images for rendering */
  htmlContent: string;
  /** Plain text for search & reading time */
  plainText: string;
}

export interface EpubBookmark {
  id: string;
  chapterIndex: number;
  chapterTitle: string;
  scrollRatio: number;
  excerpt: string;
  createdAt: number;
}

export interface AccessibilityInfo {
  isAccessible: boolean;
  conformsTo?: string;
  accessModes: string[];
  features: string[];
  hazard?: string;
  summary?: string;
  imageCount: number;
  imagesWithAlt: number;
  ariaLandmarkCount: number;
  hasLangTag: boolean;
}

export interface LibraryBookRecord {
  id: string;
  title: string;
  author: string;
  language: string;
  epubType: EpubType;
  detectedTypes: EpubType[];
  isAccessible?: boolean;
  coverDataUrl?: string;
  accentColor: string;
  chapterCount: number;
  lastChapterIndex: number;
  lastScrollRatio: number;
  progressPercent: number;
  bookmarks: EpubBookmark[];
  addedAt: number;
  lastReadAt: number;
  fileSize: number;
  isDemo?: boolean;
  data: ArrayBuffer;
}

export interface ParsedEpub {
  metadata: EpubMetadata;
  primaryType: EpubType;
  detectedTypes: EpubType[];
  accessibility: AccessibilityInfo;
  coverDataUrl?: string;
  accentColor: string;
  chapters: EpubChapter[];
  toc: EpubTocItem[];
  audioBlobs: Record<string, string>; // normalized zip path -> object URL
  blobUrls: string[];
}

export interface ReaderSettings {
  theme: ThemeMode;
  fontSize: number;      // px (14 - 28)
  lineHeight: number;    // 1.4 - 2.2
  maxWidth: number;      // px (560 - 880)
  fontFamily: FontFamilyChoice;
  viewMode: 'scroll' | 'page';
}
