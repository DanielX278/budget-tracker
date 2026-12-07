import type { InfoTopicId } from './infoTypes';

interface ArtProps {
  className?: string;
}

export function GettingStartedArt({ className }: ArtProps) {
  return (
    <svg viewBox="0 0 128 96" fill="none" className={className} aria-hidden="true">
      {/* Soft backdrop */}
      <ellipse cx="64" cy="52" rx="50" ry="34" fill="#10B981" fillOpacity="0.14" />
      {/* Forecast curve card */}
      <rect x="44" y="16" width="72" height="58" rx="14" fill="#FFFFFF" fillOpacity="0.92" />
      <rect x="44" y="16" width="72" height="58" rx="14" stroke="#10B981" strokeOpacity="0.22" strokeWidth="1.5" />
      <path
        d="M54 57 C64 55, 68 44, 78 46 C88 48, 94 31, 105 29"
        stroke="#059669"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      <path
        d="M54 57 C64 55, 68 44, 78 46 C88 48, 94 31, 105 29 L105 64 L54 64 Z"
        fill="#10B981"
        fillOpacity="0.14"
      />
      <circle cx="105" cy="29" r="4.5" fill="#059669" />
      <circle cx="105" cy="29" r="8" fill="#10B981" fillOpacity="0.22" />
      {/* Back USD coin */}
      <circle cx="48" cy="64" r="18" fill="#34D399" />
      <circle cx="48" cy="64" r="13.5" stroke="#FFFFFF" strokeOpacity="0.55" strokeWidth="1.5" />
      <text x="48" y="69" textAnchor="middle" fill="#064E3B" fontSize="14" fontWeight="700" fontFamily="system-ui, sans-serif">
        $
      </text>
      {/* Front EUR coin */}
      <circle cx="30" cy="48" r="20" fill="#059669" />
      <circle cx="30" cy="48" r="15" stroke="#A7F3D0" strokeOpacity="0.65" strokeWidth="1.5" />
      <text x="30" y="54" textAnchor="middle" fill="#FFFFFF" fontSize="16" fontWeight="700" fontFamily="system-ui, sans-serif">
        €
      </text>
    </svg>
  );
}

export function PhoneSyncArt({ className }: ArtProps) {
  return (
    <svg viewBox="0 0 128 96" fill="none" className={className} aria-hidden="true">
      <ellipse cx="62" cy="52" rx="48" ry="34" fill="#0EA5E9" fillOpacity="0.14" />
      {/* Contactless waves */}
      <path d="M84 26 C92 32, 92 44, 84 50" stroke="#0284C7" strokeWidth="2.8" strokeLinecap="round" strokeOpacity="0.85" />
      <path d="M92 20 C104 30, 104 46, 92 56" stroke="#38BDF8" strokeWidth="2.6" strokeLinecap="round" strokeOpacity="0.7" />
      <path d="M100 14 C115 27, 115 49, 100 62" stroke="#7DD3FC" strokeWidth="2.4" strokeLinecap="round" strokeOpacity="0.55" />
      {/* Sleek phone */}
      <rect x="26" y="12" width="46" height="74" rx="12" fill="#0F172A" />
      <rect x="30" y="16" width="38" height="66" rx="8.5" fill="#F0F9FF" />
      <rect x="43" y="20" width="12" height="3" rx="1.5" fill="#0F172A" fillOpacity="0.2" />
      {/* Mini card inside phone */}
      <rect x="35" y="29" width="28" height="18" rx="4.5" fill="#0284C7" />
      <circle cx="56" cy="38" r="3.5" fill="#7DD3FC" />
      <rect x="39" y="40" width="10" height="2.5" rx="1.25" fill="#FFFFFF" fillOpacity="0.7" />
      {/* Floating captured pill */}
      <rect x="50" y="54" width="66" height="26" rx="13" fill="#FFFFFF" />
      <rect x="50" y="54" width="66" height="26" rx="13" stroke="#0EA5E9" strokeOpacity="0.3" strokeWidth="1.5" />
      <circle cx="63" cy="67" r="6.5" fill="#10B981" />
      <path d="M60 67 L62.2 69.2 L66.5 64.8" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <text x="74" y="71" fill="#0F172A" fontSize="11.5" fontWeight="700" fontFamily="system-ui, sans-serif">
        12.50
      </text>
    </svg>
  );
}

