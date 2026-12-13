import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Share } from "lucide-react";
import { facebookShareUrl, postUrl, shareExcerpt, smsShareUrl, xShareUrl } from "../share";
import { cx, ui } from "../lib";

export function ShareMenu({ post, pushToast }) {
  const [open, setOpen] = useState(false);
  const [canNativeShare, setCanNativeShare] = useState(false);
  const buttonRef = useRef(null);
  const sheetRef = useRef(null);
  const [anchor, setAnchor] = useState(null);
  const url = postUrl(post);
  const excerpt = shareExcerpt(post.text);

  useEffect(() => {
    setCanNativeShare(typeof navigator !== "undefined" && typeof navigator.share === "function");
  }, [open]);

  useLayoutEffect(() => {
    if (!open) return undefined;
    const update = () => {
      const rect = buttonRef.current?.getBoundingClientRect();
      const wide = window.matchMedia("(min-width: 768px)").matches;
      if (!rect || !wide) {
        setAnchor(null);
        return;
      }
      setAnchor({
        top: rect.bottom + 6,
        left: Math.max(8, Math.min(rect.right - 240, window.innerWidth - 248)),
      });
    };
    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (event) => {
      const target = event.target;
      if (buttonRef.current?.contains(target) || sheetRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (event) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const close = () => setOpen(false);

  const copy = async (toast) => {
    try {
      await navigator.clipboard.writeText(url);
      pushToast(toast);
    } catch {
      pushToast("Couldn't copy the link");
    }
    close();
  };

  const nativeShare = async () => {
    try {
      await navigator.share({ title: "Discusr", text: excerpt, url });
      close();
    } catch (error) {
      if (error?.name === "AbortError") {
        close();
        return;
      }
      await copy("Link copied");
    }
  };

  const openWindow = (href) => {
    window.open(href, "_blank", "noopener,noreferrer");
    close();
  };

  const instagram = async () => {
    const phone = window.matchMedia("(max-width: 767px)").matches;
    if (phone && typeof navigator.share === "function") {
      try {
        await navigator.share({ title: "Discusr", text: excerpt, url });
        close();
        return;
      } catch (error) {
        if (error?.name === "AbortError") {
          close();
          return;
        }
      }
    }
    await copy("Link copied — paste it in Instagram");
  };

  const message = () => {
    window.location.href = smsShareUrl(excerpt, url);
    close();
  };

  return (
    <div className="relative shrink-0">
      <button
        ref={buttonRef}
        type="button"
        aria-label="Share"
        aria-haspopup="menu"
        aria-expanded={open}
        data-testid="post-share"
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          setOpen((value) => !value);
        }}
        className={`pointer-events-auto relative z-20 inline-flex shrink-0 items-center justify-center rounded-full px-0.5 py-1 text-[13px] ${ui.muted} hover:text-[#0f6e6b] dark:hover:text-[#8ee0d8]`}
      >
        <Share className="h-4 w-4" />
      </button>
      {open && createPortal(
        <div ref={sheetRef}>
          <button
            type="button"
            aria-label="Close share menu"
            className="fixed inset-0 z-[60] bg-black/40 md:bg-transparent"
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              close();
            }}
          />
          <div
            role="menu"
            aria-label="Share"
            data-testid="share-menu"
            className={cx(
              "fixed z-[70] shadow-2xl",
              ui.line,
              "bg-white dark:bg-black",
              anchor
                ? "w-60 rounded-xl border py-1"
                : "inset-x-0 bottom-0 rounded-t-2xl border-t px-2 py-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]",
            )}
            style={anchor ? { top: anchor.top, left: anchor.left } : undefined}
          >
            <p className={`px-4 pb-1 pt-2 text-[13px] font-bold md:hidden ${ui.muted}`}>Share</p>
            {canNativeShare && (
              <ShareItem testId="share-native" onClick={nativeShare}>Share via…</ShareItem>
            )}
            <ShareItem testId="share-facebook" onClick={() => openWindow(facebookShareUrl(url))}>Facebook</ShareItem>
            <ShareItem testId="share-x" onClick={() => openWindow(xShareUrl(excerpt, url))}>X</ShareItem>
            <ShareItem testId="share-instagram" onClick={instagram}>Instagram</ShareItem>
            <ShareItem testId="share-message" onClick={message}>Message</ShareItem>
            <ShareItem testId="share-copy" onClick={() => copy("Link copied")}>Copy link</ShareItem>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}

function ShareItem({ children, onClick, testId }) {
  return (
    <button
      type="button"
      role="menuitem"
      data-testid={testId}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onClick();
      }}
      className={`block w-full px-4 py-3 text-left text-[15px] font-semibold hover:bg-[#f7f9f9] dark:hover:bg-white/[0.06] md:py-2.5`}
    >
      {children}
    </button>
  );
}
