import type { EpubBookmark, LibraryBookRecord, ReaderSettings } from '../types/epub';

const DB_NAME = 'vellum-epub-atelier-db';
const DB_VERSION = 1;
const STORE_BOOKS = 'books';
const SETTINGS_KEY = 'vellum-reader-settings';

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_BOOKS)) {
        db.createObjectStore(STORE_BOOKS, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function getAllBooks(): Promise<LibraryBookRecord[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_BOOKS, 'readonly');
    const req = tx.objectStore(STORE_BOOKS).getAll();
    req.onsuccess = () => {
      const books = (req.result as LibraryBookRecord[]) ?? [];
      books.sort((a, b) => b.lastReadAt - a.lastReadAt);
      resolve(books);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function saveBook(book: LibraryBookRecord): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_BOOKS, 'readwrite');
    tx.objectStore(STORE_BOOKS).put(book);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteBook(id: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_BOOKS, 'readwrite');
    tx.objectStore(STORE_BOOKS).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function updateBookProgress(
  id: string,
  lastChapterIndex: number,
  lastScrollRatio: number,
  progressPercent: number
): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_BOOKS, 'readwrite');
    const store = tx.objectStore(STORE_BOOKS);
    const req = store.get(id);
    req.onsuccess = () => {
      const book = req.result as LibraryBookRecord | undefined;
      if (book) {
        book.lastChapterIndex = lastChapterIndex;
        book.lastScrollRatio = lastScrollRatio;
        book.progressPercent = progressPercent;
        book.lastReadAt = Date.now();
        store.put(book);
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function updateBookBookmarks(id: string, bookmarks: EpubBookmark[]): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_BOOKS, 'readwrite');
    const store = tx.objectStore(STORE_BOOKS);
    const req = store.get(id);
    req.onsuccess = () => {
      const book = req.result as LibraryBookRecord | undefined;
      if (book) {
        book.bookmarks = bookmarks;
        store.put(book);
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export const DEFAULT_READER_SETTINGS: ReaderSettings = {
  theme: 'botanical',
  fontSize: 18,
  lineHeight: 1.72,
  maxWidth: 680,
  fontFamily: 'literata',
  viewMode: 'page',
};

export function loadReaderSettings(): ReaderSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_READER_SETTINGS;
    return { ...DEFAULT_READER_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_READER_SETTINGS;
  }
}

export function saveReaderSettings(settings: ReaderSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage quota issues
  }
}
