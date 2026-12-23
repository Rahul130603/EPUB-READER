import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Accessibility,
  ArrowLeft,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Moon,
  ShieldCheck,
  Sun,
  X,
} from 'lucide-react';
import type {
  EpubBookmark,
  EpubType,
  LibraryBookRecord,
  ParsedEpub,
  ReaderSettings,
} from '../types/epub';
import { MorphingDock } from './MorphingDock';
import { ReaderDrawer } from './ReaderDrawer';
import { EPUB_TYPE_META, EpubTypeIcon } from './TypeBadge';

interface AdaptiveReaderProps {
  book: LibraryBookRecord;
  parsed: ParsedEpub;
  settings: ReaderSettings;
  onUpdateSettings: (patch: Partial<ReaderSettings>) => void;
  onBack: () => void;
  onSaveProgress: (chapterIndex: number, scrollRatio: number, progressPercent: number) => void;
  onUpdateBookmarks: (bookmarks: EpubBookmark[]) => void;
}

const SPEED_STEPS = [0.75, 1, 1.25, 1.5, 2];

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export const AdaptiveReader: React.FC<AdaptiveReaderProps> = ({
  book,
  parsed,
  settings,
  onUpdateSettings,
  onBack,
  onSaveProgress,
  onUpdateBookmarks,
}) => {
  const [chapterIndex, setChapterIndex] = useState(
    Math.min(book.lastChapterIndex, Math.max(0, parsed.chapters.length - 1))
  );
  const [scrollRatio, setScrollRatio] = useState(book.lastScrollRatio || 0);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<'toc' | 'search' | 'bookmarks'>('toc');
  const [bookmarks, setBookmarks] = useState<EpubBookmark[]>(book.bookmarks ?? []);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showA11yPanel, setShowA11yPanel] = useState(false);
  const [spokenAnnouncement, setSpokenAnnouncement] = useState<string | null>(null);

  // Fixed-layout state & auto-fit stage measurement
  const [fxlSpread, setFxlSpread] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth > 768 : true
  );
  const [fxlRtl, setFxlRtl] = useState(parsed.metadata.pageProgressionDirection === 'rtl');
  const [fxlZoom, setFxlZoom] = useState(1);
  const fxlStageRef = useRef<HTMLDivElement>(null);
  const [fxlStageSize, setFxlStageSize] = useState({ width: 900, height: 600 });
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  // Media Overlay (SMIL) state
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [audioCurrentTime, setAudioCurrentTime] = useState(0);
  const [activeSmilId, setActiveSmilId] = useState<string | null>(null);
  const ttsIndexRef = useRef(0);
  const ttsActiveRef = useRef(false);

  // Interactive reset key
  const [iframeKey, setIframeKey] = useState(0);

  const scrollAreaRef = useRef<HTMLDivElement>(null);
  const articleRef = useRef<HTMLElement>(null);
  const spreadViewportRef = useRef<HTMLDivElement>(null);
  const spreadColumnsRef = useRef<HTMLElement>(null);

  // Reflowable horizontal spread pagination state
  const [spreadIndex, setSpreadIndex] = useState(0);
  const [totalSpreads, setTotalSpreads] = useState(1);
  const [spreadStride, setSpreadStride] = useState(0);
  const jumpToLastSpreadRef = useRef(false);
  const wheelCooldownRef = useRef(0);

  const chapter = parsed.chapters[chapterIndex];
  const totalChapters = Math.max(1, parsed.chapters.length);

  // Active mode dynamically adapts to the current chapter's actual features
  const activeMode: EpubType = useMemo(() => {
    if (!chapter) return parsed.primaryType;
    if (chapter.hasMediaOverlay) return 'media-overlay';
    if (chapter.hasScript) return 'interactive';
    if (chapter.isPrePaginated) return 'fixed-layout';
    return 'reflowable';
  }, [chapter, parsed.primaryType]);

  const useTtsForBook = useMemo(
    () => Boolean(book.isDemo && activeMode === 'media-overlay'),
    [book.isDemo, activeMode]
  );

  const isSpreadPaginated = activeMode === 'reflowable' && settings.viewMode === 'page';

  // Measure available FXL stage space so Fixed-Layout pages fit perfectly with zero clipping
  useEffect(() => {
    if (activeMode !== 'fixed-layout') return;
    const el = fxlStageRef.current;
    if (!el) return;
    const update = () => {
      const isPhone = window.innerWidth <= 768;
      const padX = isPhone ? 24 : 128;
      const padY = isPhone ? 148 : 160;
      const w = Math.max(180, el.clientWidth - padX);
      const h = Math.max(200, el.clientHeight - padY);
      setFxlStageSize({ width: w, height: h });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [activeMode]);

  // Progress calculation
  const overallProgress = useMemo(() => {
    const base = chapterIndex / totalChapters;
    const within = isSpreadPaginated
      ? (spreadIndex + 1) / Math.max(1, totalSpreads) / totalChapters
      : (activeMode === 'reflowable' ? scrollRatio : 1) / totalChapters;
    return Math.min(100, Math.max(0, Math.round((base + within) * 100)));
  }, [chapterIndex, totalChapters, scrollRatio, activeMode, isSpreadPaginated, spreadIndex, totalSpreads]);

  useEffect(() => {
    onSaveProgress(chapterIndex, scrollRatio, overallProgress);
  }, [chapterIndex, overallProgress]);

  // Measure horizontal CSS multi-column spreads whenever chapter, size, font, or window changes
  const measureSpreads = useCallback(() => {
    const viewport = spreadViewportRef.current;
    const columns = spreadColumnsRef.current;
    if (!viewport || !columns) return;

    const colGap = window.innerWidth <= 960 ? 32 : 72;
    const vpWidth = viewport.clientWidth;
    if (vpWidth <= 0) return;

    const stride = vpWidth + colGap;
    const contentWidth = columns.scrollWidth;
    const count = Math.max(1, Math.ceil((contentWidth + colGap) / stride));

    setSpreadStride(stride);
    setTotalSpreads(count);

    if (jumpToLastSpreadRef.current) {
      jumpToLastSpreadRef.current = false;
      setSpreadIndex(Math.max(0, count - 1));
    } else {
      setSpreadIndex((prev) => Math.min(prev, count - 1));
    }
  }, []);

  useEffect(() => {
    if (!isSpreadPaginated) return;
    const raf = requestAnimationFrame(measureSpreads);
    const timer = window.setTimeout(measureSpreads, 180);

    const ro = new ResizeObserver(() => measureSpreads());
    if (spreadViewportRef.current) ro.observe(spreadViewportRef.current);

    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
      ro.disconnect();
    };
  }, [isSpreadPaginated, chapterIndex, settings.fontSize, settings.lineHeight, settings.fontFamily, measureSpreads]);

  // Reset scroll & stop audio when chapter changes
  useEffect(() => {
    if (scrollAreaRef.current) {
      scrollAreaRef.current.scrollTop = 0;
    }
    setScrollRatio(0);
    if (!jumpToLastSpreadRef.current) {
      setSpreadIndex(0);
    }
    setIsPlaying(false);
    setActiveSmilId(null);
    setSpokenAnnouncement(null);
    ttsActiveRef.current = false;
    window.speechSynthesis?.cancel();
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
  }, [chapterIndex]);

  // Stop speech cleanly on unmount
  useEffect(() => {
    return () => {
      ttsActiveRef.current = false;
      window.speechSynthesis?.cancel();
    };
  }, []);

  const goNext = useCallback(() => {
    if (ttsActiveRef.current) {
      ttsActiveRef.current = false;
      window.speechSynthesis?.cancel();
      setIsPlaying(false);
      setSpokenAnnouncement(null);
    }
    if (isSpreadPaginated) {
      if (spreadIndex < totalSpreads - 1) {
        setSpreadIndex((s) => s + 1);
      } else if (chapterIndex < totalChapters - 1) {
        jumpToLastSpreadRef.current = false;
        setChapterIndex((i) => i + 1);
      }
      return;
    }
    const step = activeMode === 'fixed-layout' && fxlSpread ? 2 : 1;
    setChapterIndex((i) => Math.min(totalChapters - 1, i + step));
  }, [isSpreadPaginated, spreadIndex, totalSpreads, chapterIndex, totalChapters, activeMode, fxlSpread]);

  const goPrev = useCallback(() => {
    if (ttsActiveRef.current) {
      ttsActiveRef.current = false;
      window.speechSynthesis?.cancel();
      setIsPlaying(false);
      setSpokenAnnouncement(null);
    }
    if (isSpreadPaginated) {
      if (spreadIndex > 0) {
        setSpreadIndex((s) => s - 1);
      } else if (chapterIndex > 0) {
        jumpToLastSpreadRef.current = true;
        setChapterIndex((i) => i - 1);
      }
      return;
    }
    const step = activeMode === 'fixed-layout' && fxlSpread ? 2 : 1;
    setChapterIndex((i) => Math.max(0, i - step));
  }, [isSpreadPaginated, spreadIndex, chapterIndex, activeMode, fxlSpread]);

  const handleSpreadWheel = (e: React.WheelEvent) => {
    if (!isSpreadPaginated) return;
    const now = Date.now();
    if (now - wheelCooldownRef.current < 320) return;
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (Math.abs(delta) < 18) return;
    wheelCooldownRef.current = now;
    if (delta > 0) goNext();
    else goPrev();
  };

  // Touch swipe page turning for phones & tablets
  const handleTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    if (!t) return;
    touchStartRef.current = { x: t.clientX, y: t.clientY };
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    const start = touchStartRef.current;
    const t = e.changedTouches[0];
    touchStartRef.current = null;
    if (!start || !t) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
    if (dx < 0) goNext();
    else goPrev();
  };

  // Keyboard navigation
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (drawerOpen) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'ArrowRight') {
        goNext();
      } else if (e.key === 'ArrowLeft') {
        goPrev();
      } else if (e.key === 'Escape' && isFullscreen) {
        document.exitFullscreen?.();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen, goNext, goPrev, isFullscreen]);

  // SMIL audio source URL for current chapter
  const chapterAudioUrl = useMemo(() => {
    if (!chapter?.smilPars.length) return null;
    const firstAudioPath = chapter.smilPars[0].audioSrc;
    return parsed.audioBlobs[firstAudioPath] ?? null;
  }, [chapter, parsed.audioBlobs]);

  // Sync SMIL highlighting while audio plays
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !chapter?.smilPars.length) return;
    audio.playbackRate = playbackRate;

    const handleTime = () => {
      const t = audio.currentTime;
      setAudioCurrentTime(t);
      const match = chapter.smilPars.find((p) => t >= p.clipBegin && t < p.clipEnd);
      setActiveSmilId(match?.textId ?? null);
    };
    const handleEnded = () => {
      setIsPlaying(false);
      setActiveSmilId(null);
    };

    audio.addEventListener('timeupdate', handleTime);
    audio.addEventListener('ended', handleEnded);
    return () => {
      audio.removeEventListener('timeupdate', handleTime);
      audio.removeEventListener('ended', handleEnded);
    };
  }, [chapter, playbackRate, chapterAudioUrl]);

  // Apply ink-sweep highlight class directly to SMIL target element inside rendered HTML
  useEffect(() => {
    const root = articleRef.current;
    if (!root || activeMode !== 'media-overlay' || !chapter) return;

    root.querySelectorAll('.smil-active').forEach((el) => el.classList.remove('smil-active'));
    chapter.smilPars.forEach((par) => {
      if (!par.textId) return;
      const el = root.querySelector(`#${CSS.escape(par.textId)}`);
      if (el) {
        el.classList.add('smil-clickable');
        if (par.textId === activeSmilId) {
          el.classList.add('smil-active');
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }
    });
  }, [activeSmilId, activeMode, chapter]);

  // Speak SMIL segments using browser Web Speech API (used for demo book so real voice plays!)
  const speakFromIndex = useCallback(
    (startIdx: number) => {
      if (!chapter?.smilPars.length || !('speechSynthesis' in window)) return;
      window.speechSynthesis.cancel();
      ttsActiveRef.current = true;
      ttsIndexRef.current = startIdx;
      setIsPlaying(true);

      const speakNext = (idx: number) => {
        if (!ttsActiveRef.current || idx >= chapter.smilPars.length) {
          ttsActiveRef.current = false;
          setIsPlaying(false);
          setActiveSmilId(null);
          return;
        }
        const par = chapter.smilPars[idx];
        const el = articleRef.current?.querySelector(`#${CSS.escape(par.textId)}`);
        const text = el?.textContent?.trim() ?? '';
        setActiveSmilId(par.textId);
        setAudioCurrentTime(par.clipBegin);
        ttsIndexRef.current = idx;

        if (!text) {
          speakNext(idx + 1);
          return;
        }

        const utter = new SpeechSynthesisUtterance(text);
        utter.rate = playbackRate;
        utter.lang = parsed.metadata.language || 'en-US';
        utter.onend = () => {
          if (ttsActiveRef.current) speakNext(idx + 1);
        };
        utter.onerror = () => {
          ttsActiveRef.current = false;
          setIsPlaying(false);
        };
        window.speechSynthesis.speak(utter);
      };

      speakNext(startIdx);
    },
    [chapter, playbackRate, parsed.metadata.language]
  );

  // Intercept internal EPUB links (TOC / footnote / chapter links) so browser never navigates away,
  // and handle Media Overlay sentence-click audio seeking.
  const handleArticleClick = useCallback(
    (e: React.MouseEvent<HTMLElement>) => {
      const anchor = (e.target as HTMLElement).closest('a[href]') as HTMLAnchorElement | null;
      if (anchor) {
        const rawHref = anchor.getAttribute('href') ?? '';
        if (rawHref && !rawHref.startsWith('http://') && !rawHref.startsWith('https://') && !rawHref.startsWith('mailto:')) {
          e.preventDefault();
          const [filePart, fragPart] = rawHref.split('#');
          if (fragPart) {
            const fragMatch = parsed.chapters.findIndex((c) =>
              c.htmlContent.includes(`id="${fragPart}"`)
            );
            if (fragMatch !== -1) {
              setChapterIndex(fragMatch);
              return;
            }
          }
          if (filePart) {
            const targetName = filePart.split('/').pop()?.toLowerCase() ?? '';
            const matchIdx = parsed.chapters.findIndex(
              (c) =>
                c.href.toLowerCase().endsWith(filePart.toLowerCase()) ||
                c.href.split('/').pop()?.toLowerCase() === targetName
            );
            if (matchIdx !== -1) {
              setChapterIndex(matchIdx);
              return;
            }
          }
          return;
        }
      }

      if (activeMode !== 'media-overlay' || !chapter?.smilPars.length) return;
      const target = (e.target as HTMLElement).closest('[id]');
      if (!target) return;
      const parIdx = chapter.smilPars.findIndex((p) => p.textId === target.id);
      if (parIdx === -1) return;

      if (useTtsForBook) {
        speakFromIndex(parIdx);
        return;
      }

      const par = chapter.smilPars[parIdx];
      if (audioRef.current) {
        audioRef.current.currentTime = par.clipBegin;
        audioRef.current.play().then(() => setIsPlaying(true)).catch(() => {});
        setActiveSmilId(par.textId);
      }
    },
    [activeMode, chapter, parsed.chapters, useTtsForBook, speakFromIndex]
  );

  // Built-in Accessible Screen Reader Voice (Web Speech API) for Reflowable & EPUB 3 Accessible books
  const speakReflowableChapter = useCallback(() => {
    const container = isSpreadPaginated ? spreadColumnsRef.current : articleRef.current;
    if (!container || !('speechSynthesis' in window)) return;

    window.speechSynthesis.cancel();
    container.querySelectorAll('.smil-active').forEach((el) => el.classList.remove('smil-active'));

    const isA11yBook = parsed.accessibility.isAccessible;
    const defaultLang = parsed.metadata.language || 'en-US';
    const availableVoices = window.speechSynthesis.getVoices();

    const pickVoice = (langCode: string): SpeechSynthesisVoice | undefined => {
      const target = langCode.toLowerCase();
      return (
        availableVoices.find((v) => v.lang.toLowerCase().startsWith(target.split('-')[0])) ||
        availableVoices.find((v) => v.default)
      );
    };

    const queue: Array<{ el: Element; text: string; lang: string; badge: string }> = [];
    const seen = new Set<Element>();
    const nodes = container.querySelectorAll(
      'h1, h2, h3, p, blockquote, li, img[alt], figcaption, aside, caption, table'
    );

    const pushItem = (el: Element, text: string, lang: string, badge: string) => {
      const cleaned = text.replace(/\s+/g, ' ').trim();
      if (!cleaned) return;
      queue.push({ el, text: cleaned, lang, badge });
    };

    nodes.forEach((node) => {
      if (seen.has(node)) return;
      const tag = node.tagName.toLowerCase();
      const nodeLang =
        node.getAttribute('lang') ||
        node.getAttribute('xml:lang') ||
        node.closest('[lang]')?.getAttribute('lang') ||
        defaultLang;

      // Skip paragraphs already announced inside an aside
      if (tag === 'p' && node.closest('aside')) return;

      if (tag === 'table') {
        seen.add(node);
        const cap = node.querySelector('caption')?.textContent?.trim();
        const headers = Array.from(node.querySelectorAll('thead th')).map(
          (th) => th.textContent?.trim() || ''
        );
        const rows = Array.from(node.querySelectorAll('tbody tr'));
        if (isA11yBook) {
          pushItem(
            node,
            `Table${cap ? `: ${cap}` : ''}. ${rows.length} rows, ${headers.length || 'multiple'} columns.`,
            nodeLang,
            'Table'
          );
          rows.forEach((row, rIdx) => {
            const cells = Array.from(row.querySelectorAll('td, th')).map((c) =>
              (c.textContent ?? '').replace(/\s+/g, ' ').trim()
            );
            const rowSpeech = cells
              .map((val, cIdx) => (headers[cIdx] ? `${headers[cIdx]}: ${val}` : val))
              .join('. ');
            pushItem(row, `Row ${rIdx + 1}. ${rowSpeech}`, nodeLang, `Table Row ${rIdx + 1}`);
          });
        } else {
          rows.forEach((row) => {
            pushItem(row, row.textContent ?? '', nodeLang, 'Table Row');
          });
        }
        return;
      }

      if (tag === 'caption') return;

      if (tag === 'img') {
        const alt = node.getAttribute('alt')?.trim();
        if (alt) {
          pushItem(node, `Graphic: ${alt}`, defaultLang, 'Graphic (Alt Text)');
        }
        return;
      }

      const txt = (node.textContent ?? '').replace(/\s+/g, ' ').trim();
      if (!txt) return;

      const isFootnote =
        node.getAttribute('role') === 'doc-footnote' ||
        node.getAttribute('epub:type') === 'footnote' ||
        Boolean(node.closest('[role="doc-endnotes"]'));

      if (tag === 'h1') {
        pushItem(node, isA11yBook ? `Heading level 1: ${txt}` : txt, nodeLang, 'Heading 1');
      } else if (tag === 'h2') {
        pushItem(node, isA11yBook ? `Heading level 2: ${txt}` : txt, nodeLang, 'Heading 2');
      } else if (tag === 'h3') {
        pushItem(node, isA11yBook ? `Heading level 3: ${txt}` : txt, nodeLang, 'Heading 3');
      } else if (tag === 'aside') {
        const label = node.getAttribute('aria-label') || 'Note';
        pushItem(node, isA11yBook ? `Note, ${label}: ${txt}` : txt, nodeLang, `Note · ${label}`);
      } else if (tag === 'figcaption') {
        pushItem(node, isA11yBook ? `Caption: ${txt}` : txt, nodeLang, 'Caption');
      } else if (tag === 'blockquote') {
        pushItem(node, isA11yBook ? `Quote: ${txt}` : txt, nodeLang, 'Quote');
      } else if (tag === 'li') {
        pushItem(node, isA11yBook ? `List item: ${txt}` : txt, nodeLang, 'List Item');
      } else if (isFootnote) {
        pushItem(node, isA11yBook ? `Footnote: ${txt}` : txt, nodeLang, 'Footnote');
      } else if (tag === 'p') {
        const isTamil = nodeLang.toLowerCase().startsWith('ta');
        const langBadge = isTamil ? 'Tamil · Paragraph' : 'Paragraph';
        const prefix = isA11yBook ? (isTamil ? 'தமிழ் பத்தி: ' : 'Paragraph: ') : '';
        pushItem(node, `${prefix}${txt}`, nodeLang, langBadge);
      } else {
        const langBadge = nodeLang.toLowerCase().startsWith('ta') ? 'Tamil' : 'Text';
        pushItem(node, txt, nodeLang, langBadge);
      }
    });

    if (queue.length === 0) return;

    // Start from the FIRST element visible on the currently displayed spread (never jump back to spread 1!)
    let startIdx = 0;
    if (isSpreadPaginated && spreadViewportRef.current && spreadColumnsRef.current && spreadStride > 0) {
      const colRect = spreadColumnsRef.current.getBoundingClientRect();
      const visibleLeft = spreadIndex * spreadStride;
      const firstVisible = queue.findIndex((item) => {
        const elRect = item.el.getBoundingClientRect();
        const relLeft = elRect.left - colRect.left;
        const relRight = elRect.right - colRect.left;
        return relRight > visibleLeft + 10 && relLeft >= visibleLeft - 40;
      });
      if (firstVisible !== -1) {
        startIdx = firstVisible;
      }
    }

    ttsActiveRef.current = true;
    setIsPlaying(true);

    const speakItem = (idx: number) => {
      container.querySelectorAll('.smil-active').forEach((el) => el.classList.remove('smil-active'));
      if (!ttsActiveRef.current || idx >= queue.length) {
        ttsActiveRef.current = false;
        setIsPlaying(false);
        setSpokenAnnouncement(null);
        return;
      }
      const item = queue[idx];
      item.el.classList.add('smil-active');

      // Auto-flip spread page or scroll so the currently spoken element is ALWAYS visible on screen!
      if (isSpreadPaginated && spreadViewportRef.current && spreadColumnsRef.current && spreadStride > 0) {
        const elRect = item.el.getBoundingClientRect();
        const colRect = spreadColumnsRef.current.getBoundingClientRect();
        const relLeft = elRect.left - colRect.left;
        if (Number.isFinite(relLeft) && relLeft >= 0) {
          const targetSpread = Math.min(totalSpreads - 1, Math.floor(relLeft / spreadStride));
          setSpreadIndex(targetSpread);
        }
      } else {
        item.el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      setSpokenAnnouncement(`${item.badge} — ${item.text}`);

      const utter = new SpeechSynthesisUtterance(item.text);
      utter.rate = playbackRate;
      const resolvedLang = item.lang.toLowerCase().startsWith('ta') ? 'ta-IN' : item.lang;
      utter.lang = resolvedLang;
      const voice = pickVoice(resolvedLang);
      if (voice) utter.voice = voice;

      utter.onend = () => {
        if (ttsActiveRef.current) speakItem(idx + 1);
      };
      utter.onerror = () => {
        ttsActiveRef.current = false;
        setIsPlaying(false);
        setSpokenAnnouncement(null);
      };
      window.speechSynthesis.speak(utter);
    };

    speakItem(startIdx);
  }, [isSpreadPaginated, parsed.accessibility.isAccessible, parsed.metadata.language, playbackRate, spreadIndex, spreadStride, totalSpreads]);

  const togglePlay = () => {
    if (activeMode === 'reflowable') {
      if (isPlaying) {
        ttsActiveRef.current = false;
        window.speechSynthesis?.cancel();
        spreadColumnsRef.current?.querySelectorAll('.smil-active').forEach((el) => el.classList.remove('smil-active'));
        articleRef.current?.querySelectorAll('.smil-active').forEach((el) => el.classList.remove('smil-active'));
        setIsPlaying(false);
        setSpokenAnnouncement(null);
      } else {
        speakReflowableChapter();
      }
      return;
    }
    if (useTtsForBook) {
      if (isPlaying) {
        ttsActiveRef.current = false;
        window.speechSynthesis?.cancel();
        setIsPlaying(false);
      } else {
        speakFromIndex(ttsIndexRef.current >= (chapter?.smilPars.length ?? 0) ? 0 : ttsIndexRef.current);
      }
      return;
    }
    const audio = audioRef.current;
    if (!audio) return;
    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      audio.play().then(() => setIsPlaying(true)).catch(() => {});
    }
  };

  const cycleSpeed = () => {
    const nextIdx = (SPEED_STEPS.indexOf(playbackRate) + 1) % SPEED_STEPS.length;
    setPlaybackRate(SPEED_STEPS[nextIdx]);
  };

  const handleScroll = () => {
    const el = scrollAreaRef.current;
    if (!el) return;
    const max = el.scrollHeight - el.clientHeight;
    const ratio = max > 0 ? Math.min(1, Math.max(0, el.scrollTop / max)) : 1;
    setScrollRatio(ratio);
  };

  const isCurrentBookmarked = bookmarks.some((b) => b.chapterIndex === chapterIndex);

  const toggleBookmark = () => {
    if (!chapter) return;
    let updated: EpubBookmark[];
    if (isCurrentBookmarked) {
      updated = bookmarks.filter((b) => b.chapterIndex !== chapterIndex);
    } else {
      updated = [
        {
          id: `bm-${Date.now()}`,
          chapterIndex,
          chapterTitle: chapter.title,
          scrollRatio,
          excerpt: chapter.plainText.slice(0, 96) + (chapter.plainText.length > 96 ? '…' : ''),
          createdAt: Date.now(),
        },
        ...bookmarks,
      ];
    }
    setBookmarks(updated);
    onUpdateBookmarks(updated);
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().then(() => setIsFullscreen(true)).catch(() => {});
    } else {
      document.exitFullscreen?.().then(() => setIsFullscreen(false)).catch(() => {});
    }
  };

  const fontClass =
    settings.fontFamily === 'tamil'
      ? 'font-tamil'
      : settings.fontFamily === 'sans'
      ? 'font-sans'
      : '';

  const canGoPrev = isSpreadPaginated ? spreadIndex > 0 || chapterIndex > 0 : chapterIndex > 0;
  const canGoNext = isSpreadPaginated
    ? spreadIndex < totalSpreads - 1 || chapterIndex < totalChapters - 1
    : chapterIndex < totalChapters - 1;

  return (
    <div className="reader-shell">
      {/* Hidden audio element for SMIL Read-Aloud */}
      {chapterAudioUrl && <audio ref={audioRef} src={chapterAudioUrl} preload="auto" />}

      {/* Thin Outer-Edge Progress Thread */}
      <div className="edge-progress-thread">
        <div
          className="edge-progress-fill"
          style={{ width: `${overallProgress}%`, background: parsed.accentColor }}
        />
      </div>

      {/* Minimal Floating Top Corners */}
      <div className="reader-corner-bar">
        <div className="reader-corner-group">
          <button className="corner-pill" onClick={onBack} title="Return to Spine Rail">
            <ArrowLeft size={14} />
            <span>Shelf</span>
          </button>
          {parsed.accessibility.isAccessible && activeMode === 'reflowable' ? (
            <button
              className={`corner-pill ${showA11yPanel ? 'active' : ''}`}
              onClick={() => setShowA11yPanel((s) => !s)}
              title="View EPUB 3 Accessibility report"
              style={{
                borderColor: 'var(--accent-secondary)',
                color: 'var(--accent-secondary)',
                fontWeight: 600,
              }}
            >
              <Accessibility size={13} />
              <span>EPUB 3 Accessible</span>
            </button>
          ) : (
            <>
              <span className="corner-pill" style={{ cursor: 'default', gap: 6 }}>
                <EpubTypeIcon type={activeMode} size={13} />
                <span>{EPUB_TYPE_META[activeMode].label}</span>
              </span>
              {parsed.accessibility.isAccessible && (
                <button
                  className={`corner-pill ${showA11yPanel ? 'active' : ''}`}
                  onClick={() => setShowA11yPanel((s) => !s)}
                  title="View EPUB 3 Accessibility report"
                  style={{
                    borderColor: 'var(--accent-secondary)',
                    color: 'var(--accent-secondary)',
                  }}
                >
                  <Accessibility size={13} />
                  <span>WCAG AA</span>
                </button>
              )}
            </>
          )}
          <span className="corner-chapter-meta">{chapter?.title}</span>
        </div>

        <div className="reader-corner-group">
          <button
            className={`corner-pill ${isCurrentBookmarked ? 'active' : ''}`}
            onClick={toggleBookmark}
            title={isCurrentBookmarked ? 'Remove bookmark' : 'Bookmark this section'}
          >
            <Bookmark size={14} fill={isCurrentBookmarked ? 'currentColor' : 'none'} />
          </button>
          <button
            className="corner-pill"
            onClick={() =>
              onUpdateSettings({
                theme: settings.theme === 'botanical' ? 'nocturne' : 'botanical',
              })
            }
            title="Toggle Day / Night theme"
          >
            {settings.theme === 'botanical' ? <Moon size={14} /> : <Sun size={14} />}
          </button>
        </div>
      </div>

      {/* STAGE 1 & 3: REFLOWABLE + READ-ALOUD (MEDIA OVERLAY) */}
      {(activeMode === 'reflowable' || activeMode === 'media-overlay') && chapter && (
        isSpreadPaginated ? (
          <div
            className="reflow-page-mode"
            onWheel={handleSpreadWheel}
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
          >
            <button
              className="page-turn-arrow prev"
              onClick={goPrev}
              disabled={!canGoPrev}
              aria-label="Previous spread"
              title="Previous page"
            >
              <ChevronLeft size={28} />
            </button>

            <div className="reflow-spread-viewport" ref={spreadViewportRef}>
              <article
                ref={spreadColumnsRef}
                className={`reflow-spread-columns ${fontClass}`}
                style={{
                  fontSize: `${settings.fontSize}px`,
                  lineHeight: settings.lineHeight,
                  transform: `translateX(-${spreadIndex * spreadStride}px)`,
                }}
                onClick={handleArticleClick}
                dangerouslySetInnerHTML={{ __html: chapter.htmlContent }}
              />
            </div>

            <button
              className="page-turn-arrow next"
              onClick={goNext}
              disabled={!canGoNext}
              aria-label="Next spread"
              title="Next page"
            >
              <ChevronRight size={28} />
            </button>
          </div>
        ) : (
          <div className="reflow-scroll-area" ref={scrollAreaRef} onScroll={handleScroll}>
            <article
              ref={articleRef}
              className={`reflow-article ${fontClass}`}
              style={{
                maxWidth: `${settings.maxWidth}px`,
                fontSize: `${settings.fontSize}px`,
                lineHeight: settings.lineHeight,
              }}
              onClick={handleArticleClick}
              dangerouslySetInnerHTML={{ __html: chapter.htmlContent }}
            />

            {activeMode === 'media-overlay' && (
              <div
                style={{
                  maxWidth: `${settings.maxWidth}px`,
                  margin: '28px auto 0',
                  padding: '12px 16px',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--bg-surface)',
                  fontSize: '0.8rem',
                  color: 'var(--fg-secondary)',
                }}
              >
                Tip: Tap any highlighted paragraph above to jump the SMIL audio straight to that moment.
              </div>
            )}

            <div className="chapter-end-nav" style={{ maxWidth: `${settings.maxWidth}px` }}>
              <button
                className="atelier-btn"
                disabled={chapterIndex <= 0}
                style={{ opacity: chapterIndex <= 0 ? 0.35 : 1 }}
                onClick={() => setChapterIndex((i) => Math.max(0, i - 1))}
              >
                <ChevronLeft size={15} />
                Previous Section
              </button>
              <button
                className="atelier-btn primary"
                disabled={chapterIndex >= totalChapters - 1}
                style={{ opacity: chapterIndex >= totalChapters - 1 ? 0.35 : 1 }}
                onClick={() => setChapterIndex((i) => Math.min(totalChapters - 1, i + 1))}
              >
                Next Section
                <ChevronRight size={15} />
              </button>
            </div>
          </div>
        )
      )}

      {/* STAGE 2: FIXED-LAYOUT (FXL) LIGHT-TABLE — EXACT AUTO-FIT SCALING */}
      {activeMode === 'fixed-layout' && chapter && (() => {
        const nextPage = fxlSpread ? parsed.chapters[chapterIndex + 1] : undefined;
        const pages = nextPage ? [chapter, nextPage] : [chapter];
        const gapPx = pages.length > 1 ? 8 : 0;

        // Calculate uniform fit scale so the whole page/spread fits cleanly inside the stage
        const maxNativeW = Math.max(...pages.map((p) => p.viewportWidth || 600));
        const maxNativeH = Math.max(...pages.map((p) => p.viewportHeight || 800));
        const totalNativeW = pages.reduce((sum, p) => sum + (p.viewportWidth || maxNativeW), 0);

        const fitScale = Math.min(
          (fxlStageSize.width - gapPx) / totalNativeW,
          fxlStageSize.height / maxNativeH
        );
        const appliedScale = Math.max(0.15, fitScale * fxlZoom);

        return (
          <div
            className="fxl-stage"
            ref={fxlStageRef}
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
          >
            <button
              className="page-turn-arrow prev"
              onClick={goPrev}
              disabled={!canGoPrev}
              aria-label="Previous page"
              title="Previous page"
            >
              <ChevronLeft size={28} />
            </button>

            <div className={`fxl-spread ${fxlSpread ? 'two-page' : ''} ${fxlRtl ? 'rtl' : ''}`}>
              {pages.map((pg, idx) => {
                const nw = pg.viewportWidth || maxNativeW;
                const nh = pg.viewportHeight || maxNativeH;
                const scaledW = Math.round(nw * appliedScale);
                const scaledH = Math.round(nh * appliedScale);
                return (
                  <div
                    key={`${pg.index}-${idx}`}
                    className="fxl-page-frame"
                    style={{ width: `${scaledW}px`, height: `${scaledH}px` }}
                  >
                    <iframe
                      title={`Page ${pg.index + 1}`}
                      sandbox="allow-same-origin"
                      srcDoc={pg.htmlContent}
                      scrolling="no"
                      style={{
                        width: `${nw}px`,
                        height: `${nh}px`,
                        transform: `scale(${appliedScale})`,
                      }}
                    />
                  </div>
                );
              })}
            </div>

            <button
              className="page-turn-arrow next"
              onClick={goNext}
              disabled={!canGoNext}
              aria-label="Next page"
              title="Next page"
            >
              <ChevronRight size={28} />
            </button>
          </div>
        );
      })()}

      {/* STAGE 4: INTERACTIVE / ENHANCED SANDBOXED EXHIBIT */}
      {activeMode === 'interactive' && chapter && (
        <div className="interactive-stage">
          <div className="interactive-plate">
            <div className="interactive-plate-bar">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <ShieldCheck size={13} color="var(--accent-primary)" />
                Sandboxed EPUB 3 Exhibit
              </span>
              <span>
                {chapter.detectedFeatures.length > 0
                  ? chapter.detectedFeatures.join(' • ')
                  : 'Interactive Content'}
              </span>
            </div>
            <iframe
              key={`${chapter.index}-${iframeKey}`}
              title={chapter.title}
              sandbox="allow-scripts"
              srcDoc={chapter.htmlContent}
            />
          </div>
        </div>
      )}

      {/* Live Screen Reader Announcement Caption */}
      {spokenAnnouncement && (
        <div className="sr-live-caption" aria-live="polite">
          <Accessibility size={14} style={{ flexShrink: 0, color: 'var(--accent-glow)' }} />
          <span>{spokenAnnouncement}</span>
        </div>
      )}

      {/* Morphing Floating Pill Dock */}
      <MorphingDock
        mode={activeMode}
        settings={settings}
        onUpdateSettings={onUpdateSettings}
        onOpenDrawer={(tab) => {
          setDrawerTab(tab);
          setDrawerOpen(true);
        }}
        chapterIndex={isSpreadPaginated ? spreadIndex : chapterIndex}
        chapterCount={isSpreadPaginated ? totalSpreads : totalChapters}
        onPrev={goPrev}
        onNext={goNext}
        canPrev={canGoPrev}
        canNext={canGoNext}
        pageLabel={
          isSpreadPaginated
            ? `Spread ${spreadIndex + 1}/${totalSpreads} · Ch ${chapterIndex + 1}`
            : undefined
        }
        fxlSpread={fxlSpread}
        onToggleSpread={() => setFxlSpread((s) => !s)}
        fxlRtl={fxlRtl}
        onToggleRtl={() => setFxlRtl((r) => !r)}
        fxlZoom={fxlZoom}
        onChangeZoom={setFxlZoom}
        isPlaying={isPlaying}
        onTogglePlay={togglePlay}
        playbackRate={playbackRate}
        onCycleSpeed={cycleSpeed}
        audioTimeLabel={formatTime(audioCurrentTime)}
        onResetInteractive={() => setIframeKey((k) => k + 1)}
        isFullscreen={isFullscreen}
        onToggleFullscreen={toggleFullscreen}
      />

      {/* EPUB 3 Accessibility Certificate Popover */}
      {showA11yPanel && (
        <div className="a11y-popover" role="dialog" aria-label="EPUB 3 Accessibility Info">
          <div className="a11y-popover-head">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontWeight: 600 }}>
              <Accessibility size={16} color="var(--accent-secondary)" />
              EPUB 3 Accessible
            </span>
            <button
              className="icon-btn"
              style={{ width: 28, height: 28 }}
              onClick={() => setShowA11yPanel(false)}
              aria-label="Close accessibility info"
            >
              <X size={14} />
            </button>
          </div>

          {parsed.accessibility.conformsTo && (
            <div className="a11y-cert-pill">
              <ShieldCheck size={13} />
              {parsed.accessibility.conformsTo.toLowerCase().includes('wcag-aa')
                ? 'WCAG 2.1 Level AA · EPUB Accessibility 1.0'
                : parsed.accessibility.conformsTo}
            </div>
          )}

          {parsed.accessibility.summary && (
            <p className="a11y-summary">{parsed.accessibility.summary}</p>
          )}

          <div className="a11y-stats-grid">
            <div className="a11y-stat">
              <strong>
                {parsed.accessibility.imagesWithAlt} / {parsed.accessibility.imageCount}
              </strong>
              <span>Images w/ Alt</span>
            </div>
            <div className="a11y-stat">
              <strong>{parsed.accessibility.ariaLandmarkCount}</strong>
              <span>ARIA Landmarks</span>
            </div>
            <div className="a11y-stat">
              <strong>{parsed.accessibility.hazard ?? 'none'}</strong>
              <span>Hazard</span>
            </div>
            <div className="a11y-stat">
              <strong>{parsed.accessibility.hasLangTag ? 'Tagged' : 'Missing'}</strong>
              <span>Language</span>
            </div>
          </div>

          {parsed.accessibility.features.length > 0 && (
            <div className="a11y-features">
              {parsed.accessibility.features.map((feat) => (
                <span key={feat} className="a11y-feat-chip">
                  {feat}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Side Drawer (TOC / Search / Bookmarks) */}
      <ReaderDrawer
        open={drawerOpen}
        initialTab={drawerTab}
        onClose={() => setDrawerOpen(false)}
        toc={parsed.toc}
        chapters={parsed.chapters}
        currentChapterIndex={chapterIndex}
        bookmarks={bookmarks}
        onJumpToChapter={(idx) => setChapterIndex(idx)}
        onJumpToBookmark={(bm) => setChapterIndex(bm.chapterIndex)}
        onRemoveBookmark={(id) => {
          const updated = bookmarks.filter((b) => b.id !== id);
          setBookmarks(updated);
          onUpdateBookmarks(updated);
        }}
      />
    </div>
  );
};
