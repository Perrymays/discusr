export function Spinner({ className = "h-4 w-4" }) {
  return (
    <svg className={`animate-spin ${className}`} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="3" className="opacity-30" />
      <path d="M12 3a9 9 0 0 1 9 9" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export function BusyLabel({ busy, idle, pending }) {
  if (!busy) return idle;
  return (
    <span className="inline-flex items-center justify-center gap-1.5">
      <Spinner />
      {pending}
    </span>
  );
}
