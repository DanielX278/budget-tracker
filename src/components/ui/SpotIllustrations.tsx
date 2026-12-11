/**
 * Multi-stroke Oklab Bezier ribbon spot echoes for empty states, onboarding,
 * and mobile pairing screens. Shares the exact geometric ribbon vocabulary and
 * light-porcelain Oklab palettes of the Kinetic Porcelain Atelier Flux Knot.
 */

interface SpotArtProps {
  className?: string;
}

/**
 * Forest / Teal 6-strand Prism Check Bloom — serene harmonic rosette with an
 * open flowing ribbon check for Inbox Zero and settled states.
 */
export function AllCaughtUpArt({ className }: SpotArtProps) {
  return (
    <svg viewBox="0 0 120 88" fill="none" className={className} aria-hidden="true">
      <defs>
        <radialGradient id="spot-caughtup-wash" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#2D9B6E" stopOpacity="0.2" />
          <stop offset="68%" stopColor="#52B788" stopOpacity="0.08" />
          <stop offset="100%" stopColor="#52B788" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="60" cy="44" rx="46" ry="34" fill="url(#spot-caughtup-wash)" />
      {/* Outer harmonic petals */}
      <path
        d="M24 44 C24 26, 42 15, 60 15 C78 15, 96 26, 96 44 C96 62, 78 73, 60 73"
        stroke="#52B788"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeOpacity="0.72"
      />
      <path
        d="M94 35 C87 19, 68 12, 49 16 C31 20, 21 36, 26 53 C31 69, 49 77, 68 72"
        stroke="#0F766E"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeOpacity="0.82"
      />
      <path
        d="M32 62 C44 74, 67 76, 82 65 C95 55, 97 38, 88 26"
        stroke="#2D9B6E"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeOpacity="0.68"
      />
      {/* Inner geometric equilibrium ring */}
      <path
        d="M39 44 C39 32, 48 24, 60 24 C72 24, 81 32, 81 44 C81 56, 72 64, 60 64 C51 64, 44 59, 41 52"
        stroke="#1B6B4A"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeOpacity="0.62"
      />
      {/* Flowing multi-strand check ribbon */}
      <path
        d="M44 45.5 C48.5 49.5, 52 53.5, 55.2 56.2 C61.5 48.2, 69 39.2, 78.5 31.5"
        stroke="#1B6B4A"
        strokeWidth="3.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M47 43 C50.8 46.6, 53.6 49.8, 56 52 C61.8 44.8, 69 36.8, 79 29"
        stroke="#2D9B6E"
        strokeWidth="2.0"
        strokeLinecap="round"
        strokeOpacity="0.86"
      />
    </svg>
  );
}

/**
 * Ocean / Aqua 6-strand Laminar Stream & Origin Node — calm harmonic flow lines
 * converging toward a crisp geometric origin ready for the first ledger entry.
 */
