import { ui } from "../lib";

export function SourceQuote({ source }) {
  if (!source?.text) return null;
  return (
    <figure className={`mt-3 rounded-2xl border px-3.5 py-3 ${ui.line}`}>
      <blockquote className="text-[15px] leading-6">“{source.text}”</blockquote>
      <figcaption className={`mt-2 text-[13px] ${ui.muted}`}>{source.citation}</figcaption>
    </figure>
  );
}
