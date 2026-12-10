/**
 * Bespoke geometric flat-depth spot illustrations matching the craft of
 * `src/components/info/InfoIllustrations.tsx`. Used strictly for empty states,
 * onboarding, and mobile pairing screens.
 */

interface SpotArtProps {
  className?: string;
}

export function AllCaughtUpArt({ className }: SpotArtProps) {
  return (
    <svg viewBox="0 0 112 84" fill="none" className={className} aria-hidden="true">
      <ellipse cx="56" cy="46" rx="42" ry="28" fill="#10B981" fillOpacity="0.14" />
      <rect x="24" y="18" width="64" height="48" rx="14" fill="#FFFFFF" />
      <rect x="24" y="18" width="64" height="48" rx="14" stroke="#10B981" strokeOpacity="0.25" strokeWidth="1.5" />
      <rect x="36" y="31" width="24" height="4" rx="2" fill="#D1FAE5" />
      <rect x="36" y="40" width="38" height="4" rx="2" fill="#E2E8F0" />
      <rect x="36" y="49" width="28" height="4" rx="2" fill="#E2E8F0" />
      <circle cx="80" cy="56" r="15" fill="#047857" />
      <path d="M74 56.2 L78.2 60.4 L86.5 52" stroke="#FFFFFF" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function EmptyLedgerArt({ className }: SpotArtProps) {
  return (
    <svg viewBox="0 0 112 84" fill="none" className={className} aria-hidden="true">
      <ellipse cx="56" cy="46" rx="44" ry="28" fill="#0EA5E9" fillOpacity="0.13" />
      <rect x="22" y="16" width="68" height="52" rx="14" fill="#FFFFFF" />
      <rect x="22" y="16" width="68" height="52" rx="14" stroke="#0EA5E9" strokeOpacity="0.24" strokeWidth="1.5" />
      <circle cx="37" cy="32" r="6" fill="#E0F2FE" />
      <rect x="48" y="29" width="30" height="4" rx="2" fill="#BAE6FD" />
      <rect x="48" y="36" width="18" height="3" rx="1.5" fill="#E2E8F0" />
      <circle cx="37" cy="52" r="6" fill="#ECFDF5" />
      <rect x="48" y="49" width="24" height="4" rx="2" fill="#A7F3D0" />
      <rect x="48" y="56" width="30" height="3" rx="1.5" fill="#E2E8F0" />
      <circle cx="86" cy="22" r="10" fill="#0369A1" />
      <path d="M86 17.5 V26.5 M81.5 22 H90.5" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

export function EmptyProjectsArt({ className }: SpotArtProps) {
  return (
    <svg viewBox="0 0 112 84" fill="none" className={className} aria-hidden="true">
      <ellipse cx="56" cy="46" rx="44" ry="28" fill="#8B5CF6" fillOpacity="0.13" />
      <path
        d="M22 28 C22 23.6 25.6 20 30 20 H44 L50 26 H82 C86.4 26 90 29.6 90 34 V60 C90 64.4 86.4 68 82 68 H30 C25.6 68 22 64.4 22 60 V28 Z"
        fill="#FFFFFF"
        stroke="#8B5CF6"
        strokeOpacity="0.3"
        strokeWidth="1.5"
      />
      <rect x="32" y="38" width="48" height="8" rx="4" fill="#EDE9FE" />
      <rect x="32" y="38" width="30" height="8" rx="4" fill="#7C3AED" />
      <rect x="32" y="52" width="32" height="4" rx="2" fill="#E2E8F0" />
      <circle cx="82" cy="54" r="6" fill="#F59E0B" />
    </svg>
  );
}

export function OnboardingWelcomeArt({ className }: SpotArtProps) {
  return (
    <svg viewBox="0 0 128 84" fill="none" className={className} aria-hidden="true">
      <ellipse cx="64" cy="46" rx="50" ry="30" fill="#10B981" fillOpacity="0.13" />
      <rect x="42" y="14" width="68" height="52" rx="14" fill="#FFFFFF" />
      <rect x="42" y="14" width="68" height="52" rx="14" stroke="#10B981" strokeOpacity="0.24" strokeWidth="1.5" />
      <path d="M52 50 C62 48, 67 38, 76 40 C85 42, 91 27, 100 25" stroke="#047857" strokeWidth="3.2" strokeLinecap="round" />
      <path d="M52 50 C62 48, 67 38, 76 40 C85 42, 91 27, 100 25 L100 57 L52 57 Z" fill="#10B981" fillOpacity="0.14" />
      <circle cx="100" cy="25" r="4" fill="#047857" />
      <circle cx="32" cy="46" r="18" fill="#047857" />
      <circle cx="32" cy="46" r="13.5" stroke="#A7F3D0" strokeOpacity="0.6" strokeWidth="1.5" />
      <circle cx="46" cy="58" r="14" fill="#0EA5E9" />
      <circle cx="46" cy="58" r="10" stroke="#BAE6FD" strokeOpacity="0.65" strokeWidth="1.5" />
    </svg>
  );
}

export function MobilePairArt({ className }: SpotArtProps) {
  return (
    <svg viewBox="0 0 120 88" fill="none" className={className} aria-hidden="true">
      <ellipse cx="60" cy="48" rx="46" ry="30" fill="#0EA5E9" fillOpacity="0.14" />
      <path d="M78 24 C86 30, 86 42, 78 48" stroke="#0369A1" strokeWidth="2.6" strokeLinecap="round" strokeOpacity="0.85" />
      <path d="M86 18 C97 28, 97 44, 86 54" stroke="#38BDF8" strokeWidth="2.4" strokeLinecap="round" strokeOpacity="0.65" />
      <rect x="28" y="10" width="44" height="68" rx="12" fill="#16181D" />
      <rect x="32" y="14" width="36" height="60" rx="8.5" fill="#F0F9FF" />
      <rect x="44" y="18" width="12" height="3" rx="1.5" fill="#16181D" fillOpacity="0.2" />
      <rect x="37" y="27" width="26" height="17" rx="4.5" fill="#0369A1" />
      <circle cx="56" cy="35.5" r="3.2" fill="#7DD3FC" />
      <rect x="49" y="50" width="54" height="24" rx="12" fill="#FFFFFF" />
      <rect x="49" y="50" width="54" height="24" rx="12" stroke="#0EA5E9" strokeOpacity="0.28" strokeWidth="1.5" />
      <circle cx="61" cy="62" r="6" fill="#047857" />
      <path d="M58.5 62 L60.5 64 L64 60" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="71" y="60" width="22" height="4" rx="2" fill="#16181D" fillOpacity="0.75" />
    </svg>
  );
}
