import React, { useMemo, useRef, useState } from 'react';
import { Accessibility, ArrowUpRight, Moon, Plus, Sun, Trash2, Upload } from 'lucide-react';
import type { EpubType, LibraryBookRecord, ThemeMode } from '../types/epub';
import { EPUB_TYPE_META, EpubTypeIcon } from './TypeBadge';
import { BrandLogo } from './BrandLogo';

interface SpineRailLibraryProps {
  books: LibraryBookRecord[];
  theme: ThemeMode;
  onToggleTheme: () => void;
  onOpenBook: (book: LibraryBookRecord) => void;
  onImportFiles: (files: FileList | File[]) => void;
  onDeleteBook: (id: string) => void;
  isImporting: boolean;
}

const FILTER_OPTIONS: Array<{ key: 'all' | EpubType; label: string; dot: string }> = [
  { key: 'all', label: 'All Editions', dot: 'var(--fg-primary)' },
  { key: 'reflowable', label: 'Reflowable', dot: '#586f5b' },
  { key: 'fixed-layout', label: 'Fixed-Layout', dot: '#c2593a' },
  { key: 'media-overlay', label: 'Read-Aloud', dot: '#3b6978' },
  { key: 'interactive', label: 'Interactive', dot: '#9c6b30' },
];

export const SpineRailLibrary: React.FC<SpineRailLibraryProps> = ({
  books,
  theme,
  onToggleTheme,
  onOpenBook,
  onImportFiles,
  onDeleteBook,
  isImporting,
}) => {
  const [filter, setFilter] = useState<'all' | EpubType>('all');
  const [selectedId, setSelectedId] = useState<string | null>(books[0]?.id ?? null);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const filteredBooks = useMemo(() => {
    if (filter === 'all') return books;
    return books.filter((b) => b.epubType === filter || b.detectedTypes.includes(filter));
  }, [books, filter]);

  const activeBook = useMemo(() => {
    if (!filteredBooks.length) return null;
    return filteredBooks.find((b) => b.id === selectedId) ?? filteredBooks[0];
  }, [filteredBooks, selectedId]);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    if (e.currentTarget === e.target) setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files?.length) {
      onImportFiles(e.dataTransfer.files);
    }
  };

  // Compute slightly varied spine height that fits cleanly inside a single screen
  const getSpineHeight = (book: LibraryBookRecord, idx: number) => {
    const base = 196;
    const bonus = Math.min(48, book.chapterCount * 8) + ((idx * 17) % 24);
    return base + bonus;
  };

  return (
    <div
      className="library-shell"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".epub,application/epub+zip"
        multiple
        style={{ display: 'none' }}
        onChange={(e) => {
          if (e.target.files?.length) onImportFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {isDragging && (
        <div className="drop-overlay">
          <Upload size={40} color="var(--accent-primary)" />
          <h2>Release to place on your shelf</h2>
          <p style={{ color: 'var(--fg-secondary)', fontSize: '0.9rem' }}>
            Supports Reflowable, Fixed-Layout, Read-Aloud (SMIL) &amp; Interactive EPUB 3
          </p>
        </div>
      )}

      {/* Minimal Header */}
      <header className="library-header">
        <BrandLogo size={36} showSubtitle />

        <div className="header-actions">
          <button
            className="atelier-btn primary"
            onClick={() => fileInputRef.current?.click()}
            disabled={isImporting}
          >
            <Plus size={15} />
            {isImporting ? 'Importing...' : 'Import .epub'}
          </button>
          <button
            className="icon-btn"
            onClick={onToggleTheme}
            title={theme === 'botanical' ? 'Switch to Nocturne Brass' : 'Switch to Botanical Press'}
            aria-label="Toggle theme"
          >
            {theme === 'botanical' ? <Moon size={16} /> : <Sun size={16} />}
          </button>
        </div>
      </header>

      {/* Type Filter Strip */}
      <nav className="type-filter-bar" aria-label="Filter by EPUB type">
        {FILTER_OPTIONS.map((opt) => {
          const count =
            opt.key === 'all'
              ? books.length
              : books.filter(
                  (b) => b.epubType === opt.key || b.detectedTypes.includes(opt.key as EpubType)
                ).length;
          return (
            <button
              key={opt.key}
              className={`filter-chip ${filter === opt.key ? 'active' : ''}`}
              onClick={() => setFilter(opt.key)}
            >
              <span className="filter-dot" style={{ background: opt.dot }} />
              {opt.label}
              <span style={{ opacity: 0.52, fontSize: '0.72rem' }}>{count}</span>
            </button>
          );
        })}
      </nav>

      {/* Asymmetric Atelier Desk: Hero Proof + Spine Rail */}
      <main className="atelier-desk">
        {/* Left: Currently Selected Open Studio Proof */}
        <section className="hero-proof">
          {activeBook ? (
            <>
              <div className="hero-eyebrow">
                {activeBook.progressPercent > 0 ? 'Currently on Desk' : 'Selected Edition'}
              </div>

              <div className="hero-book-card">
                <div
                  className="hero-cover-wrap"
                  onClick={() => onOpenBook(activeBook)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => e.key === 'Enter' && onOpenBook(activeBook)}
                >
                  {activeBook.coverDataUrl ? (
                    <img src={activeBook.coverDataUrl} alt={activeBook.title} />
                  ) : (
                    <div
                      className="hero-cover-fallback"
                      style={{ background: activeBook.accentColor }}
                    >
                      <EpubTypeIcon type={activeBook.epubType} size={22} />
                      <span style={{ fontFamily: 'var(--font-serif)', fontSize: '1.1rem' }}>
                        {activeBook.title}
                      </span>
                    </div>
                  )}
                </div>

                <div className="hero-meta">
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <div className="epub-type-pill">
                        <EpubTypeIcon type={activeBook.epubType} size={12} />
                        {EPUB_TYPE_META[activeBook.epubType].label}
                      </div>
                      {activeBook.isAccessible && (
                        <div
                          className="epub-type-pill"
                          style={{
                            borderColor: 'var(--accent-secondary)',
                            color: 'var(--accent-secondary)',
                          }}
                        >
                          <Accessibility size={12} />
                          WCAG AA
                        </div>
                      )}
                    </div>
                    <h1 className="hero-title">{activeBook.title}</h1>
                    <p className="hero-author">{activeBook.author}</p>
                    <p
                      style={{
                        fontSize: '0.78rem',
                        color: 'var(--fg-muted)',
                        marginTop: '10px',
                      }}
                    >
                      {EPUB_TYPE_META[activeBook.epubType].desc} • {activeBook.chapterCount}{' '}
                      {activeBook.chapterCount === 1 ? 'section' : 'sections'}
                    </p>
                  </div>

                  <div>
                    <div className="hero-progress-wrap">
                      <div className="hero-progress-label">
                        <span>Reading Progress</span>
                        <span>{activeBook.progressPercent}%</span>
                      </div>
                      <div className="hero-progress-track">
                        <div
                          className="hero-progress-fill"
                          style={{
                            width: `${activeBook.progressPercent}%`,
                            background: activeBook.accentColor,
                          }}
                        />
                      </div>
                    </div>

                    <div className="hero-actions">
                      <button
                        className="atelier-btn primary"
                        onClick={() => onOpenBook(activeBook)}
                      >
                        {activeBook.progressPercent > 0 ? 'Resume Reading' : 'Open Edition'}
                        <ArrowUpRight size={15} />
                      </button>
                      <button
                        className="icon-btn"
                        title="Remove from shelf"
                        aria-label="Remove book"
                        onClick={() => onDeleteBook(activeBook.id)}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div style={{ color: 'var(--fg-muted)' }}>
              <h2 style={{ fontFamily: 'var(--font-serif)', color: 'var(--fg-primary)' }}>
                No editions match this filter
              </h2>
              <p style={{ marginTop: 8, fontSize: '0.9rem' }}>
                Drop an .epub file anywhere on this desk or switch filter above.
              </p>
            </div>
          )}
        </section>

        {/* Right: Tactile Vertical Spine Rail */}
        <section className="spine-rail-section">
          <div className="spine-rail-label">
            <span>Spine Rail</span>
            <span>{filteredBooks.length} on shelf • Click preview · 2× open</span>
          </div>

          <div className="spine-shelf">
            {filteredBooks.map((book, idx) => {
              const isSelected = activeBook?.id === book.id;
              return (
                <button
                  key={book.id}
                  className={`spine-book ${isSelected ? 'selected' : ''}`}
                  style={{
                    height: `${getSpineHeight(book, idx)}px`,
                    background: `linear-gradient(105deg, ${book.accentColor} 0%, ${book.accentColor}dd 100%)`,
                  }}
                  onClick={() => setSelectedId(book.id)}
                  onDoubleClick={() => onOpenBook(book)}
                  title={`${book.title} — ${EPUB_TYPE_META[book.epubType].label}`}
                >
                  {book.coverDataUrl && (
                    <img
                      src={book.coverDataUrl}
                      alt=""
                      aria-hidden="true"
                      className="spine-cover-bg"
                    />
                  )}
                  <span className="spine-cover-scrim" aria-hidden="true" />

                  <div className="spine-top-stack">
                    {book.coverDataUrl ? (
                      <div className="spine-mini-cover">
                        <img src={book.coverDataUrl} alt="" aria-hidden="true" />
                      </div>
                    ) : null}
                    <span className="spine-type-icon" title={EPUB_TYPE_META[book.epubType].label}>
                      <EpubTypeIcon type={book.epubType} size={11} />
                    </span>
                  </div>

                  <span className="spine-title">{book.title}</span>
                  <span className="spine-pct">{book.progressPercent}%</span>
                </button>
              );
            })}

            <button
              className="spine-import-slot"
              onClick={() => fileInputRef.current?.click()}
              title="Add another EPUB file"
            >
              <Plus size={18} />
              <span className="spine-import-text">Add Book</span>
            </button>
          </div>
        </section>
      </main>

      <footer className="library-footer-note">
        <span>Offline-first local storage via IndexedDB • Zero tracking</span>
        <span>
          {theme === 'botanical' ? 'Day Theme: Botanical Press' : 'Night Theme: Nocturne Brass'}
        </span>
      </footer>
    </div>
  );
};
