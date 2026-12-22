import React from 'react';

interface BrandLogoProps {
  size?: number;
  showSubtitle?: boolean;
}

/** Custom Vellum geometric brand mark — open folio pages forming a "V" with bookmark ribbon */
export const BrandLogoMark: React.FC<{ size?: number }> = ({ size = 34 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 64 64"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
    style={{ flexShrink: 0, display: 'block' }}
  >
    <rect width="64" height="64" rx="14" fill="var(--fg-primary)" />
    <path
      d="M13 19C20 19 26 21 32 26V46.5C26 42 20 40 13 40V19Z"
      stroke="var(--bg-canvas)"
      strokeWidth="3.2"
      strokeLinejoin="round"
    />
    <path
      d="M51 19C44 19 38 21 32 26V46.5C38 42 44 40 51 40V19Z"
      stroke="var(--bg-canvas)"
      strokeWidth="3.2"
      strokeLinejoin="round"
    />
    <path d="M29 13H35V32.5L32 29L29 32.5V13Z" fill="var(--accent-primary)" />
  </svg>
);

export const BrandLogo: React.FC<BrandLogoProps> = ({ size = 34, showSubtitle = true }) => (
  <div className="brand-mark" style={{ alignItems: 'center', gap: 12 }}>
    <BrandLogoMark size={size} />
    <div style={{ display: 'flex', flexDirection: 'column', lineHeight: 1 }}>
      <span className="brand-wordmark" style={{ lineHeight: 1.05 }}>
        Vellum
      </span>
      {showSubtitle && (
        <span className="brand-sub" style={{ marginTop: 3 }}>
          Adaptive EPUB Atelier
        </span>
      )}
    </div>
  </div>
);
