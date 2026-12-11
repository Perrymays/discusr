import { Link } from "react-router-dom";
import { ui } from "../lib";

export function RichText({ text, className = "" }) {
  const parts = String(text || "").split(/(@[a-z0-9_]+)/gi);
  return (
    <p className={`whitespace-pre-wrap break-words text-[15px] leading-6 ${className}`}>
      {parts.map((part, index) => {
        if (part.startsWith("@") && part.length > 1) {
          return (
            <Link
              key={`${part}-${index}`}
              to={`/profile/${part.slice(1).toLowerCase()}`}
              onClick={(event) => event.stopPropagation()}
              className={`pointer-events-auto relative z-20 font-medium hover:underline ${ui.accent}`}
            >
              {part}
            </Link>
          );
        }
        return <span key={`${index}-${part.slice(0, 8)}`}>{part}</span>;
      })}
    </p>
  );
}
