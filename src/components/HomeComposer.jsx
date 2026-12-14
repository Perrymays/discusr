import { useRef, useState } from "react";
import { countChars, countWords, FREE_WORD_LIMIT, hasProfanity, maskProfanity, visibleText } from "../moderation";
import { FREE_CHAR_LIMIT } from "../plans";
import { ui } from "../lib";
import { useApp } from "../state";
import { Avatar } from "./Avatar";
import { BusyLabel } from "./BusyLabel";

function useDraft(limit) {
  const [text, setText] = useState("");
  const [raw, setRaw] = useState("");
  const [flagged, setFlagged] = useState(false);
  const onText = (value) => {
    const incoming = value.replace(/\u200b/g, "");
    if (hasProfanity(incoming)) {
      const result = maskProfanity(incoming);
      setRaw(incoming);
      setText(result.text);
      setFlagged(true);
      return;
    }
    if (value.includes("\u200b")) {
      setFlagged(true);
      setText(value);
      setRaw((prev) => {
        const masked = maskProfanity(prev).text;
        if (value.startsWith(masked)) return prev + value.slice(masked.length);
        if (masked.startsWith(value)) return prev.slice(0, Math.max(0, prev.length - (masked.length - value.length)));
        return prev || incoming;
      });
      return;
    }
    setRaw(incoming);
    setText(incoming);
    setFlagged(false);
  };
  const words = countWords(raw || text);
  const chars = countChars(raw || text);
  return {
    text,
    raw,
    onText,
    flagged,
    words,
    chars,
    over: chars > limit || (limit === FREE_CHAR_LIMIT && words > FREE_WORD_LIMIT),
    canPost: visibleText(raw || text).trim().length > 0 && chars <= limit && (limit !== FREE_CHAR_LIMIT || words <= FREE_WORD_LIMIT),
    reset() {
      setText("");
      setRaw("");
      setFlagged(false);
    },
  };
}

export function HomeComposer() {
  const { self, addPost, pushToast } = useApp();
  const limit = self?.plan?.characters || FREE_CHAR_LIMIT;
  const draft = useDraft(limit);
  const fieldRef = useRef(null);
  const postingRef = useRef(false);
  const [posting, setPosting] = useState(false);
  if (!self || (self.permissions && !self.permissions.canPost)) return null;

  const grow = (node) => {
    if (!node) return;
    node.style.height = "auto";
    node.style.height = `${Math.min(node.scrollHeight, 160)}px`;
  };

  const submit = async () => {
    if (!draft.canPost || postingRef.current) return;
    postingRef.current = true;
    setPosting(true);
    try {
    const result = await addPost({ text: draft.raw || draft.text, replyToId: null, source: null, image: null });
    if (result?.code === "strike" || result?.code === "threat") {
      const limit = result.limit || self.strikeLimit || 3;
      pushToast(result.suspended
        ? `Strike ${result.strikes} of ${limit}. Your account is suspended pending investigation.`
        : result.code === "threat"
          ? "Threats of violence aren't allowed. This wasn't posted."
          : `Strike ${result.strikes} of ${limit}. This wasn't posted.`);
      draft.reset();
      if (fieldRef.current) fieldRef.current.style.height = "auto";
      return;
    }
    if (!result || result.error) return;
    draft.reset();
    if (fieldRef.current) fieldRef.current.style.height = "auto";
    pushToast("Posted");
    } finally {
      postingRef.current = false;
      setPosting(false);
    }
  };

  return (
    <section className={`border-b px-4 py-3 ${ui.line}`}>
      <div className="flex items-start gap-3">
        <Avatar user={self} size={40} />
        <label className="min-w-0 flex-1 pt-1.5">
          <span className="sr-only">Your post</span>
          <textarea
            ref={fieldRef}
            data-testid="home-composer-input"
            value={draft.text}
            rows={1}
            onChange={(event) => {
              draft.onText(event.target.value);
              grow(event.target);
            }}
            placeholder="What's on your mind?"
            className="w-full resize-none bg-transparent text-[17px] leading-6 outline-none placeholder:text-[#536471]"
          />
        </label>
        <button
          type="button"
          data-testid="home-post"
          disabled={!draft.canPost || posting}
          aria-busy={posting}
          onClick={submit}
          className={`mt-1 shrink-0 rounded-full px-4 py-1.5 text-[15px] font-bold ${ui.accentBg} disabled:cursor-not-allowed disabled:opacity-40`}
        >
          <BusyLabel busy={posting} idle="Post" pending="Posting…" />
        </button>
      </div>
      {draft.flagged && (
        <p className="mt-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[13px] leading-5 text-amber-950 dark:border-amber-900/70 dark:bg-amber-950/40 dark:text-amber-100" role="status">
          Profanity isn't allowed and earns a strike. If you post this, it will not be published.
        </p>
      )}
      <p className={`mt-1 pl-[52px] text-right text-[12px] tabular-nums ${draft.over ? "text-[#e11d48]" : ui.muted}`}>
        {draft.chars.toLocaleString("en-US")}/{limit.toLocaleString("en-US")}
      </p>
      {draft.over && (
        <p className="mt-1 pl-[52px] text-[13px] text-[#e11d48]" role="status">
          {draft.chars > limit
            ? `Posts stop at ${limit.toLocaleString("en-US")} characters.`
            : `Free posts stop at ${FREE_WORD_LIMIT} words.`}
        </p>
      )}
    </section>
  );
}
