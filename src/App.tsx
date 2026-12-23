import React, { useEffect, useState } from 'react';
import { AdaptiveReader } from './components/AdaptiveReader';
import { BrandLogoMark } from './components/BrandLogo';
import { SpineRailLibrary } from './components/SpineRailLibrary';
import { parseEpubFile } from './lib/epubParser';
import { generateDemoLibrary } from './lib/sampleBooks';
import {
  deleteBook,
  getAllBooks,
  loadReaderSettings,
  saveBook,
  saveReaderSettings,
  updateBookBookmarks,
  updateBookProgress,
} from './lib/storage';
import type { EpubBookmark, LibraryBookRecord, ParsedEpub, ReaderSettings } from './types/epub';

export const App: React.FC = () => {
  const [books, setBooks] = useState<LibraryBookRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [isImporting, setIsImporting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [activeBook, setActiveBook] = useState<LibraryBookRecord | null>(null);
  const [parsedEpub, setParsedEpub] = useState<ParsedEpub | null>(null);

  const [settings, setSettings] = useState<ReaderSettings>(() => loadReaderSettings());

  // Apply theme attribute to root html element
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', settings.theme);
    saveReaderSettings(settings);
  }, [settings]);

  // Load library from IndexedDB (seed 4 demo books on first visit)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        let existing = await getAllBooks();
        if (existing.length === 0) {
          const demos = await generateDemoLibrary();
          for (const d of demos) await saveBook(d);
          existing = demos;
        }
        if (!cancelled) setBooks(existing);
      } catch (err) {
        console.error(err);
        if (!cancelled) setErrorMsg('Could not initialize local library storage.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const updateSettings = (patch: Partial<ReaderSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  };

  const handleOpenBook = async (record: LibraryBookRecord) => {
    try {
      setErrorMsg(null);
      const parsed = await parseEpubFile(record.data);
      setActiveBook(record);
      setParsedEpub(parsed);
    } catch (err) {
      console.error(err);
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to parse this EPUB file.'
      );
    }
  };

  const handleCloseReader = () => {
    if (parsedEpub) {
      parsedEpub.blobUrls.forEach((url) => URL.revokeObjectURL(url));
    }
    setActiveBook(null);
    setParsedEpub(null);
    getAllBooks().then(setBooks).catch(() => {});
  };

  const handleImportFiles = async (files: FileList | File[]) => {
    setIsImporting(true);
    setErrorMsg(null);
    try {
      const list = Array.from(files);
      for (const file of list) {
        if (file.name.startsWith('._')) {
          const realName = file.name.slice(2);
          throw new Error(
            `"${file.name}" is a macOS metadata file from __MACOSX (not the book). Please select "${realName}" outside the __MACOSX folder.`
          );
        }
        if (!file.name.toLowerCase().endsWith('.epub')) {
          throw new Error(
            `"${file.name}" is not an .epub file. Please import a valid DRM-free .epub book.`
          );
        }
        if (file.size < 4) {
          throw new Error(`"${file.name}" appears empty or incomplete.`);
        }

        const buffer = await file.arrayBuffer();
        const header = new Uint8Array(buffer, 0, Math.min(16, buffer.byteLength));
        const isZip =
          header[0] === 0x50 &&
          header[1] === 0x4b &&
          (header[2] === 0x03 || header[2] === 0x05 || header[2] === 0x07);
        if (!isZip) {
          const textPeek = new TextDecoder('utf-8', { fatal: false }).decode(header).trim();
          const sizeKB = Math.max(1, Math.round(file.size / 1024));
          let reason = 'not a ZIP-based EPUB archive';
          if (textPeek.startsWith('%PDF')) reason = 'this is actually a PDF file renamed to .epub';
          else if (textPeek.toLowerCase().startsWith('<!doc') || textPeek.toLowerCase().startsWith('<html'))
            reason = 'this is an HTML webpage saved as .epub (incomplete download)';
          else if (header[0] === 0x52 && header[1] === 0x61 && header[2] === 0x72)
            reason = 'this is a RAR archive, not an EPUB';
          throw new Error(
            `"${file.name}" (${sizeKB} KB) could not be opened: ${reason}.`
          );
        }

        const parsed = await parseEpubFile(buffer);
        parsed.blobUrls.forEach((u) => URL.revokeObjectURL(u));

        const record: LibraryBookRecord = {
          id: `book-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          title: parsed.metadata.title,
          author: parsed.metadata.author,
          language: parsed.metadata.language,
          epubType: parsed.primaryType,
          detectedTypes: parsed.detectedTypes,
          isAccessible: parsed.accessibility.isAccessible,
          coverDataUrl: parsed.coverDataUrl,
          accentColor: parsed.accentColor,
          chapterCount: parsed.chapters.length,
          lastChapterIndex: 0,
          lastScrollRatio: 0,
          progressPercent: 0,
          bookmarks: [],
          addedAt: Date.now(),
          lastReadAt: Date.now(),
          fileSize: buffer.byteLength,
          data: buffer,
        };
        await saveBook(record);
      }
      const updated = await getAllBooks();
      setBooks(updated);
    } catch (err) {
      console.error(err);
      const rawMsg = err instanceof Error ? err.message : '';
      const friendly = rawMsg.includes('end of central directory')
        ? 'This file is corrupted, incomplete, or not a valid EPUB (ZIP) archive. Please try a different DRM-free .epub file.'
        : rawMsg || 'Import failed. Please ensure the file is a valid DRM-free .epub.';
      setErrorMsg(friendly);
    } finally {
      setIsImporting(false);
    }
  };

  const handleDeleteBook = async (id: string) => {
    await deleteBook(id);
    setBooks((prev) => prev.filter((b) => b.id !== id));
  };

  const handleSaveProgress = (
    chapterIndex: number,
    scrollRatio: number,
    progressPercent: number
  ) => {
    if (!activeBook) return;
    updateBookProgress(activeBook.id, chapterIndex, scrollRatio, progressPercent).catch(() => {});
    setBooks((prev) =>
      prev.map((b) =>
        b.id === activeBook.id
          ? {
              ...b,
              lastChapterIndex: chapterIndex,
              lastScrollRatio: scrollRatio,
              progressPercent,
              lastReadAt: Date.now(),
            }
          : b
      )
    );
  };

  const handleUpdateBookmarks = (bookmarks: EpubBookmark[]) => {
    if (!activeBook) return;
    updateBookBookmarks(activeBook.id, bookmarks).catch(() => {});
    setActiveBook((prev) => (prev ? { ...prev, bookmarks } : prev));
  };

  return (
    <>
      <div className="grain-overlay" aria-hidden="true" />

      {errorMsg && (
        <div
          style={{
            position: 'fixed',
            top: 16,
            left: '50%',
            transform: 'translateX(-50%)',
            background: '#a44a3f',
            color: '#fff',
            padding: '12px 18px',
            borderRadius: '14px',
            maxWidth: 'min(440px, calc(100vw - 28px))',
            width: 'max-content',
            lineHeight: 1.45,
            fontSize: '0.82rem',
            zIndex: 999,
            boxShadow: '0 12px 32px rgba(0,0,0,0.32)',
            cursor: 'pointer',
          }}
          onClick={() => setErrorMsg(null)}
        >
          {errorMsg} <span style={{ opacity: 0.78 }}>(tap to dismiss)</span>
        </div>
      )}

      {loading ? (
        <div
          style={{
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 12,
          }}
        >
          <BrandLogoMark size={52} />
          <span
            style={{
              fontFamily: 'var(--font-serif)',
              fontSize: '1.8rem',
              fontWeight: 600,
              letterSpacing: '-0.02em',
            }}
          >
            Leafmark
          </span>
          <span style={{ fontSize: '0.78rem', color: 'var(--fg-muted)', letterSpacing: '0.12em', textTransform: 'uppercase' }}>
            Preparing your reading desk…
          </span>
        </div>
      ) : activeBook && parsedEpub ? (
        <AdaptiveReader
          book={activeBook}
          parsed={parsedEpub}
          settings={settings}
          onUpdateSettings={updateSettings}
          onBack={handleCloseReader}
          onSaveProgress={handleSaveProgress}
          onUpdateBookmarks={handleUpdateBookmarks}
        />
      ) : (
        <SpineRailLibrary
          books={books}
          theme={settings.theme}
          onToggleTheme={() =>
            updateSettings({
              theme: settings.theme === 'botanical' ? 'nocturne' : 'botanical',
            })
          }
          onOpenBook={handleOpenBook}
          onImportFiles={handleImportFiles}
          onDeleteBook={handleDeleteBook}
          isImporting={isImporting}
        />
      )}
    </>
  );
};

export default App;
