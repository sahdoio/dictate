import { useId } from "react";

/** Dictate mark: a speech bubble shaped like a "D" carrying a voice waveform — you say it, the agent does it. */
export function LogoMark({ size = 32, className }: { size?: number; className?: string }) {
  const id = useId();
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#6366F1" />
          <stop offset="0.55" stopColor="#8B5CF6" />
          <stop offset="1" stopColor="#D946EF" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill={`url(#${id})`} />
      <path d="M18 15h14a16 16 0 0 1 0 32h-7l-7 6v-6z" fill="#fff" />
      <g fill="#7C5CF7">
        <rect x="23" y="27" width="4" height="8" rx="2" />
        <rect x="29.5" y="22" width="4" height="18" rx="2" />
        <rect x="36" y="25.5" width="4" height="11" rx="2" />
      </g>
    </svg>
  );
}

export function Logo({ size = 32 }: { size?: number }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <LogoMark size={size} />
      <span className="font-display text-xl font-extrabold tracking-tight text-zinc-900">
        Dictate<span className="text-violet-500">.</span>
      </span>
    </span>
  );
}
