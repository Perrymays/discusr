import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ImagePlus, Quote, X } from "lucide-react";
import { countChars, countWords, FREE_WORD_LIMIT, hasProfanity, maskProfanity, visibleText } from "../moderation";
import { FREE_CHAR_LIMIT } from "../plans";
import { cx, ui, userById } from "../lib";
import { useApp } from "../state";
import { Avatar } from "./Avatar";
import { BusyLabel } from "./BusyLabel";
import { WordMeter } from "./WordMeter";

const PHONE_COMPOSER = "(max-width: 767px)";

// The on-screen keyboard shrinks the visual viewport without shrinking 100dvh.
// Track that visible height so the sheet, and the counter at its bottom, stay above the keys.
function usePhoneComposerFrame(active) {
  const [frame, setFrame] = useState(null);

  useEffect(() => {
    if (!active) return undefined;
    const media = window.matchMedia(PHONE_COMPOSER);
    const viewport = window.visualViewport;
    const html = document.documentElement;
    const body = document.body;
    const previous = {
      htmlOverflow: html.style.overflow,
      bodyPosition: body.style.position,
      bodyWidth: body.style.width,
      bodyTop: body.style.top,
      bodyLeft: body.style.left,
      bodyRight: body.style.right,
    };

    const restoreLock = () => {
      html.style.overflow = previous.htmlOverflow;
      body.style.position = previous.bodyPosition;
      body.style.width = previous.bodyWidth;
      body.style.top = previous.bodyTop;
      body.style.left = previous.bodyLeft;
      body.style.right = previous.bodyRight;
    };

    const update = () => {
      if (!media.matches) {
        restoreLock();
        setFrame(null);
        return;
      }
      html.style.overflow = "hidden";
      body.style.position = "fixed";
      body.style.width = "100%";
      body.style.top = "0";
      body.style.left = "0";
      body.style.right = "0";
      if (window.scrollY !== 0) window.scrollTo(0, 0);
      const height = Math.round(viewport?.height || window.innerHeight);
      const top = Math.round(viewport?.offsetTop || 0);
      const keyboard = Math.max(0, Math.round(window.innerHeight - height - top));
      setFrame((current) => {
        if (current && current.top === top && current.height === height && current.keyboard === keyboard) return current;
        return { top, height, keyboard };
      });
    };

    update();
    media.addEventListener("change", update);
    viewport?.addEventListener("resize", update);
    viewport?.addEventListener("scroll", update);
    window.addEventListener("resize", update);
    return () => {
      media.removeEventListener("change", update);
      viewport?.removeEventListener("resize", update);
      viewport?.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      restoreLock();
    };
  }, [active]);

  return frame;
}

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