export function ReceiptsArt({ className }: ArtProps) {
  return (
    <svg viewBox="0 0 128 96" fill="none" className={className} aria-hidden="true">
      <ellipse cx="64" cy="52" rx="48" ry="34" fill="#F59E0B" fillOpacity="0.15" />
      {/* Paper receipt with scalloped bottom */}
      <path
        d="M34 14 H82 C85.3 14 88 16.7 88 20 V79 L82 74 L76 79 L70 74 L64 79 L58 74 L52 79 L46 74 L40 79 L34 74 V20 C34 16.7 36.7 14 40 14 Z"
        fill="#FFFFFF"
        stroke="#F59E0B"
        strokeOpacity="0.35"
        strokeWidth="1.5"
      />
      {/* Receipt lines */}
      <rect x="43" y="25" width="22" height="4" rx="2" fill="#FDE68A" />
      <rect x="43" y="34" width="34" height="3.5" rx="1.75" fill="#E2E8F0" />
      <rect x="43" y="42" width="26" height="3.5" rx="1.75" fill="#E2E8F0" />
      {/* Highlighted total line */}
      <rect x="41" y="53" width="40" height="11" rx="4" fill="#FEF3C7" />
      <rect x="46" y="57" width="14" height="3" rx="1.5" fill="#D97706" />
      <rect x="66" y="57" width="10" height="3" rx="1.5" fill="#B45309" />
      {/* Scan beam */}
      <rect x="24" y="48" width="74" height="3" rx="1.5" fill="#F59E0B" />
      {/* Floating email badge */}
      <rect x="76" y="16" width="34" height="24" rx="7" fill="#D97706" />
      <path d="M81 22 L93 30 L105 22" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function CategorizationArt({ className }: ArtProps) {
  return (
    <svg viewBox="0 0 128 96" fill="none" className={className} aria-hidden="true">
      <ellipse cx="64" cy="52" rx="48" ry="34" fill="#8B5CF6" fillOpacity="0.15" />
      {/* Glowing central spark diamond */}
      <path
        d="M54 18 C54 34, 62 42, 78 42 C62 42, 54 50, 54 66 C54 50, 46 42, 30 42 C46 42, 54 34, 54 18 Z"
        fill="#7C3AED"
      />
      <circle cx="28" cy="24" r="4" fill="#A78BFA" />
      <circle cx="38" cy="70" r="3" fill="#C4B5FD" />
      {/* Sorted category pill 1 */}
      <rect x="66" y="22" width="52" height="22" rx="11" fill="#FFFFFF" />
      <rect x="66" y="22" width="52" height="22" rx="11" stroke="#8B5CF6" strokeOpacity="0.28" strokeWidth="1.5" />
      <circle cx="77" cy="33" r="4.5" fill="#10B981" />
      <rect x="86" y="31" width="22" height="4" rx="2" fill="#334155" />
      {/* Sorted category pill 2 */}
      <rect x="58" y="52" width="58" height="22" rx="11" fill="#FFFFFF" />
      <rect x="58" y="52" width="58" height="22" rx="11" stroke="#8B5CF6" strokeOpacity="0.28" strokeWidth="1.5" />
      <circle cx="69" cy="63" r="4.5" fill="#F59E0B" />
      <rect x="78" y="61" width="28" height="4" rx="2" fill="#334155" />
    </svg>
  );
}

export function PrivacyVaultArt({ className }: ArtProps) {
  return (
    <svg viewBox="0 0 128 96" fill="none" className={className} aria-hidden="true">
      <ellipse cx="64" cy="52" rx="48" ry="34" fill="#14B8A6" fillOpacity="0.15" />
      {/* Local folder */}
      <path
        d="M22 30 C22 25.5 25.5 22 30 22 H47 L53 29 H90 C94.5 29 98 32.5 98 37 V68 C98 72.5 94.5 76 90 76 H30 C25.5 76 22 72.5 22 68 V30 Z"
        fill="#0D9488"
      />
      <rect x="26" y="37" width="68" height="35" rx="8" fill="#CCFBF1" fillOpacity="0.3" />
      {/* Shield badge */}
      <path
        d="M84 32 L106 40 V55 C106 67 96.5 75.5 84 80 C71.5 75.5 62 67 62 55 V40 L84 32 Z"
        fill="#FFFFFF"
        stroke="#0F766E"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <path
        d="M75.5 55.5 L81.5 61.5 L93.5 49.5"
        stroke="#0D9488"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function SelfHostingArt({ className }: ArtProps) {
  return (
    <svg viewBox="0 0 128 96" fill="none" className={className} aria-hidden="true">
      <ellipse cx="64" cy="52" rx="48" ry="32" fill="#F43F5E" fillOpacity="0.13" />
      {/* Gentle flight trail */}
      <path
        d="M20 70 C36 66, 46 58, 56 48"
        stroke="#FB7185"
        strokeWidth="2.5"
        strokeDasharray="4 5"
        strokeLinecap="round"
      />
      {/* Paper plane */}
      <path d="M36 42 L104 20 L76 76 L62 54 L36 42 Z" fill="#E11D48" />
      <path d="M104 20 L62 54 L66 70 L76 76 L104 20 Z" fill="#FB7185" />
      <path d="M104 20 L55 50" stroke="#FFFFFF" strokeOpacity="0.55" strokeWidth="1.5" />
    </svg>
  );
}

export function TopicIllustration({
  topicId,
  className,
}: {
  topicId: InfoTopicId;
  className?: string;
}) {
  switch (topicId) {
    case 'getting-started':
      return <GettingStartedArt className={className} />;
    case 'phone-sync':
      return <PhoneSyncArt className={className} />;
    case 'receipts-email':
      return <ReceiptsArt className={className} />;
    case 'categorization-ai':
      return <CategorizationArt className={className} />;
    case 'privacy-backups':
      return <PrivacyVaultArt className={className} />;
    case 'self-hosting':
      return <SelfHostingArt className={className} />;
  }
}
