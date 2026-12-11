import { cx } from "../lib";

export function Mark({ className }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <rect x="1" y="1" width="30" height="30" rx="9" fill="currentColor" />
      <path d="M8.5 13.2c1.8-2.3 4.2-3.5 7.5-3.5s5.7 1.2 7.5 3.5" fill="none" stroke="white" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M8.5 18.8c1.8 2.3 4.2 3.5 7.5 3.5s5.7-1.2 7.5-3.5" fill="none" stroke="white" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function Logo({ word = true, className, markClassName = "h-7 w-7" }) {
  return (
    <span className={cx("inline-flex items-center gap-2 text-[#0f6e6b]", className)}>
      <Mark className={markClassName} />
      {word && (
        <span className="font-display text-[26px] font-semibold leading-none tracking-[-0.03em] text-[#0f1419] dark:text-white">
          Discusr
        </span>
      )}
    </span>
  );
}
