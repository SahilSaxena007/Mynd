import type { ReactNode, SVGProps } from "react";

// B10: the line icons from the mock-ups (24px grid, 2px stroke), and logo E.
type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function Line({ size = 22, children, ...props }: IconProps & { children: ReactNode }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>{children}</svg>;
}

export const SunIcon = (p: IconProps) => <Line {...p}><circle cx="12" cy="12" r="4" />
  <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></Line>;
export const SpacesIcon = (p: IconProps) => <Line {...p}><rect x="3" y="3" width="7" height="7" rx="1.5" />
  <rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" />
  <rect x="14" y="14" width="7" height="7" rx="1.5" /></Line>;
export const MicIcon = (p: IconProps) => <Line {...p}><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></Line>;
export const CapturesIcon = (p: IconProps) => <Line {...p}><path d="M4 13h4l2 3h4l2-3h4" />
  <path d="M5.5 6.5 4 13v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5l-1.5-6.5A2 2 0 0 0 16.6 5H7.4a2 2 0 0 0-1.9 1.5z" /></Line>;
export const ThoughtIcon = (p: IconProps) => <Line {...p}><path d="M20 12a8 8 0 0 1-11.6 7.1L4 20l1-4.1A8 8 0 1 1 20 12z" /></Line>;
export const LinkIcon = (p: IconProps) => <Line {...p}><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
  <path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></Line>;
export const SearchIcon = (p: IconProps) => <Line {...p}><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></Line>;
export const PeopleIcon = (p: IconProps) => <Line {...p}><circle cx="9" cy="8" r="3" /><circle cx="17" cy="9" r="2.5" />
  <path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M15 14.5c2.8 0 5 2.2 5 5" /></Line>;
export const CalendarIcon = (p: IconProps) => <Line {...p}><rect x="3" y="4" width="18" height="17" rx="2" /><path d="M8 2v4M16 2v4M3 10h18" /></Line>;
export const CheckCircleIcon = (p: IconProps) => <Line {...p}><circle cx="12" cy="12" r="9" /><path d="M8 12.5l2.5 2.5L16 9.5" /></Line>;
export const ChevronLeftIcon = (p: IconProps) => <Line {...p}><path d="M15 18l-6-6 6-6" /></Line>;
export const CopyIcon = (p: IconProps) => <Line {...p}><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V6a2 2 0 0 1 2-2h8" /></Line>;
export const ListIcon = (p: IconProps) => <Line {...p}><path d="M9 6h11M9 12h11M9 18h11" /><circle cx="4.5" cy="6" r="1" /><circle cx="4.5" cy="12" r="1" /><circle cx="4.5" cy="18" r="1" /></Line>;
export const PlayIcon = ({ size = 18, color = "currentColor" }: { size?: number; color?: string }) =>
  <svg width={size} height={size} viewBox="0 0 24 24" fill={color} aria-hidden="true"><path d="M7 4.5v15l13-7.5z" /></svg>;

// Logo E: a white ring holding a gold dot on violet; the same dot sits in "my·nd".
export function LogoRing({ size = 20 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 120 120" aria-hidden="true">
    <circle cx="60" cy="60" r="46" fill="none" stroke="#FFFFFF" strokeWidth="14" />
    <circle cx="78" cy="42" r="11" fill="#FFD166" />
  </svg>;
}

export function Wordmark() {
  return <span className="wordmark">my<span className="dot">·</span>nd</span>;
}
