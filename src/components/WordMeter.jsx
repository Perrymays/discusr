import { FREE_WORD_LIMIT } from "../moderation";
import { ui } from "../lib";

export function WordMeter({ words, chars }) {
  const over = words > FREE_WORD_LIMIT;
  const warn = !over && words >= FREE_WORD_LIMIT - 30;
  const color = over ? "#e11d48" : warn ? "#d97706" : "#0f6e6b";
  const radius = 9;
  const circumference = 2 * Math.PI * radius;
  const progress = Math.min(words / FREE_WORD_LIMIT, 1);
  const dash = circumference * (words === 0 ? 0 : progress);
  return (
    <div className="flex items-center gap-2" style={{ color }}>
      <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r={radius} fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2.4" />
        <circle
          cx="12"
          cy="12"
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeDasharray={`${dash} ${circumference}`}
          transform="rotate(-90 12 12)"
        />
      </svg>
      <span className={`text-right text-[12px] tabular-nums leading-4 ${over ? "" : ui.muted}`} style={over || warn ? { color } : undefined}>
        <span className="block">{words}/{FREE_WORD_LIMIT} words</span>
        <span className="block">{chars.toLocaleString("en-US")} characters</span>
      </span>
      <span className="sr-only">
        {words} of {FREE_WORD_LIMIT} free-tier words. {chars} characters.
        {over ? ` ${words - FREE_WORD_LIMIT} words over the limit.` : ""}
      </span>
    </div>
  );
}
