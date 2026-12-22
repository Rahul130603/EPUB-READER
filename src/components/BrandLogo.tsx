import React from 'react';

interface BrandLogoProps {
  size?: number;
  showSubtitle?: boolean;
}

/** Custom Leafmark geometric brand mark — folded book leaf with spine vein & bookmark notch */
export const BrandLogoMark: React.FC<{ size?: number }> = ({ size = 36 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 64 64"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
    style={{ flexShrink: 0, display: 'block' }}
  >
    <rect width="64" height="64" rx="16" fill="var(--accent-primary)" />
    <path d="M18 46C18 28 30 16 48 16C48 34 36 46 18 46Z" fill="var(--bg-canvas)" />
    <path d="M21 43L43 21" stroke="var(--fg-primary)" strokeWidth="2.6" strokeLinecap="round" />
    <path
      d="M31 20L36 25L31 30"
      stroke="var(--accent-primary)"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <circle cx="19" cy="45" r="2.2" fill="var(--fg-primary)" />
  </svg>
);

export const BrandLogo: React.FC<BrandLogoProps> = ({ size = 36, showSubtitle = true }) => (
  <div className="brand-mark" style={{ alignItems: 'center', gap: 12 }}>
    <BrandLogoMark size={size} />
    <div style={{ display: 'flex', flexDirection: 'column', lineHeight: 1 }}>
      <span className="brand-wordmark" style={{ lineHeight: 1.05 }}>
        Leafmark
      </span>
      {showSubtitle && (
        <span className="brand-sub" style={{ marginTop: 3 }}>
          Adaptive EPUB Reader
        </span>
      )}
    </div>
  </div>
);