export function Composer({ replyToId = null, variant = "page" }) {
  const navigate = useNavigate();
  const { self, posts, users, addPost, pushToast } = useApp();
  const limit = self?.plan?.characters || FREE_CHAR_LIMIT;
  const draft = useDraft(limit);
  const inputRef = useRef(null);
  const fileRef = useRef(null);
  const warnRef = useRef(null);
  const [image, setImage] = useState(null);
  const postingRef = useRef(false);
  const [posting, setPosting] = useState(false);
  const [quoting, setQuoting] = useState(false);
  const [quoteSource, setQuoteSource] = useState("");
  const [quoteEdition, setQuoteEdition] = useState("");
  const [quoteText, setQuoteText] = useState("");

  const parent = replyToId ? posts.find((post) => post.id === replyToId) : null;
  const parentAuthor = parent ? userById(users, parent.authorId) : null;
  const quoteWords = countWords(quoteText);
  const quoteIncomplete = quoteText.trim().length > 0 && quoteSource.trim().length === 0;
  const canPost = draft.canPost && !quoteIncomplete;

  const composerOpen = variant === "page" && Boolean(self) && self.permissions?.canPost !== false;
  const phoneFrame = usePhoneComposerFrame(composerOpen);

  useEffect(() => {
    if (variant === "page" && self?.permissions?.canPost !== false) inputRef.current?.focus({ preventScroll: true });
  }, [variant, self]);

  useEffect(() => {
    if (draft.flagged) warnRef.current?.scrollIntoView({ block: "nearest" });
  }, [draft.flagged]);

  if (!self) {
    return (
      <section className="px-6 py-16 text-center">
        <p className="text-[18px] font-bold">Log in to join the discussion</p>
        <p className={`mt-2 text-[15px] leading-6 ${ui.muted}`}>Posts, replies, and messages stay on your account.</p>
        <Link to="/login" className={`mt-4 inline-block rounded-full px-4 py-2 text-[15px] font-bold ${ui.accentBg}`}>Log in</Link>
      </section>
    );
  }

  if (self.permissions && !self.permissions.canPost) {
    return (
      <section className="px-6 py-12">
        <p className="text-[18px] font-bold">You can't post right now</p>
        <p className={`mt-2 text-[15px] leading-6 ${ui.muted}`}>
          {self.status === "suspended"
            ? "This account is suspended pending investigation."
            : "This account can't publish at the moment."}
        </p>
        <Link to="/appeals" className={`mt-4 inline-block text-[15px] font-semibold ${ui.accent}`}>Appeal a decision</Link>
      </section>
    );
  }

  const onFile = (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      pushToast("Use a PNG, JPEG, or WebP image");
      return;
    }
    if (file.size > 5_000_000) {
      pushToast("Images here are limited to 5 MB");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setImage(String(reader.result || ""));
    reader.readAsDataURL(file);
  };

  const close = () => {
    if (window.history.length > 1) navigate(-1);
    else navigate("/");
  };

  const submit = async () => {
    if (!canPost || postingRef.current) return;
    postingRef.current = true;
    setPosting(true);
    try {
    const source = quoteText.trim()
      ? { text: quoteText.trim(), citation: [quoteSource.trim(), quoteEdition.trim()].filter(Boolean).join(" · ") }
      : null;
    const result = await addPost({ text: draft.raw || draft.text, replyToId: parent?.id || null, source, image });
    if (result?.code === "strike" || result?.code === "threat") {
      const limit = result.limit || self.strikeLimit || 3;
      pushToast(result.suspended
        ? `Strike ${result.strikes} of ${limit}. Your account is suspended pending investigation.`
        : result.code === "threat"
          ? "Threats of violence aren't allowed. This wasn't posted."
          : `Strike ${result.strikes} of ${limit}. This wasn't posted.`);
      draft.reset();
      setImage(null);
      return;
    }
    if (!result || result.error) return;
    draft.reset();
    setImage(null);
    setQuoting(false);
    setQuoteSource("");
    setQuoteEdition("");
    setQuoteText("");
    pushToast(parent ? "Reply posted" : "Posted");
    if (variant === "page") navigate(parent ? `/post/${result.post.rootId}` : "/");
    } finally {
      postingRef.current = false;
      setPosting(false);
    }
  };

  const sheetStyle = phoneFrame
    ? { top: `${phoneFrame.top}px`, height: `${phoneFrame.height}px` }
    : undefined;

  return (
    <section
      data-testid={variant === "page" ? "composer-sheet" : undefined}
      style={sheetStyle}
      className={cx(
        variant === "page" && "md:flex md:min-h-0 md:flex-col",
        variant === "page" && "max-md:fixed max-md:inset-x-0 max-md:top-0 max-md:z-30 max-md:flex max-md:h-[100dvh] max-md:flex-col max-md:overflow-hidden max-md:bg-white dark:max-md:bg-black",
      )}
    >
      {variant === "page" && (
        <header className={`sticky top-0 z-20 flex h-[53px] shrink-0 items-center justify-between border-b px-2 backdrop-blur-md ${ui.line} bg-white/90 dark:bg-black/85`}>
          <button type="button" onClick={close} className={`rounded-full px-3 py-2 text-[15px] ${ui.hover}`}>Cancel</button>
          <button
            type="button"
            data-testid="post-submit"
            disabled={!canPost || posting}
            aria-busy={posting}
            onClick={submit}
            className={`rounded-full px-4 py-1.5 text-[15px] font-bold ${ui.accentBg} disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-[#0f6e6b]`}
          >
            <BusyLabel busy={posting} idle={parent ? "Reply" : "Post"} pending={parent ? "Replying…" : "Posting…"} />
          </button>
        </header>
      )}

      <div className={cx(
        "px-4",
        variant === "inline" ? "py-3" : "pt-3",
        variant === "page" && "max-md:flex max-md:min-h-0 max-md:flex-1 max-md:flex-col max-md:overflow-y-auto max-md:pb-1",
      )}>
        {parentAuthor && (
          <p className={`mb-3 text-[14px] ${ui.muted}`}>
            Replying to <Link to={`/profile/${parentAuthor.handle}`} className={`font-medium hover:underline ${ui.accent}`}>@{parentAuthor.handle}</Link>
          </p>
        )}
        {parent && variant === "page" && (
          <p className={`mb-4 line-clamp-3 border-l-2 pl-3 text-[14px] leading-5 ${ui.line} ${ui.muted}`}>{parent.text}</p>
        )}
        <div className={cx("flex gap-3", variant === "page" && "max-md:min-h-32 max-md:flex-1")}>
          <Avatar user={self} size={40} className={variant === "page" ? "max-md:self-start" : undefined} />
          <label className={cx("min-w-0 flex-1", variant === "page" && "max-md:grid max-md:h-full max-md:min-h-0 max-md:grid-rows-[minmax(0,1fr)]")}>
            <span className="sr-only">{parent ? "Your reply" : "Your post"}</span>
            <textarea
              ref={inputRef}
              data-testid="composer-input"
              value={draft.text}
              onChange={(event) => draft.onText(event.target.value)}
              placeholder={parent ? "Post your reply" : "What do you want to argue carefully?"}
              rows={variant === "page" ? 6 : 3}
              className={cx(
                "w-full resize-none bg-transparent text-[17px] leading-6 outline-none placeholder:text-[#536471]",
                variant === "page" && "max-md:h-full max-md:min-h-0 max-md:overflow-y-auto",
              )}
            />
          </label>
        </div>

        {draft.flagged && (
          <div
            ref={warnRef}
            data-testid="profanity-warning"
            role="status"
            aria-live="polite"
            className="mb-3 mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[14px] leading-5 text-amber-950 dark:border-amber-900/70 dark:bg-amber-950/40 dark:text-amber-100"
          >
            <p className="font-medium">Profanity isn't allowed on Discusr and earns a strike.</p>
            <p className="mt-0.5 text-[13px] opacity-80">Flagged by AI moderation. Disguised spellings count. Beliefs are not moderated. If you post this, it will not be published and the strike will be recorded.</p>
          </div>
        )}

        {draft.over && (
          <p className="mb-3 mt-3 text-[13px] text-[#e11d48]" role="status">
            {draft.chars > limit
              ? `Posts stop at ${limit.toLocaleString("en-US")} characters.`
              : `Free posts stop at ${FREE_WORD_LIMIT} words. This one is ${draft.words - FREE_WORD_LIMIT} over.`}
          </p>
        )}

        {image && (
          <div className="relative mb-3 mt-3">
            <img src={image} alt="Attached to this post" className={`max-h-72 w-full rounded-2xl border object-cover ${ui.line}`} />
            <button type="button" aria-label="Remove image" onClick={() => setImage(null)} className="absolute right-2 top-2 grid h-8 w-8 place-items-center rounded-full bg-black/70 text-white">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {quoting && (
          <div className={`mb-3 mt-3 rounded-2xl border p-3 ${ui.line}`}>
            <div className="mb-2 flex items-center justify-between">
              <p className="text-[14px] font-bold">Quote a source</p>
              <button type="button" aria-label="Close source quote" onClick={() => setQuoting(false)} className={`grid h-8 w-8 place-items-center rounded-full ${ui.hover}`}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid gap-2">
              <input value={quoteSource} onChange={(event) => setQuoteSource(event.target.value)} placeholder="Who said it, or the passage" aria-label="Quote source" className={`rounded-xl border bg-transparent px-3 py-2 text-[14px] outline-none focus:border-[#0f6e6b] ${ui.line}`} />
              <input value={quoteEdition} onChange={(event) => setQuoteEdition(event.target.value)} placeholder="Translation or edition, if it has one" aria-label="Quote edition" className={`rounded-xl border bg-transparent px-3 py-2 text-[14px] outline-none focus:border-[#0f6e6b] ${ui.line}`} />
              <textarea value={quoteText} onChange={(event) => setQuoteText(event.target.value)} placeholder="The words you are quoting" aria-label="Quoted words" rows={3} className={`resize-none rounded-xl border bg-transparent px-3 py-2 text-[14px] outline-none focus:border-[#0f6e6b] ${ui.line}`} />
            </div>
            <p className={`mt-2 text-[12px] leading-5 ${ui.muted}`}>
              {quoteWords > 0 ? `${quoteWords} quoted ${quoteWords === 1 ? "word" : "words"} won't count toward your character limit. ` : ""}
              The quote has to be genuine and attributed. A made-up quote counts as a workaround.
            </p>
            {quoteIncomplete && <p className="mt-1 text-[12px] text-[#b45309]">Add who said it, or where it is from.</p>}
          </div>
        )}
      </div>

      <div
        className={cx(
          "mt-auto flex shrink-0 items-center justify-between gap-3 border-t px-2 py-2",
          ui.line,
          variant === "page" && "sticky bottom-0 bg-white/95 dark:bg-black/95 max-md:pb-[max(0.5rem,env(safe-area-inset-bottom))]",
        )}
        style={phoneFrame && phoneFrame.keyboard > 80 ? { paddingBottom: "0.5rem" } : undefined}
      >
        <div className="flex items-center">
          <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={onFile} />
          <button type="button" aria-label="Add an image" onClick={() => fileRef.current?.click()} className={`grid h-10 w-10 place-items-center rounded-full text-[#0f6e6b] hover:bg-[#e7f4f3] dark:text-[#8ee0d8] dark:hover:bg-white/5 ${image ? "bg-[#e7f4f3] dark:bg-white/10" : ""}`}>
            <ImagePlus className="h-5 w-5" />
          </button>
          <button type="button" aria-label="Quote a source" aria-pressed={quoting} onClick={() => setQuoting((open) => !open)} className={`grid h-10 w-10 place-items-center rounded-full text-[#0f6e6b] hover:bg-[#e7f4f3] dark:text-[#8ee0d8] dark:hover:bg-white/5 ${quoting ? "bg-[#e7f4f3] dark:bg-white/10" : ""}`}>
            <Quote className="h-5 w-5" />
          </button>
        </div>
        <div className="flex items-center gap-3">
          <WordMeter words={draft.words} chars={draft.chars} limit={limit} />
          {variant === "inline" && (
            <button type="button" disabled={!canPost || posting} aria-busy={posting} onClick={submit} className={`rounded-full px-4 py-1.5 text-[14px] font-bold ${ui.accentBg} disabled:cursor-not-allowed disabled:opacity-40`}>
              <BusyLabel busy={posting} idle="Reply" pending="Replying…" />
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
