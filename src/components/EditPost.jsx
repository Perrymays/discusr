import { useEffect, useRef, useState } from "react";
import { countChars, countWords, FREE_WORD_LIMIT, hasProfanity, maskProfanity } from "../moderation";
import { FREE_CHAR_LIMIT } from "../plans";
import { ui } from "../lib";
import { BusyLabel } from "./BusyLabel";
import { useApp } from "../state";
import { WordMeter } from "./WordMeter";

function useEditDraft(initial) {
  const [text, setText] = useState(initial);
  const [raw, setRaw] = useState(initial);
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
  return { text, raw, onText, flagged, words, chars };
}

export function EditPost({ post, onClose }) {
  const { editPost, pushToast, self } = useApp();
  const limit = self?.plan?.characters || FREE_CHAR_LIMIT;
  const draft = useEditDraft(post.text);
  const inputRef = useRef(null);
  const warnRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  onCloseRef.current = onClose;
  const submission = (draft.raw || draft.text).trim();
  const overWords = limit === FREE_CHAR_LIMIT && draft.words > FREE_WORD_LIMIT;
  const overChars = draft.chars > limit;
  const canSave = submission.length > 0 && !overWords && !overChars && submission !== post.text.trim() && !saving;

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const field = inputRef.current;
    field?.focus();
    const length = field?.value.length || 0;
    field?.setSelectionRange(length, length);
    const onKey = (event) => {
      if (event.key === "Escape") onCloseRef.current();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  useEffect(() => {
    if (draft.flagged) warnRef.current?.scrollIntoView({ block: "nearest" });
  }, [draft.flagged]);

  const save = async () => {
    if (!canSave || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    const result = await editPost(post.id, draft.raw || draft.text);
    if (result?.code === "strike" || result?.code === "threat") {
      savingRef.current = false;
      setSaving(false);
      const limit = result.limit || self?.strikeLimit || 3;
      pushToast(result.suspended
        ? `Strike ${result.strikes} of ${limit}. Your account is suspended pending investigation.`
        : result.code === "threat"
          ? "Threats of violence aren't allowed. This wasn't saved."
          : `Strike ${result.strikes} of ${limit}. This wasn't saved.`);
      return;
    }
    if (!result || result.error) {
      savingRef.current = false;
      setSaving(false);
      return;
    }
    pushToast("Post updated");
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[70] md:bg-black/50 md:p-6">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-post-title"
        className="flex h-full w-full flex-col bg-white dark:bg-black md:mx-auto md:mt-[8vh] md:h-auto md:max-h-[80vh] md:max-w-[600px] md:overflow-hidden md:rounded-2xl md:shadow-2xl"
      >
        <header className={`flex h-[53px] shrink-0 items-center justify-between border-b px-2 ${ui.line}`}>
          <button type="button" onClick={onClose} className={`rounded-full px-3 py-2 text-[15px] ${ui.hover}`}>Cancel</button>
          <h2 id="edit-post-title" className="text-[16px] font-bold">Edit post</h2>
          <button
            type="button"
            data-testid="edit-post-save"
            onClick={save}
            disabled={!canSave}
            aria-busy={saving}
            className={`rounded-full px-4 py-1.5 text-[15px] font-bold ${ui.accentBg} disabled:opacity-40`}
          >
            <BusyLabel busy={saving} idle="Save" pending="Saving…" />
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
          <label className="block">
            <span className="sr-only">Post text</span>
            <textarea
              ref={inputRef}
              data-testid="edit-post-input"
              value={draft.text}
              onChange={(event) => draft.onText(event.target.value)}
              rows={8}
              className="w-full resize-none bg-transparent text-[17px] leading-6 outline-none"
            />
          </label>
          {draft.flagged && (
            <div
              ref={warnRef}
              role="status"
              className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[14px] leading-5 text-amber-950 dark:border-amber-900/70 dark:bg-amber-950/40 dark:text-amber-100"
            >
              <p className="font-medium">Profanity isn't allowed on Discusr and earns a strike.</p>
              <p className="mt-0.5 text-[13px] opacity-80">Flagged by AI moderation. If you save this, it will not be published and the strike will be recorded.</p>
            </div>
          )}
          {overWords && (
            <p className="mb-3 text-[13px] text-[#e11d48]" role="status">
              Free posts stop at {FREE_WORD_LIMIT} words. This one is {draft.words - FREE_WORD_LIMIT} over.
            </p>
          )}
          {overChars && (
            <p className="mb-3 text-[13px] text-[#e11d48]" role="status">
              Posts stop at {limit.toLocaleString("en-US")} characters.
            </p>
          )}
          {(post.image || post.source) && (
            <p className={`text-[13px] leading-5 ${ui.muted}`}>The image and source quote stay as they are. Only the text changes.</p>
          )}
        </div>
        <div className={`flex shrink-0 items-center justify-end border-t px-4 py-2 ${ui.line}`}>
          <WordMeter words={draft.words} chars={draft.chars} limit={limit} />
        </div>
      </div>
    </div>
  );
}
