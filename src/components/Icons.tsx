import type { SVGProps } from 'react';

type P = SVGProps<SVGSVGElement>;
const base = (p: P) => ({
  width: 20,
  height: 20,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
  ...p,
});

export const IconUndo = (p: P) => (
  <svg {...base(p)}>
    <path d="M9 14 4 9l5-5" />
    <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
  </svg>
);
export const IconSearch = (p: P) => (
  <svg {...base(p)}>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.5-3.5" />
  </svg>
);
export const IconZoom = (p: P) => (
  <svg {...base(p)} strokeWidth={2.6}>
    <circle cx="10.5" cy="10.5" r="6" />
    <path d="m15 15 5 5" />
  </svg>
);
export const IconGrid = (p: P) => (
  <svg {...base(p)}>
    <rect x="3" y="3" width="7" height="7" rx="1.5" />
    <rect x="14" y="3" width="7" height="7" rx="1.5" />
    <rect x="3" y="14" width="7" height="7" rx="1.5" />
    <rect x="14" y="14" width="7" height="7" rx="1.5" />
  </svg>
);
export const IconSun = (p: P) => (
  <svg {...base(p)}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
  </svg>
);
export const IconMoon = (p: P) => (
  <svg {...base(p)}>
    <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" />
  </svg>
);
export const IconChart = (p: P) => (
  <svg {...base(p)}>
    <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
  </svg>
);
export const IconChevronLeft = (p: P) => (
  <svg {...base(p)} strokeWidth={2.4}>
    <path d="m15 18-6-6 6-6" />
  </svg>
);
export const IconChevronRight = (p: P) => (
  <svg {...base(p)} strokeWidth={2.4}>
    <path d="m9 18 6-6-6-6" />
  </svg>
);
export const IconCheck = (p: P) => (
  <svg {...base(p)} strokeWidth={3.2}>
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </svg>
);
export const IconClose = (p: P) => (
  <svg {...base(p)}>
    <path d="M6 6l12 12M18 6 6 18" />
  </svg>
);
export const IconCopy = (p: P) => (
  <svg {...base(p)}>
    <rect x="9" y="9" width="12" height="12" rx="2" />
    <path d="M5 15V5a2 2 0 0 1 2-2h10" />
  </svg>
);
export const IconDownload = (p: P) => (
  <svg {...base(p)}>
    <path d="M12 3v12M7 10l5 5 5-5M4 21h16" />
  </svg>
);
export const IconUpload = (p: P) => (
  <svg {...base(p)}>
    <path d="M12 21V9M7 14l5-5 5 5M4 3h16" />
  </svg>
);
export const IconTrash = (p: P) => (
  <svg {...base(p)}>
    <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
  </svg>
);
export const IconBook = (p: P) => (
  <svg {...base(p)}>
    <path d="M12 6c-2-1.5-5-2-8-2v14c3 0 6 .5 8 2 2-1.5 5-2 8-2V4c-3 0-6 .5-8 2Z" />
    <path d="M12 6v14" />
  </svg>
);

/** Poké Ball de la marca. */
export const PokeBall = ({ size = 30, ...p }: P & { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden {...p}>
    <defs>
      <linearGradient id="pbTop" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#ff4d4d" />
        <stop offset="1" stopColor="#c8161d" />
      </linearGradient>
      <linearGradient id="pbBot" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#ffffff" />
        <stop offset="1" stopColor="#d9dbe0" />
      </linearGradient>
    </defs>
    <circle cx="32" cy="32" r="29" fill="url(#pbBot)" />
    <path d="M3 32a29 29 0 0 1 58 0Z" fill="url(#pbTop)" />
    <circle cx="32" cy="32" r="29" fill="none" stroke="#17171b" strokeWidth="4.5" />
    <path d="M3.5 32h57" stroke="#17171b" strokeWidth="4.5" />
    <circle cx="32" cy="32" r="9.5" fill="#fff" stroke="#17171b" strokeWidth="4.5" />
    <circle cx="32" cy="32" r="4" fill="none" stroke="#c9ccd3" strokeWidth="1.5" />
    <path d="M14 20c3-5 8-8 13-9" stroke="#fff" strokeOpacity=".55" strokeWidth="3" strokeLinecap="round" fill="none" />
  </svg>
);
