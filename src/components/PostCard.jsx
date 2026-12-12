import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { Bookmark, Heart, MessageCircle, MoreHorizontal, Pin, Repeat2, Rocket, Share } from "lucide-react";
import { topics } from "../data";
import { cx, descendantCount, formatCount, ui, userById } from "../lib";
import { useApp } from "../state";
import { Avatar } from "./Avatar";
import { EditPost } from "./EditPost";
import { RichText } from "./RichText";
import { UserSeal, WellArguedIcon } from "./Seal";
import { SourceQuote } from "./SourceQuote";

export function PostCard({ post, boostBy = null }) {
  const {
    users, posts, self, toggleLike, toggleRepost, toggleBookmark, toggleWellArgued, toggleBoost, togglePin, deletePost, pushToast,
  } = useApp();
  const [shareOpen, setShareOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const menuRef = useRef(null);
  if (!post) return null;
  const author = userById(users, post.authorId);
  const parent = post.replyToId ? posts.find((item) => item.id === post.replyToId) : null;
  const parentAuthor = parent ? userById(users, parent.authorId) : null;
  const topic = topics.find((item) => item.slug === post.topicSlug);
  const replies = descendantCount(posts, post.id);
  if (!author) return null;

  const mine = Boolean(self && post.authorId === self.id);
  const canEdit = mine && self.permissions?.canPost !== false;
  const canPin = mine && self.status !== "deactivated";
  const canDelete = Boolean(self) && self.status !== "deactivated" && (mine || (self.isAdmin && self.sealGold));
  const showMenu = canEdit || canPin || canDelete;
  const showPinned = Boolean(post.pinned) && (!boostBy || boostBy.id === post.authorId);

  const copyLink = async (event) => {
    event.preventDefault();
    event.stopPropagation();
    const url = `${window.location.origin}/post/${post.rootId === post.id ? post.id : post.rootId}`;
    try {
      await navigator.clipboard.writeText(url);
      pushToast("Link copied");
    } catch {
      pushToast("Couldn't copy the link");
    }
    setShareOpen(false);
  };

  const remove = async () => {
    setDeleting(true);
    const result = await deletePost(post.id);
    setDeleting(false);
    if (result?.ok) setConfirmDelete(false);
  };

  return (
    <div id={`post-${post.id}`}>
      {post.reposted && !boostBy && (
        <p className={`flex items-center gap-3 px-4 pt-3 text-[13px] font-medium ${ui.muted}`}>
          <Repeat2 className="ml-2 h-4 w-4" />
          You reposted
        </p>
      )}
      <article className={`relative border-b px-4 py-3 ${ui.line} ${ui.hover}`}>
        <Link to={`/post/${post.rootId}`} className="absolute inset-0 z-0" aria-label={`Open post by ${author.name}`} />
        <div className="pointer-events-none relative z-10">
          {(showPinned || boostBy) && (
            <div className="mb-1 space-y-1">
              {showPinned && (
                <p data-testid="pinned-label" className={`flex items-center gap-3 text-[13px] font-medium ${ui.muted}`}>
                  <Pin className="ml-2 h-4 w-4" />
                  Pinned
                </p>
              )}
              {boostBy && (
                <p data-testid="boost-label" className={`flex items-center gap-1.5 text-[13px] font-medium ${ui.muted}`}>
                  <Rocket className="ml-2 h-4 w-4 shrink-0" />
                  <span>Boosted by</span>
                  <Link to={`/profile/${boostBy.handle}`} className="pointer-events-auto relative z-20 truncate font-semibold hover:underline">
                    {boostBy.name}
                  </Link>
                </p>
              )}
            </div>
          )}
          <div className="flex gap-3">
            <Link to={`/profile/${author.handle}`} className="pointer-events-auto relative z-20 h-10 shrink-0" aria-label={author.name}>
              <Avatar user={author} size={40} />
            </Link>
            <div className="min-w-0 flex-1">
              <div className="pointer-events-auto relative z-30 flex min-w-0 items-start gap-1 text-[15px]">
                <div className="flex min-w-0 flex-1 items-center gap-x-1">
                  <Link to={`/profile/${author.handle}`} className="max-w-[8.5rem] shrink-0 truncate font-bold hover:underline">{author.name}</Link>
                  <UserSeal user={author} />
                  <span className={`min-w-0 flex-1 truncate ${ui.muted}`}>@{author.handle}</span>
                  <span className={`shrink-0 ${ui.muted}`}>·</span>
                  <span className={`shrink-0 ${ui.muted}`}>{post.time}</span>
                  {post.edited && (
                    <>
                      <span className={`shrink-0 ${ui.muted}`}>·</span>
                      <span data-testid="edited-label" className={`shrink-0 ${ui.muted}`}>edited</span>
                    </>
                  )}
                </div>
                {showMenu && (
                  <PostMenu
                    menuRef={menuRef}
                    open={menuOpen}
                    setOpen={setMenuOpen}
                    canEdit={canEdit}
                    canPin={canPin}
                    canDelete={canDelete}
                    pinned={post.pinned}
                    authorName={author.name}
                    onEdit={() => {
                      setMenuOpen(false);
                      setEditing(true);
                    }}
                    onPin={() => {
                      setMenuOpen(false);
                      togglePin(post.id);
                    }}
                    onDelete={() => {
                      setMenuOpen(false);
                      setConfirmDelete(true);
                    }}
                  />
                )}
              </div>
              {parentAuthor && (
                <p className={`mt-0.5 text-[13px] ${ui.muted}`}>
                  Replying to{" "}
                  <Link to={`/profile/${parentAuthor.handle}`} className={`pointer-events-auto relative z-20 hover:underline ${ui.accent}`}>
                    @{parentAuthor.handle}
                  </Link>
                </p>
              )}
              <div className="mt-1">
                <RichText text={post.text} />
              </div>
              <SourceQuote source={post.source} />
              {post.image && (
                <img src={post.image} alt="" className={`mt-3 max-h-80 w-full rounded-2xl border object-cover ${ui.line}`} />
              )}
              {topic && !post.replyToId && (
                <Link to={`/topic/${topic.slug}`} className={`pointer-events-auto relative z-20 mt-2 inline-block text-[13px] font-medium hover:underline ${ui.accent}`}>
                  {topic.title}
                </Link>
              )}
              <div className="pointer-events-auto relative z-20 -mx-0.5 mt-1 flex flex-wrap items-center justify-between">
                <Action label="Reply" count={replies} hover="group-hover:text-[#0f6e6b] dark:group-hover:text-[#8ee0d8]" to={`/compose?replyTo=${post.id}`}>
                  <MessageCircle className="h-4 w-4" />
                </Action>
                <Action label="Repost" count={post.reposts} pressed={post.reposted} onClick={() => toggleRepost(post.id)} hover="hover:text-[#059669]" active={post.reposted ? "text-[#059669]" : ""}>
                  <Repeat2 className="h-4 w-4" />
                </Action>
                <Action label="Boost" testId="post-boost" count={post.boosts} pressed={post.boosted} onClick={() => toggleBoost(post.id)} hover="hover:text-[#0f6e6b] dark:hover:text-[#8ee0d8]" active={post.boosted ? ui.accent : ""}>
                  <Rocket className="h-4 w-4" />
                </Action>
                <Action label="Like" count={post.likes} pressed={post.liked} onClick={() => toggleLike(post.id)} hover="hover:text-[#e11d48]" active={post.liked ? "text-[#e11d48]" : ""}>
                  <Heart className={cx("h-4 w-4", post.liked && "fill-current")} />
                </Action>
                <Action label="Well argued" count={post.wellArgued} pressed={post.wellArguedByMe} onClick={() => toggleWellArgued(post.id)} hover="hover:text-[#0f6e6b] dark:hover:text-[#8ee0d8]" active={post.wellArguedByMe ? ui.accent : ""}>
                  <WellArguedIcon active={post.wellArguedByMe} className="h-4 w-[18px]" />
                </Action>
                <Action label="Bookmark" count={post.bookmarks} pressed={post.bookmarked} onClick={() => toggleBookmark(post.id)} hover="hover:text-[#0f6e6b] dark:hover:text-[#8ee0d8]" active={post.bookmarked ? ui.accent : ""}>
                  <Bookmark className={cx("h-4 w-4", post.bookmarked && "fill-current")} />
                </Action>
                <div className="relative">
                  <Action label="Share" onClick={() => setShareOpen((open) => !open)} hover="hover:text-[#0f6e6b] dark:hover:text-[#8ee0d8]">
                    <Share className="h-4 w-4" />
                  </Action>
                  {shareOpen && (
                    <button
                      type="button"
                      onClick={copyLink}
                      className={`absolute bottom-10 right-0 z-30 whitespace-nowrap rounded-xl border px-3 py-2 text-[14px] font-semibold shadow-lg ${ui.line} bg-white dark:bg-[#16181c]`}
                    >
                      Copy link
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </article>
      {editing && <EditPost post={post} onClose={() => setEditing(false)} />}
      {confirmDelete && (
        <ConfirmDelete authorName={author.name} busy={deleting} onCancel={() => setConfirmDelete(false)} onConfirm={remove} />
      )}
    </div>
  );
}

function PostMenu({
  menuRef, open, setOpen, canEdit, canPin, canDelete, pinned, authorName, onEdit, onPin, onDelete,
}) {
  const sheetRef = useRef(null);
  const buttonRef = useRef(null);
  const [anchor, setAnchor] = useState(null);
  useLayoutEffect(() => {
    if (!open) return undefined;
    const update = () => {
      const rect = buttonRef.current?.getBoundingClientRect();
      const wide = window.matchMedia("(min-width: 768px)").matches;
      if (!rect || !wide) {
        setAnchor(null);
        return;
      }
      setAnchor({ top: rect.bottom + 6, left: Math.max(8, rect.right - 224) });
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
      if (menuRef.current?.contains(event.target)) return;
      if (sheetRef.current?.contains(event.target)) return;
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
  }, [open, menuRef, setOpen]);

  return (
    <div ref={menuRef} className="relative shrink-0">
      <button
        type="button"
        aria-label={`More actions for ${authorName}'s post`}
        aria-haspopup="menu"
        aria-expanded={open}
        data-testid="post-menu"
        ref={buttonRef}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          setOpen((value) => !value);
        }}
        className={`grid h-8 w-8 place-items-center rounded-full ${ui.hover} ${ui.muted}`}
      >
        <MoreHorizontal className="h-4 w-4" />
      </button>
      {open && createPortal(
        <div ref={sheetRef}>
          <button
            type="button"
            aria-label="Close post actions"
            className="fixed inset-0 z-[60] bg-black/40 md:bg-transparent"
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              setOpen(false);
            }}
          />
          <div
            role="menu"
            className={cx(
              "fixed z-[70] shadow-2xl",
              ui.line,
              "bg-white dark:bg-black",
              anchor
                ? "w-56 rounded-xl border py-1"
                : "inset-x-0 bottom-0 rounded-t-2xl border-t px-2 py-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]",
            )}
            style={anchor ? { top: anchor.top, left: anchor.left } : undefined}
          >
            {canEdit && (
              <MenuItem testId="post-edit" onClick={onEdit}>Edit</MenuItem>
            )}
            {canPin && (
              <MenuItem testId="post-pin" onClick={onPin}>{pinned ? "Unpin from profile" : "Pin to your profile"}</MenuItem>
            )}
            {canDelete && (
              <MenuItem testId="post-delete" onClick={onDelete} danger>Delete</MenuItem>
            )}
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}

function MenuItem({ children, onClick, danger = false, testId }) {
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
      className={cx(
        "block w-full px-4 py-3 text-left text-[15px] font-semibold hover:bg-[#f7f9f9] dark:hover:bg-white/[0.06]",
        danger ? "text-[#e11d48]" : "",
      )}
    >
      {children}
    </button>
  );
}

function ConfirmDelete({ authorName, busy, onCancel, onConfirm }) {
  const onCancelRef = useRef(onCancel);
  const busyRef = useRef(busy);
  onCancelRef.current = onCancel;
  busyRef.current = busy;
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event) => {
      if (event.key === "Escape" && !busyRef.current) onCancelRef.current();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  return (
    <div className="fixed inset-0 z-[80] grid place-items-end bg-black/50 p-4 sm:place-items-center">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-post-title"
        data-testid="confirm-delete"
        className={`w-full max-w-[360px] rounded-2xl border p-5 shadow-2xl ${ui.line} bg-white dark:bg-black`}
      >
        <h2 id="delete-post-title" className="text-[18px] font-extrabold">Delete this post?</h2>
        <p className={`mt-2 text-[15px] leading-6 ${ui.muted}`}>
          This removes {authorName}'s post from Discusr. This can't be undone.
        </p>
        <div className="mt-5 flex flex-col gap-2">
          <button
            type="button"
            data-testid="confirm-delete-submit"
            disabled={busy}
            onClick={onConfirm}
            className="rounded-full bg-[#e11d48] py-2.5 text-[15px] font-bold text-white disabled:opacity-60"
          >
            Delete
          </button>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className={`rounded-full border py-2.5 text-[15px] font-bold ${ui.line}`}
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

function Action({ label, count = 0, onClick, to, hover, active = "", pressed, testId, children }) {
  const className = cx(
    "group inline-flex shrink-0 items-center justify-center gap-0.5 rounded-full px-0.5 py-1.5 text-[12px] tabular-nums",
    ui.muted,
    hover,
    active,
  );
  const content = (
    <>
      {children}
      {count > 0 && <span>{formatCount(count)}</span>}
    </>
  );
  if (to) {
    return (
      <Link to={to} aria-label={label} onClick={(event) => event.stopPropagation()} className={`pointer-events-auto relative z-20 ${className}`}>
        {content}
      </Link>
    );
  }
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed || undefined}
      data-testid={testId}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onClick?.();
      }}
      className={`pointer-events-auto relative z-20 ${className}`}
    >
      {content}
    </button>
  );
}
