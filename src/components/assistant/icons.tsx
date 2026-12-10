/**
 * Line icons for Averon AI's interface, from Lucide (lucide-static, ISC licence), as in
 * components/ui/icons.tsx. Decorative: the buttons around them carry the labels.
 */
import type { SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement>;

const LINE = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
  focusable: false,
} as const;

export const CloseIcon = (p: IconProps) => (
  <svg {...LINE} {...p}>
    <path d="M18 6 6 18" />
    <path d="m6 6 12 12" />
  </svg>
);

export const SlidersIcon = (p: IconProps) => (
  <svg {...LINE} {...p}>
    <path d="M21 4h-7M10 4H3M21 12h-9M8 12H3M21 20h-5M12 20H3M14 2v4M8 10v4M16 18v4" />
  </svg>
);

const SPEAKER = 'M11 4.7a.7.7 0 0 0-1.2-.5L6.4 7.6a1.4 1.4 0 0 1-1 .4H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.4a1.4 1.4 0 0 1 1 .4l3.4 3.4a.7.7 0 0 0 1.2-.5z';

export const VolumeIcon = (p: IconProps) => (
  <svg {...LINE} {...p}>
    <path d={SPEAKER} />
    <path d="M16 9a5 5 0 0 1 0 6" />
    <path d="M19.4 18.4a9 9 0 0 0 0-12.8" />
  </svg>
);

export const MutedIcon = (p: IconProps) => (
  <svg {...LINE} {...p}>
    <path d={SPEAKER} />
    <path d="m22 9-6 6M16 9l6 6" />
  </svg>
);

export const MicIcon = (p: IconProps) => (
  <svg {...LINE} {...p}>
    <path d="M12 19v3" />
    <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
    <rect x="9" y="2" width="6" height="13" rx="3" />
  </svg>
);

export const SendIcon = (p: IconProps) => (
  <svg {...LINE} {...p}>
    <path d="m5 12 7-7 7 7" />
    <path d="M12 19V5" />
  </svg>
);

export const StopIcon = (p: IconProps) => (
  <svg {...LINE} {...p}>
    <rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" />
  </svg>
);

export const TrashIcon = (p: IconProps) => (
  <svg {...LINE} {...p}>
    <path d="M3 6h18" />
    <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
    <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
  </svg>
);

export const PowerIcon = (p: IconProps) => (
  <svg {...LINE} {...p}>
    <path d="M12 2v10" />
    <path d="M18.4 6.6a9 9 0 1 1-12.8 0" />
  </svg>
);

export const RetryIcon = (p: IconProps) => (
  <svg {...LINE} {...p}>
    <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
    <path d="M3 3v5h5" />
  </svg>
);

export const CheckIcon = (p: IconProps) => (
  <svg {...LINE} {...p}>
    <path d="M20 6 9 17l-5-5" />
  </svg>
);

export const AlertIcon = (p: IconProps) => (
  <svg {...LINE} {...p}>
    <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" />
    <path d="M12 9v4" />
    <path d="M12 17h.01" />
  </svg>
);

export const LockIcon = (p: IconProps) => (
  <svg {...LINE} {...p}>
    <rect x="3" y="11" width="18" height="11" rx="2" />
    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
  </svg>
);

export const ChipIcon = (p: IconProps) => (
  <svg {...LINE} {...p}>
    <rect x="4" y="4" width="16" height="16" rx="2" />
    <rect x="9" y="9" width="6" height="6" rx="1" />
    <path d="M15 2v2M15 20v2M2 15h2M2 9h2M20 15h2M20 9h2M9 2v2M9 20v2" />
  </svg>
);

export const PlayIcon = (p: IconProps) => (
  <svg {...LINE} {...p}>
    <path d="M6 3.5v17a.5.5 0 0 0 .76.43l13.5-8.5a.5.5 0 0 0 0-.86L6.76 3.07A.5.5 0 0 0 6 3.5z" />
  </svg>
);

export const BackIcon = (p: IconProps) => (
  <svg {...LINE} {...p}>
    <path d="m15 18-6-6 6-6" />
  </svg>
);

export const SparkIcon = (p: IconProps) => (
  <svg {...LINE} {...p}>
    <path d="M12 3l1.9 5.6L19.5 10.5 13.9 12.4 12 18l-1.9-5.6L4.5 10.5l5.6-1.9z" />
    <path d="M19 3v4M21 5h-4" />
  </svg>
);