export function EmptyLedgerArt({ className }: SpotArtProps) {
  return (
    <svg viewBox="0 0 120 88" fill="none" className={className} aria-hidden="true">
      <defs>
        <radialGradient id="spot-ledger-wash" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#0096C7" stopOpacity="0.19" />
          <stop offset="68%" stopColor="#2EC4B6" stopOpacity="0.07" />
          <stop offset="100%" stopColor="#2EC4B6" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="60" cy="45" rx="48" ry="33" fill="url(#spot-ledger-wash)" />
      {/* Layered horizontal harmonic currents */}
      <path
        d="M16 54 C32 54, 42 36, 60 36 C78 36, 88 26, 104 26"
        stroke="#006BA6"
        strokeWidth="3.1"
        strokeLinecap="round"
      />
      <path
        d="M18 62 C36 60, 46 44, 64 44 C82 44, 90 36, 103 34"
        stroke="#0096C7"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeOpacity="0.88"
      />
      <path
        d="M22 44 C37 42, 47 28, 66 28 C80 28, 91 21, 102 18"
        stroke="#2EC4B6"
        strokeWidth="2.0"
        strokeLinecap="round"
        strokeOpacity="0.82"
      />
      <path
        d="M20 70 C40 68, 52 54, 72 54 C86 54, 95 49, 104 46"
        stroke="#38A3A5"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeOpacity="0.66"
      />
      {/* Focal origin orbital & compass cross */}
      <path
        d="M46 44 C46 34, 52 28, 60 28 C68 28, 74 34, 74 44 C74 54, 68 60, 60 60 C54 60, 49 56, 47 50"
        stroke="#006BA6"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeOpacity="0.58"
      />
      <path
        d="M60 37 V51 M53 44 H67"
        stroke="#006BA6"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * Portfolio / Iris / Gold 6-strand Origami Envelope Prism — folded geometric
 * envelope contours embraced by an aspirational celestial arc.
 */
export function EmptyProjectsArt({ className }: SpotArtProps) {
  return (
    <svg viewBox="0 0 120 88" fill="none" className={className} aria-hidden="true">
      <defs>
        <radialGradient id="spot-projects-wash" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#A82CC2" stopOpacity="0.18" />
          <stop offset="68%" stopColor="#246BCE" stopOpacity="0.08" />
          <stop offset="100%" stopColor="#246BCE" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="60" cy="45" rx="46" ry="33" fill="url(#spot-projects-wash)" />
      {/* Outer superellipse envelope contour */}
      <path
        d="M25 34 C25 24, 31 20, 42 20 H78 C89 20, 95 24, 95 34 V56 C95 66, 89 70, 78 70 H42 C31 70, 25 66, 25 56 Z"
        stroke="#A82CC2"
        strokeWidth="2.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Folded origami flap ribbon */}
      <path
        d="M29 29 C41 39, 51 46, 60 50 C69 46, 79 39, 91 29"
        stroke="#246BCE"
        strokeWidth="2.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Inner origami facet folds */}
      <path
        d="M31 64 C39 57, 46 51, 52 46"
        stroke="#6D28D9"
        strokeWidth="2.0"
        strokeLinecap="round"
        strokeOpacity="0.72"
      />
      <path
        d="M89 64 C81 57, 74 51, 68 46"
        stroke="#6D28D9"
        strokeWidth="2.0"
        strokeLinecap="round"
        strokeOpacity="0.72"
      />
      {/* Celestial gold orbit sweep */}
      <path
        d="M17 53 C21 26, 46 11, 74 14 C89 16, 100 24, 104 35"
        stroke="#D99B00"
        strokeWidth="2.3"
        strokeLinecap="round"
        strokeOpacity="0.88"
      />
      {/* Inner faceted diamond seal */}
      <path
        d="M60 41 L66.5 48.5 L60 56 L53.5 48.5 Z"
        stroke="#D99B00"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Forest / Ocean / Gold 7-strand Ascending Trajectory Torus — sweeping upward
 * liquidity ribbons threading through a balanced vault ring.
 */
export function OnboardingWelcomeArt({ className }: SpotArtProps) {
  return (
    <svg viewBox="0 0 128 88" fill="none" className={className} aria-hidden="true">
      <defs>
        <radialGradient id="spot-welcome-wash" cx="52%" cy="48%" r="50%">
          <stop offset="0%" stopColor="#2D9B6E" stopOpacity="0.2" />
          <stop offset="65%" stopColor="#0096C7" stopOpacity="0.08" />
          <stop offset="100%" stopColor="#0096C7" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="64" cy="44" rx="52" ry="34" fill="url(#spot-welcome-wash)" />
      {/* Balanced vault torus rings */}
      <path
        d="M34 44 C34 25, 48 14, 65 14 C82 14, 96 25, 96 44 C96 63, 82 74, 65 74 C52 74, 41 67, 36 56"
        stroke="#0096C7"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeOpacity="0.74"
      />
      <path
        d="M44 44 C44 31, 53 22, 65 22 C77 22, 86 31, 86 44 C86 57, 77 66, 65 66"
        stroke="#2EC4B6"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeOpacity="0.7"
      />
      {/* Rising multi-strand liquidity wave */}
      <path
        d="M16 64 C34 62, 48 48, 66 41 C84 34, 96 24, 112 20"
        stroke="#1B6B4A"
        strokeWidth="3.3"
        strokeLinecap="round"
      />
      <path
        d="M18 71 C38 68, 52 55, 70 48 C88 41, 100 32, 113 28"
        stroke="#2D9B6E"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeOpacity="0.88"
      />
      <path
        d="M22 55 C39 53, 52 39, 69 33 C84 27, 96 19, 108 15"
        stroke="#006BA6"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeOpacity="0.8"
      />
      {/* Warm solar gold horizon accent arc */}
      <path
        d="M84 18 C95 14, 107 16, 113 25 C116 30, 115 37, 110 42"
        stroke="#D99B00"
        strokeWidth="2.3"
        strokeLinecap="round"
        strokeOpacity="0.85"
      />
    </svg>
  );
}

/**
 * Ocean / Forest 6-strand Sync Signal Bridge — twin geometric transceiver nodes
 * linked by cascading bidirectional Bezier propagation arcs.
 */
export function MobilePairArt({ className }: SpotArtProps) {
  return (
    <svg viewBox="0 0 120 88" fill="none" className={className} aria-hidden="true">
      <defs>
        <radialGradient id="spot-pair-wash" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#0096C7" stopOpacity="0.19" />
          <stop offset="68%" stopColor="#2D9B6E" stopOpacity="0.08" />
          <stop offset="100%" stopColor="#2D9B6E" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="60" cy="44" rx="48" ry="34" fill="url(#spot-pair-wash)" />
      {/* Left phone capsule geometry */}
      <path
        d="M22 30 C22 23, 26 20, 32 20 C38 20, 42 23, 42 30 V58 C42 65, 38 68, 32 68 C26 68, 22 65, 22 58 Z"
        stroke="#006BA6"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Right desktop vault squircle ring */}
      <path
        d="M74 34 C74 25, 80 21, 88 21 C96 21, 102 25, 102 34 V54 C102 63, 96 67, 88 67 C80 67, 74 63, 74 54 Z"
        stroke="#1B6B4A"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Bidirectional parabolic signal ribbons */}
      <path
        d="M44 36 C53 26, 63 26, 72 36"
        stroke="#0096C7"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <path
        d="M72 52 C63 62, 53 62, 44 52"
        stroke="#2D9B6E"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <path
        d="M44 44 C52 40, 64 48, 72 44"
        stroke="#2EC4B6"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeOpacity="0.88"
      />
      {/* Outer harmonic propagation arcs */}
      <path
        d="M48 24 C56 17, 64 17, 71 24"
        stroke="#0096C7"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeOpacity="0.58"
      />
      <path
        d="M71 64 C64 71, 56 71, 48 64"
        stroke="#52B788"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeOpacity="0.62"
      />
    </svg>
  );
}
