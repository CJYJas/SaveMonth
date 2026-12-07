type MascotMood = "happy" | "cheering" | "thinking" | "resting";

interface MascotProps {
  mood?: MascotMood;
  size?: number;
  className?: string;
}

const MOOD_CLASS: Record<MascotMood, string> = {
  happy: "border-[var(--sm-accent-border)]",
  cheering: "border-[var(--sm-amber-border)] ring-2 ring-[var(--sm-amber-border)]/50",
  thinking: "border-[var(--sm-accent)]/60 ring-2 ring-[var(--sm-accent)]/25",
  resting: "border-[var(--sm-border-strong)] opacity-90",
};

/** SafeMonth shield-wallet mascot avatar across header, hero, empty, and status cards. */
export function Mascot({
  mood = "happy",
  size = 56,
  className = "",
}: MascotProps) {
  return (
    <span
      aria-hidden="true"
      data-mascot-mood={mood}
      style={{ width: size, height: size }}
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border bg-[var(--sm-accent-soft)] shadow-xs ${MOOD_CLASS[mood]} ${className}`}
    >
      <img
        src="/images/safemonth-mascot.jpg"
        alt=""
        width={size}
        height={size}
        className="h-full w-full scale-[1.2] object-cover object-center"
      />
    </span>
  );
}
