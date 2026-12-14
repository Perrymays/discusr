import { FREE_WORD_LIMIT } from "../moderation";
import { FREE_CHAR_LIMIT } from "../plans";
import { ui } from "../lib";

export function WordMeter({ words, chars, limit = FREE_CHAR_LIMIT }) {
  const cap = limit > 0 ? limit : FREE_CHAR_LIMIT;
  const overChars = chars > cap;
  const overWords = cap === FREE_CHAR_LIMIT && words > FREE_WORD_LIMIT;
  const over = overChars || overWords;
  const warn = !over && chars >= Math.max(1, cap - 20);
  const color = over ? "#e11d48" : warn ? "#d97706" : "#0f6e6b";
  const radius = 9;
  const circumference = 2 * Math.PI * radius;
  const progress = Math.min(chars / cap, 1);
  const dash = circumference * (chars === 0 ? 0 : progress);
  const shownChars = chars.toLocaleString("en-US");
  const shownCap = cap.toLocaleString("en-US");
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
        <span className="block">{shownChars}/{shownCap}</span>
        {overWords ? <span className="block">{words}/{FREE_WORD_LIMIT} words</span> : null}
      </span>
      <span className="sr-only">
        {shownChars} of {shownCap} characters.
        {overChars ? ` ${chars - cap} characters over the limit.` : ""}
        {overWords ? ` ${words - FREE_WORD_LIMIT} words over the free limit.` : ""}
      </span>
    </div>
  );
}
