import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import ReactMarkdown from "react-markdown";
import { InnerHeader } from "../components/Chrome";
import rules from "../content/community-rules.md?raw";
import { useTitle } from "../useTitle";
import { ui } from "../lib";

const HEADING_IDS = {
  "2. Clean language and the strike system": "clean-language",
  "7. How moderation works": "moderation",
  "8. Appeals": "appeals",
};

function textOf(children) {
  if (children == null || typeof children === "boolean") return "";
  if (typeof children === "string" || typeof children === "number") return String(children);
  if (Array.isArray(children)) return children.map(textOf).join("");
  if (children?.props?.children) return textOf(children.props.children);
  return "";
}

function slug(text) {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}

function makeHeading(Tag, className) {
  return function Heading({ children }) {
    const label = textOf(children).trim();
    const id = HEADING_IDS[label] || slug(label);
    return <Tag id={id} className={`scroll-mt-20 ${className}`}>{children}</Tag>;
  };
}

const components = {
  h1: makeHeading("h1", "text-[26px] font-extrabold leading-8"),
  h2: makeHeading("h2", "mt-8 text-[20px] font-extrabold leading-7"),
  h3: makeHeading("h3", "mt-6 text-[17px] font-bold"),
  p: ({ children }) => <p className="mt-3 text-[15.5px] leading-7">{children}</p>,
  ul: ({ children }) => <ul className="mt-3 list-disc space-y-2 pl-5 text-[15.5px] leading-7">{children}</ul>,
  ol: ({ children }) => <ol className="mt-3 list-decimal space-y-2 pl-5 text-[15.5px] leading-7">{children}</ol>,
  li: ({ children }) => <li className="pl-1">{children}</li>,
  strong: ({ children }) => <strong className="font-semibold">{children}</strong>,
  em: ({ children }) => <em className={`italic ${ui.muted}`}>{children}</em>,
  hr: () => <hr className={`my-8 ${ui.line}`} />,
};

export default function Rules() {
  const location = useLocation();
  useTitle("Community Rules");

  useEffect(() => {
    const id = decodeURIComponent(location.hash.replace("#", ""));
    if (!id) return undefined;
    let cancel = false;
    const scroll = () => {
      if (cancel) return;
      document.getElementById(id)?.scrollIntoView({ block: "start" });
    };
    const timers = [0, 60, 350].map((delay) => window.setTimeout(scroll, delay));
    document.fonts?.ready.then(scroll);
    return () => {
      cancel = true;
      timers.forEach((timer) => window.clearTimeout(timer));
    };
  }, [location.hash]);

  return (
    <div>
      <InnerHeader title="Community Rules" />
      <article className="px-4 py-5 pb-10">
        <ReactMarkdown components={components}>{rules}</ReactMarkdown>
      </article>
    </div>
  );
}
