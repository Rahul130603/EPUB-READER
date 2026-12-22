import React from 'react';
import { BookOpen, Headphones, LayoutGrid, Sparkles } from 'lucide-react';
import type { EpubType } from '../types/epub';

export const EPUB_TYPE_META: Record<
  EpubType,
  { label: string; short: string; colorVar: string; desc: string }
> = {
  reflowable: {
    label: 'Reflowable',
    short: 'Text',
    colorVar: 'var(--accent-secondary)',
    desc: 'Adaptive typography & margins',
  },
  'fixed-layout': {
    label: 'Fixed-Layout',
    short: 'FXL',
    colorVar: 'var(--accent-fxl)',
    desc: 'Comics, zines & spreads',
  },
  'media-overlay': {
    label: 'Read-Aloud',
    short: 'Audio',
    colorVar: 'var(--accent-audio)',
    desc: 'SMIL synced narration',
  },
  interactive: {
    label: 'Interactive',
    short: 'Lab',
    colorVar: 'var(--accent-interactive)',
    desc: 'Sandboxed JS, SVG & MathML',
  },
};

export const EpubTypeIcon: React.FC<{ type: EpubType; size?: number }> = ({ type, size = 14 }) => {
  switch (type) {
    case 'reflowable':
      return <BookOpen size={size} />;
    case 'fixed-layout':
      return <LayoutGrid size={size} />;
    case 'media-overlay':
      return <Headphones size={size} />;
    case 'interactive':
      return <Sparkles size={size} />;
  }
};
