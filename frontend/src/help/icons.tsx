// Simple line icons (24 x 24, currentColor), drawn for Obhoy.
import type { ReactNode, SVGProps } from "react";
import type { EmergencyType } from "./texts";

function Icon({ children, ...p }: SVGProps<SVGSVGElement> & { children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" width={24} height={24} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden {...p}>
      {children}
    </svg>
  );
}

export const TYPE_ICON: Record<EmergencyType, ReactNode> = {
  maternal: (
    <Icon>
      <circle cx="12" cy="4.5" r="2" />
      <path d="M10 8.5h3.5a3 3 0 0 1 .5 6V20M10 8.5 9 14h2v6" />
    </Icon>
  ),
  injury: (
    <Icon>
      <rect x="3" y="8" width="18" height="8" rx="4" transform="rotate(-45 12 12)" />
      <path d="M10 10h.01M14 14h.01M12 12h.01" />
    </Icon>
  ),
  child: (
    <Icon>
      <circle cx="12" cy="9" r="5" />
      <path d="M10 8.5h.01M14 8.5h.01M10.5 11a2 2 0 0 0 3 0M7 20c1-3 3-4.5 5-4.5s4 1.5 5 4.5" />
    </Icon>
  ),
  heart: (
    <Icon>
      <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z" />
      <path d="M7.5 12h2.5l1-2 2 4 1-2h2.5" />
    </Icon>
  ),
  stroke: (
    <Icon>
      <path d="M12 4a6 6 0 0 0-6 6c0 2 1 3 1 4v3h3v3h4v-3h3v-3c0-1 1-2 1-4a6 6 0 0 0-6-6Z" />
      <path d="m13 7-2 3h3l-2 3" />
    </Icon>
  ),
  burns: (
    <Icon>
      <path d="M12 21c-3.5 0-6-2.5-6-6 0-4 4-6 4-10 2.5 1.5 4 4 4 6 1-1 1.5-2 1.5-3 2 1.5 2.5 4 2.5 7 0 3.5-2.5 6-6 6Z" />
      <path d="M12 21c-1.5 0-2.5-1-2.5-2.5 0-2 2.5-3 2.5-5 1.5 1 2.5 3 2.5 5S13.5 21 12 21Z" />
    </Icon>
  ),
  dengue: (
    <Icon>
      <path d="M12 9v9M9 6l3 3 3-3M12 9 7 7M12 9l5-2M12 12l-6 1M12 12l6 1M12 15l-5 3M12 15l5 3" />
    </Icon>
  ),
  snakebite: (
    <Icon>
      <path d="M5 19c3 0 4-2 4-4s-2-3-2-5 1.5-4 4-4 4 1.5 4 3.5-2 3-2 5 1 3.5 3.5 3.5" />
      <path d="M11 6h.01M19 4l-2 2 2 2" />
    </Icon>
  ),
  poisoning: (
    <Icon>
      <path d="M9 3h6M10 3v5l-4 7a3 3 0 0 0 2.6 5h6.8A3 3 0 0 0 18 15l-4-7V3" />
      <path d="M9.5 14.5 14.5 17M14.5 14.5 9.5 17" />
    </Icon>
  ),
  breathing: (
    <Icon>
      <path d="M12 4v7M12 11c-1 2-4 2-5 5-.7 2 0 4 2 4 2.5 0 3-3 3-5M12 11c1 2 4 2 5 5 .7 2 0 4-2 4-2.5 0-3-3-3-5" />
    </Icon>
  ),
  fever: (
    <Icon>
      <path d="M10 14.5V5a2 2 0 0 1 4 0v9.5a4 4 0 1 1-4 0Z" />
      <path d="M12 9v7" />
    </Icon>
  ),
  vomiting: (
    <Icon>
      <path d="M12 3c-3 4.5-5 7.5-5 10.5a5 5 0 0 0 10 0C17 10.5 15 7.5 12 3Z" />
      <path d="M10 14.5a2 2 0 0 0 2 2" />
    </Icon>
  ),
  other: (
    <Icon>
      <path d="M12 3v18M3 12h18" />
      <rect x="3" y="3" width="18" height="18" rx="5" />
    </Icon>
  ),
};

export const MicIcon = () => (
  <Icon>
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
  </Icon>
);

export const PhoneIcon = ({ size = 22 }: { size?: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden>
    <path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1L6.6 10.8Z" />
  </svg>
);

export const PinIcon = () => (
  <Icon>
    <path d="M12 21s-6-5.3-6-10.5a6 6 0 0 1 12 0C18 15.7 12 21 12 21Z" />
    <circle cx="12" cy="10.5" r="2.2" />
  </Icon>
);

export const CheckIcon = ({ size = 16 }: { size?: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="m5 12 5 5 9-10" />
  </svg>
);

export const BackIcon = () => (
  <Icon>
    <path d="M15 5 8 12l7 7" />
  </Icon>
);
