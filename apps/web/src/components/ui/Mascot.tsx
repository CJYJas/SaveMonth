type MascotMood = "happy" | "cheering" | "thinking" | "resting";

interface MascotProps {
  mood?: MascotMood;
  size?: number;
  className?: string;
}

/** Lightweight inline SVG piggy-coin finance buddy (zero external assets). */
export function Mascot({
  mood = "happy",
  size = 56,
  className = "",
}: MascotProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      {/* Soft coin halo */}
      <circle
        cx="32"
        cy="34"
        r="26"
        fill="var(--sm-accent-soft)"
        stroke="var(--sm-accent-border)"
        strokeWidth="2"
      />
      {/* Ears */}
      <path
        d="M17 23c-2-5 1-10 6-9l4 5"
        fill="#F9C5D1"
        stroke="var(--sm-ink)"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M47 23c2-5-1-10-6-9l-4 5"
        fill="#F9C5D1"
        stroke="var(--sm-ink)"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Coin slot */}
      <rect
        x="25"
        y="15.5"
        width="14"
        height="3.5"
        rx="1.75"
        fill="var(--sm-accent)"
      />
      {mood === "cheering" && (
        <circle
          cx="32"
          cy="10"
          r="5"
          fill="#FDE68A"
          stroke="var(--sm-amber-ink)"
          strokeWidth="1.6"
        />
      )}
      {/* Piggy face */}
      <ellipse
        cx="32"
        cy="36"
        rx="19"
        ry="16.5"
        fill="#FDE2E8"
        stroke="var(--sm-ink)"
        strokeWidth="2"
      />
      {/* Cheeks */}
      <circle cx="19" cy="38" r="2.7" fill="#F9A8B8" opacity="0.7" />
      <circle cx="45" cy="38" r="2.7" fill="#F9A8B8" opacity="0.7" />
      {/* Eyes */}
      {mood === "resting" ? (
        <>
          <path
            d="M21 31.5c1.5 1.5 3.5 1.5 5 0"
            stroke="var(--sm-ink)"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path
            d="M38 31.5c1.5 1.5 3.5 1.5 5 0"
            stroke="var(--sm-ink)"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </>
      ) : (
        <>
          <circle cx="23.5" cy="31" r="2.1" fill="var(--sm-ink)" />
          <circle cx="40.5" cy="31" r="2.1" fill="var(--sm-ink)" />
        </>
      )}
      {/* Snout */}
      <ellipse
        cx="32"
        cy="38.5"
        rx="7.5"
        ry="5.2"
        fill="#F9C5D1"
        stroke="var(--sm-ink)"
        strokeWidth="1.8"
      />
      <circle cx="29.5" cy="38.2" r="1.15" fill="var(--sm-ink)" />
      <circle cx="34.5" cy="38.2" r="1.15" fill="var(--sm-ink)" />
      {/* Expression */}
      {mood === "thinking" ? (
        <path
          d="M28.5 46.5h7"
          stroke="var(--sm-ink)"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      ) : (
        <path
          d="M27.5 45.5c2.2 2.2 6.8 2.2 9 0"
          stroke="var(--sm-ink)"
          strokeWidth="1.9"
          strokeLinecap="round"
        />
      )}
    </svg>
  );
}
