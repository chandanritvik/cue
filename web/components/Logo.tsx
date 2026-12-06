import { cn } from "@/lib/utils";

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={cn("h-8 w-8", className)} role="img" aria-label="Cue">
      <defs>
        <linearGradient id="cue-mark" x1="0" y1="0" x2="48" y2="48" gradientUnits="userSpaceOnUse">
          <stop stopColor="#7C6FF5" />
          <stop offset="1" stopColor="#4A3AD1" />
        </linearGradient>
      </defs>
      <rect width="48" height="48" rx="13" fill="url(#cue-mark)" />
      <circle cx="17" cy="24" r="4" fill="white" />
      <path
        d="M24 16.5a9.6 9.6 0 0 1 0 15"
        fill="none"
        stroke="white"
        strokeWidth="3"
        strokeLinecap="round"
        opacity="0.72"
      />
      <path
        d="M30 11.5a16 16 0 0 1 0 25"
        fill="none"
        stroke="white"
        strokeWidth="3"
        strokeLinecap="round"
        opacity="0.38"
      />
    </svg>
  );
}

export function Logo({
  className,
  compact = false,
  markClassName,
}: {
  className?: string;
  compact?: boolean;
  markClassName?: string;
}) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark className={cn("h-7 w-7", markClassName)} />
      {!compact ? (
        <span className="text-[17px] font-semibold tracking-[-0.04em] text-ink">cue</span>
      ) : null}
    </span>
  );
}
