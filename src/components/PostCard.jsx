import { useState } from "react";
import { Link } from "react-router-dom";
import { Bookmark, Heart, MessageCircle, Repeat2, Share } from "lucide-react";
import { topics } from "../data";
import { cx, descendantCount, formatCount, ui, userById } from "../lib";
import { useApp } from "../state";
import { Avatar } from "./Avatar";
import { RichText } from "./RichText";
import { SealBadge, WellArguedIcon } from "./Seal";
import { SourceQuote } from "./SourceQuote";

export function PostCard({ post }) {
  const { users, posts, toggleLike, toggleRepost, toggleBookmark, toggleWellArgued, pushToast } = useApp();
  const [shareOpen, setShareOpen] = useState(false);
  if (!post) return null;
  const author = userById(users, post.authorId);
  const parent = post.replyToId ? posts.find((item) => item.id === post.replyToId) : null;
  const parentAuthor = parent ? userById(users, parent.authorId) : null;
  const topic = topics.find((item) => item.slug === post.topicSlug);
  const replies = descendantCount(posts, post.id);
  if (!author) return null;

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

  return (
    <div id={`post-${post.id}`}>
      {post.reposted && (
        <p className={`flex items-center gap-3 px-4 pt-3 text-[13px] font-medium ${ui.muted}`}>
          <Repeat2 className="ml-2 h-4 w-4" />
          You reposted
        </p>
      )}
      <article className={`relative border-b px-4 py-3 ${ui.line} ${ui.hover}`}>
        <Link to={`/post/${post.rootId}`} className="absolute inset-0 z-0" aria-label={`Open post by ${author.name}`} />
        <div className="pointer-events-none relative z-10 flex gap-3">
          <Link to={`/profile/${author.handle}`} className="pointer-events-auto relative z-20 h-10 shrink-0" aria-label={author.name}>
            <Avatar user={author} size={40} />
          </Link>
          <div className="min-w-0 flex-1">
            <div className="pointer-events-auto relative z-20 flex min-w-0 items-center gap-1 text-[15px]">
              <Link to={`/profile/${author.handle}`} className="truncate font-bold hover:underline">{author.name}</Link>
              {author.seal && <SealBadge />}
              <span className={`truncate ${ui.muted}`}>@{author.handle}</span>
              <span className={ui.muted}>·</span>
              <span className={`shrink-0 ${ui.muted}`}>{post.time}</span>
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
            <div className="pointer-events-auto relative z-20 -mx-1 mt-1 flex items-center justify-between">
              <Action label="Reply" count={replies} hover="group-hover:text-[#0f6e6b] dark:group-hover:text-[#8ee0d8]" to={`/compose?replyTo=${post.id}`}>
                <MessageCircle className="h-4 w-4" />
              </Action>
              <Action label="Repost" count={post.reposts} pressed={post.reposted} onClick={() => toggleRepost(post.id)} hover="hover:text-[#059669]" active={post.reposted ? "text-[#059669]" : ""}>
                <Repeat2 className="h-4 w-4" />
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
      </article>
    </div>
  );
}

function Action({ label, count = 0, onClick, to, hover, active = "", pressed, children }) {
  const className = cx(
    "group inline-flex items-center gap-0.5 rounded-full px-1 py-1.5 text-[12px] tabular-nums",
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
