import React, { useMemo, useState } from 'react';
import { Bookmark, Trash2, X } from 'lucide-react';
import type { EpubBookmark, EpubChapter, EpubTocItem } from '../types/epub';

interface ReaderDrawerProps {
  open: boolean;
  initialTab: 'toc' | 'search' | 'bookmarks';
  onClose: () => void;
  toc: EpubTocItem[];
  chapters: EpubChapter[];
  currentChapterIndex: number;
  bookmarks: EpubBookmark[];
  onJumpToChapter: (index: number) => void;
  onJumpToBookmark: (bm: EpubBookmark) => void;
  onRemoveBookmark: (id: string) => void;
}

export const ReaderDrawer: React.FC<ReaderDrawerProps> = ({
  open,
  initialTab,
  onClose,
  toc,
  chapters,
  currentChapterIndex,
  bookmarks,
  onJumpToChapter,
  onJumpToBookmark,
  onRemoveBookmark,
}) => {
  const [tab, setTab] = useState<'toc' | 'search' | 'bookmarks'>(initialTab);
  const [query, setQuery] = useState('');

  React.useEffect(() => {
    setTab(initialTab);
  }, [initialTab, open]);

  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || q.length < 2) return [];
    const results: Array<{ chapterIndex: number; title: string; snippet: string }> = [];
    for (const ch of chapters) {
      const idx = ch.plainText.toLowerCase().indexOf(q);
      if (idx !== -1) {
        const start = Math.max(0, idx - 36);
        const end = Math.min(ch.plainText.length, idx + q.length + 72);
        results.push({
          chapterIndex: ch.index,
          title: ch.title,
          snippet: (start > 0 ? '…' : '') + ch.plainText.slice(start, end) + (end < ch.plainText.length ? '…' : ''),
        });
      }
    }
    return results;
  }, [query, chapters]);

  if (!open) return null;

  return (
    <>
      <div className="drawer-backdrop" onClick={onClose} />
      <aside className="atelier-drawer" role="dialog" aria-label="Book navigation">
        <div className="drawer-header">
          <div className="drawer-tabs">
            <button
              className={`drawer-tab ${tab === 'toc' ? 'active' : ''}`}
              onClick={() => setTab('toc')}
            >
              Contents
            </button>
            <button
              className={`drawer-tab ${tab === 'search' ? 'active' : ''}`}
              onClick={() => setTab('search')}
            >
              Search
            </button>
            <button
              className={`drawer-tab ${tab === 'bookmarks' ? 'active' : ''}`}
              onClick={() => setTab('bookmarks')}
            >
              Marks ({bookmarks.length})
            </button>
          </div>
          <button className="icon-btn" style={{ width: 32, height: 32 }} onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div className="drawer-body">
          {tab === 'toc' && (
            <div>
              {toc.map((item) => (
                <button
                  key={item.id}
                  className={`toc-item ${item.chapterIndex === currentChapterIndex ? 'active' : ''}`}
                  onClick={() => {
                    onJumpToChapter(item.chapterIndex);
                    onClose();
                  }}
                >
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {item.label}
                  </span>
                  <span style={{ fontSize: '0.72rem', opacity: 0.55 }}>
                    {item.chapterIndex + 1}
                  </span>
                </button>
              ))}
            </div>
          )}

          {tab === 'search' && (
            <div>
              <input
                type="text"
                className="drawer-search-input"
                placeholder="Search inside this edition..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                autoFocus
              />
              {query.trim().length >= 2 && searchResults.length === 0 && (
                <p style={{ fontSize: '0.84rem', color: 'var(--fg-muted)', padding: '8px 12px' }}>
                  No matches found for “{query}”.
                </p>
              )}
              {searchResults.map((res, i) => (
                <button
                  key={`${res.chapterIndex}-${i}`}
                  className="toc-item"
                  style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}
                  onClick={() => {
                    onJumpToChapter(res.chapterIndex);
                    onClose();
                  }}
                >
                  <span style={{ fontSize: '0.76rem', color: 'var(--accent-primary)', fontWeight: 600 }}>
                    {res.title}
                  </span>
                  <span style={{ fontSize: '0.82rem', color: 'var(--fg-secondary)', lineHeight: 1.4 }}>
                    {res.snippet}
                  </span>
                </button>
              ))}
            </div>
          )}

          {tab === 'bookmarks' && (
            <div>
              {bookmarks.length === 0 ? (
                <p style={{ fontSize: '0.84rem', color: 'var(--fg-muted)', padding: '16px 12px' }}>
                  No bookmarks yet. Tap the bookmark ribbon at the top corner while reading to save a spot.
                </p>
              ) : (
                bookmarks.map((bm) => (
                  <div
                    key={bm.id}
                    className="toc-item"
                    style={{ alignItems: 'flex-start', gap: 8 }}
                  >
                    <button
                      style={{ flex: 1, textAlign: 'left' }}
                      onClick={() => {
                        onJumpToBookmark(bm);
                        onClose();
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--accent-primary)', fontSize: '0.76rem', fontWeight: 600 }}>
                        <Bookmark size={12} fill="currentColor" />
                        {bm.chapterTitle}
                      </div>
                      <div style={{ fontSize: '0.8rem', color: 'var(--fg-secondary)', marginTop: 4 }}>
                        {bm.excerpt || `${Math.round(bm.scrollRatio * 100)}% through section`}
                      </div>
                    </button>
                    <button
                      onClick={() => onRemoveBookmark(bm.id)}
                      style={{ padding: 4, color: 'var(--fg-muted)' }}
                      title="Delete bookmark"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </aside>
    </>
  );
};
