import { useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { cx, ui } from "../lib";

const COPY = "Discusr Seal — earned, never bought. Awarded for consistent, civil, well-argued debate.";
const GOLD_COPY = "Discusr Admin. This gold seal belongs only to the Discusr admin account.";

export function SealMark({ className, gold = false }) {
  const fill = gold ? "#C6A24E" : "#0f6e6b";
  const ink = gold ? "#FFF8E7" : "white";
  return (
    <svg viewBox="0 0 16 16" className={className} aria-hidden="true">
      <ellipse cx="8" cy="8" rx="7.2" ry="6.15" fill={fill} />
      <ellipse cx="8" cy="8" rx="5.35" ry="4.35" fill="none" stroke={ink} strokeWidth="0.7" />
      <path d="M4.7 7.15c.85-1.15 1.9-1.7 3.3-1.7s2.45.55 3.3 1.7" fill="none" stroke={ink} strokeWidth="1.05" strokeLinecap="round" />
      <path d="M4.7 8.85c.85 1.15 1.9 1.7 3.3 1.7s2.45-.55 3.3-1.7" fill="none" stroke={ink} strokeWidth="1.05" strokeLinecap="round" />
    </svg>
  );
}

export function UserSeal({ user, className }) {
  if (user?.sealGold) return <SealBadge gold className={className} />;
  if (user?.seal) return <SealBadge className={className} />;
  return null;
}

export function WellArguedIcon({ active, className }) {
  if (active) return <SealMark className={className} />;
  return (
    <svg viewBox="0 0 16 16" className={className} aria-hidden="true">
      <ellipse cx="8" cy="8" rx="6.2" ry="5.2" fill="none" stroke="currentColor" strokeWidth="1.35" />
      <path d="M5 7.2c.75-1 1.7-1.5 3-1.5s2.25.5 3 1.5" fill="none" stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" />
      <path d="M5 8.8c.75 1 1.7 1.5 3 1.5s2.25-.5 3-1.5" fill="none" stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" />
    </svg>
  );
}

export function SealBadge({ className, gold = false }) {
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState(null);
  const rootRef = useRef(null);
  const buttonRef = useRef(null);
  const titleId = useId();

  const placeSheet = () => {
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;
    const width = 248;
    const left = Math.max(12, Math.min(rect.left, window.innerWidth - width - 12));
    const below = rect.bottom + 8;
    const flip = below + 148 > window.innerHeight;
    setPlace({ left, top: flip ? Math.max(12, rect.top - 148) : below, width });
  };

  useEffect(() => {
    if (!open) return undefined;
    placeSheet();
    const onPointer = (event) => {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    };
    const onKey = (event) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", placeSheet);
    window.addEventListener("scroll", placeSheet, true);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", placeSheet);
      window.removeEventListener("scroll", placeSheet, true);
    };
  }, [open]);

  return (
    <span ref={rootRef} className={cx("relative inline-flex shrink-0", className)}>
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-label={gold ? "Discusr gold seal" : "Discusr Seal, earned, never bought"}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          setOpen((value) => !value);
        }}
        className="pointer-events-auto relative z-20 grid h-4 w-[18px] place-items-center rounded-full"
      >
        <SealMark gold={gold} className="h-4 w-[18px]" />
      </button>
      {open && place && (
        <span
          role="dialog"
          aria-labelledby={titleId}
          style={{ position: "fixed", top: place.top, left: place.left, width: place.width }}
          className={`z-50 rounded-2xl border p-3 text-left shadow-xl ${ui.line} bg-white dark:bg-[#16181c]`}
        >
          <span id={titleId} className="block text-[13px] font-bold leading-5">{gold ? GOLD_COPY : COPY}</span>
          <Link
            to="/seal"
            onClick={(event) => event.stopPropagation()}
            className={`pointer-events-auto mt-2 inline-block text-[13px] font-semibold hover:underline ${ui.accent}`}
          >
            How the Seal is earned
          </Link>
        </span>
      )}
    </span>
  );
}

const LIMITS = { accountDays: 90, cleanDays: 90, posts: 50, traditions: 3, minWords: 40 };

export function SealProgress({ stats, limits = LIMITS }) {
  if (!stats) return null;
  const paused = stats.cleanDays < limits.cleanDays;
  const rows = [
    {
      label: "Account age",
      detail: `${Math.min(stats.accountDays, limits.accountDays)}/${limits.accountDays} days`,
      value: stats.accountDays,
      max: limits.accountDays,
      paused: false,
    },
    {
      label: "No strikes",
      detail: paused ? `${stats.cleanDays}/${limits.cleanDays} clean days` : `${limits.cleanDays}/${limits.cleanDays} clean days`,
      value: stats.cleanDays,
      max: limits.cleanDays,
      paused,
    },
    {
      label: "Substantive posts",
      detail: `${Math.min(stats.posts, limits.posts)}/${limits.posts} posts`,
      value: stats.posts,
      max: limits.posts,
      paused: false,
    },
    {
      label: "Other traditions",
      detail: `${Math.min(stats.traditions, limits.traditions)}/${limits.traditions} traditions`,
      value: stats.traditions,
      max: limits.traditions,
      paused: false,
    },
  ];

  return (
    <section id="seal-progress" className={`mt-3 rounded-2xl border px-3.5 py-3 ${ui.line}`}>
      <div className="flex items-center gap-2.5">
        <SealMark className="h-9 w-10 shrink-0" />
        <div>
          <h3 className="text-[15px] font-bold leading-5">Seal progress</h3>
          <p className={`text-[13px] ${ui.muted}`}>Earned, never bought.</p>
        </div>
      </div>
      <ul className="mt-3 space-y-2.5">
        {rows.map((row) => {
          const width = `${Math.max(4, Math.min(100, (row.value / row.max) * 100))}%`;
          return (
            <li key={row.label}>
              <div className="flex items-baseline justify-between gap-3 text-[13px]">
                <span className="font-medium">{row.label}</span>
                <span className={cx("shrink-0 tabular-nums", row.paused ? "font-semibold text-amber-700 dark:text-amber-300" : ui.muted)}>
                  {row.detail}
                </span>
              </div>
              <div className={`mt-1 h-1.5 overflow-hidden rounded-full ${ui.soft}`}>
                <div className={cx("h-full rounded-full", row.paused ? "bg-amber-500" : "bg-[#0f6e6b]")} style={{ width }} />
              </div>
            </li>
          );
        })}
      </ul>
      <p className={`mt-3 text-[12.5px] leading-5 ${ui.muted}`}>
        A strike pauses the Seal until {limits.cleanDays} clean days pass. It cannot be purchased.
      </p>
      <Link to="/seal" className={`mt-1.5 inline-block text-[13px] font-semibold hover:underline ${ui.accent}`}>
        How the Seal is earned
      </Link>
    </section>
  );
}
