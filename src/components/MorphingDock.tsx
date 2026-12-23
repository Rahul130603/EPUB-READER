import React, { useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Columns2,
  Headphones,
  List,
  Maximize2,
  Minimize2,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  Square,
  Type,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { EpubType, FontFamilyChoice, ReaderSettings } from '../types/epub';

interface MorphingDockProps {
  mode: EpubType;
  settings: ReaderSettings;
  onUpdateSettings: (patch: Partial<ReaderSettings>) => void;
  onOpenDrawer: (tab: 'toc' | 'search' | 'bookmarks') => void;
  chapterIndex: number;
  chapterCount: number;
  onPrev: () => void;
  onNext: () => void;
  canPrev?: boolean;
  canNext?: boolean;
  pageLabel?: string;
  // Fixed-layout controls
  fxlSpread: boolean;
  onToggleSpread: () => void;
  fxlRtl: boolean;
  onToggleRtl: () => void;
  fxlZoom: number;
  onChangeZoom: (z: number) => void;
  // Media overlay controls
  isPlaying: boolean;
  onTogglePlay: () => void;
  playbackRate: number;
  onCycleSpeed: () => void;
  audioTimeLabel: string;
  // Interactive controls
  onResetInteractive: () => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
}

export const MorphingDock: React.FC<MorphingDockProps> = ({
  mode,
  settings,
  onUpdateSettings,
  onOpenDrawer,
  chapterIndex,
  chapterCount,
  onPrev,
  onNext,
  canPrev,
  canNext,
  pageLabel,
  fxlSpread,
  onToggleSpread,
  fxlRtl,
  onToggleRtl,
  fxlZoom,
  onChangeZoom,
  isPlaying,
  onTogglePlay,
  playbackRate,
  onCycleSpeed,
  audioTimeLabel,
  onResetInteractive,
  isFullscreen,
  onToggleFullscreen,
}) => {
  const [showTypo, setShowTypo] = useState(false);

  return (
    <div className="morph-dock-wrap">
      {/* Typography Popover (Reflowable / Media Overlay) */}
      {showTypo && (mode === 'reflowable' || mode === 'media-overlay') && (
        <div className="morph-dock-popover">
          <div className="typo-row">
            <span className="typo-label">Theme</span>
            <div className="typo-seg">
              <button
                className={settings.theme === 'botanical' ? 'active' : ''}
                onClick={() => onUpdateSettings({ theme: 'botanical' })}
              >
                Botanical
              </button>
              <button
                className={settings.theme === 'nocturne' ? 'active' : ''}
                onClick={() => onUpdateSettings({ theme: 'nocturne' })}
              >
                Nocturne
              </button>
            </div>
          </div>

          <div className="typo-row">
            <span className="typo-label">Typeface</span>
            <div className="typo-seg">
              {(
                [
                  { k: 'literata', label: 'Serif' },
                  { k: 'tamil', label: 'Tamil' },
                  { k: 'sans', label: 'Sans' },
                ] as Array<{ k: FontFamilyChoice; label: string }>
              ).map((f) => (
                <button
                  key={f.k}
                  className={settings.fontFamily === f.k ? 'active' : ''}
                  onClick={() => onUpdateSettings({ fontFamily: f.k })}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="typo-row">
            <span className="typo-label">Size ({settings.fontSize}px)</span>
            <div className="typo-seg">
              <button
                onClick={() => onUpdateSettings({ fontSize: Math.max(14, settings.fontSize - 1) })}
              >
                <Minus size={13} />
              </button>
              <button
                onClick={() => onUpdateSettings({ fontSize: Math.min(28, settings.fontSize + 1) })}
              >
                <Plus size={13} />
              </button>
            </div>
          </div>

          <div className="typo-row">
            <span className="typo-label">Layout</span>
            <div className="typo-seg">
              <button
                className={settings.viewMode === 'scroll' ? 'active' : ''}
                onClick={() => onUpdateSettings({ viewMode: 'scroll' })}
              >
                Scroll
              </button>
              <button
                className={settings.viewMode === 'page' ? 'active' : ''}
                onClick={() => onUpdateSettings({ viewMode: 'page' })}
              >
                Spread
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Morphing Floating Pill Dock */}
      <div className="morph-dock" role="toolbar" aria-label="Reader controls">
        {/* Common TOC */}
        <button className="dock-btn" onClick={() => onOpenDrawer('toc')} title="Contents">
          <List size={15} />
        </button>

        {/* Prev / Next navigation */}
        <button
          className="dock-btn"
          onClick={onPrev}
          disabled={canPrev !== undefined ? !canPrev : chapterIndex <= 0}
          style={{ opacity: (canPrev !== undefined ? !canPrev : chapterIndex <= 0) ? 0.35 : 1 }}
          title="Previous"
        >
          <ChevronLeft size={16} />
        </button>
        <span style={{ fontSize: '0.74rem', padding: '0 6px', color: 'var(--fg-dock-muted)', whiteSpace: 'nowrap' }}>
          {pageLabel ?? `${chapterIndex + 1} / ${chapterCount}`}
        </span>
        <button
          className="dock-btn"
          onClick={onNext}
          disabled={canNext !== undefined ? !canNext : chapterIndex >= chapterCount - 1}
          style={{ opacity: (canNext !== undefined ? !canNext : chapterIndex >= chapterCount - 1) ? 0.35 : 1 }}
          title="Next"
        >
          <ChevronRight size={16} />
        </button>

        <div className="dock-divider" />

        {/* MODE 1: REFLOWABLE & EPUB 3 ACCESSIBLE */}
        {mode === 'reflowable' && (
          <>
            <button
              className={`dock-btn ${isPlaying ? 'active' : ''}`}
              onClick={onTogglePlay}
              title={isPlaying ? 'Pause built-in voice' : 'Listen with built-in voice (reads headings, text & alt text)'}
            >
              {isPlaying ? <Pause size={14} /> : <Headphones size={15} />}
              <span>{isPlaying ? 'Pause' : 'Listen'}</span>
            </button>
            {isPlaying && (
              <>
                <div className="audio-wave playing" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                  <span />
                  <span />
                </div>
                <button className="dock-btn" onClick={onCycleSpeed} title="Voice speed">
                  {playbackRate}x
                </button>
              </>
            )}
            <button
              className={`dock-btn ${showTypo ? 'active' : ''}`}
              onClick={() => setShowTypo((s) => !s)}
              title="Typography & Theme"
            >
              <Type size={15} />
              <span>Aa</span>
            </button>
            <button className="dock-btn" onClick={() => onOpenDrawer('search')} title="Search">
              <Search size={15} />
            </button>
          </>
        )}

        {/* MODE 2: FIXED-LAYOUT (FXL) */}
        {mode === 'fixed-layout' && (
          <>
            <button
              className={`dock-btn ${fxlSpread ? 'active' : ''}`}
              onClick={onToggleSpread}
              title="Toggle Single / Two-page spread"
            >
              {fxlSpread ? <Columns2 size={15} /> : <Square size={14} />}
              <span>{fxlSpread ? 'Spread' : 'Single'}</span>
            </button>
            <button
              className={`dock-btn ${fxlRtl ? 'active' : ''}`}
              onClick={onToggleRtl}
              title="Toggle reading direction (Manga RTL)"
            >
              {fxlRtl ? 'RTL' : 'LTR'}
            </button>
            <button
              className="dock-btn"
              onClick={() => onChangeZoom(Math.max(0.6, +(fxlZoom - 0.15).toFixed(2)))}
              title="Zoom out"
            >
              <ZoomOut size={15} />
            </button>
            <span style={{ fontSize: '0.72rem', color: 'var(--fg-dock-muted)', minWidth: 36, textAlign: 'center' }}>
              {Math.round(fxlZoom * 100)}%
            </span>
            <button
              className="dock-btn"
              onClick={() => onChangeZoom(Math.min(2.0, +(fxlZoom + 0.15).toFixed(2)))}
              title="Zoom in"
            >
              <ZoomIn size={15} />
            </button>
          </>
        )}

        {/* MODE 3: MEDIA OVERLAY (READ-ALOUD) */}
        {mode === 'media-overlay' && (
          <>
            <button
              className="dock-play-btn"
              onClick={onTogglePlay}
              title={isPlaying ? 'Pause narration' : 'Play narration'}
            >
              {isPlaying ? <Pause size={15} /> : <Play size={15} style={{ marginLeft: 2 }} />}
            </button>
            <div className={`audio-wave ${isPlaying ? 'playing' : ''}`} aria-hidden="true">
              <span />
              <span />
              <span />
              <span />
              <span />
            </div>
            <span style={{ fontSize: '0.72rem', color: 'var(--fg-dock-muted)', minWidth: 38 }}>
              {audioTimeLabel}
            </span>
            <button className="dock-btn" onClick={onCycleSpeed} title="Playback speed">
              {playbackRate}x
            </button>
            <button
              className={`dock-btn ${showTypo ? 'active' : ''}`}
              onClick={() => setShowTypo((s) => !s)}
              title="Typography & Theme"
            >
              <Type size={15} />
            </button>
          </>
        )}

        {/* MODE 4: INTERACTIVE / ENHANCED EXHIBIT */}
        {mode === 'interactive' && (
          <>
            <button className="dock-btn" onClick={onResetInteractive} title="Reset interactive frame">
              <RotateCcw size={14} />
              <span>Reset</span>
            </button>
            <button className="dock-btn" onClick={onToggleFullscreen} title="Fullscreen">
              {isFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
            </button>
          </>
        )}
      </div>
    </div>
  );
};
