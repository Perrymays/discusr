import { Link } from "react-router-dom";
import { ShieldAlert } from "lucide-react";
import { MenuButton } from "../components/Chrome";
import { Avatar } from "../components/Avatar";
import { useTitle } from "../useTitle";
import { cx, ui, userById } from "../lib";
import { useApp } from "../state";

export default function Notifications() {
  useTitle("Notifications");
  const { notifications, posts, users, markAllRead, markNotificationRead, unreadNotes } = useApp();

  return (
    <div>
      <header className={`sticky top-0 z-20 flex h-[53px] items-center gap-2 border-b px-3 backdrop-blur-md ${ui.line} bg-white/90 dark:bg-black/80`}>
        <div className="md:hidden"><MenuButton /></div>
        <h1 className="flex-1 text-[18px] font-bold md:px-1">Notifications</h1>
        {unreadNotes > 0 && (
          <button type="button" onClick={markAllRead} className={`rounded-full px-3 py-1.5 text-[13px] font-bold ${ui.accent}`}>
            Mark all read
          </button>
        )}
      </header>
      <ul>
        {notifications.map((item) => {
          const actor = item.userId ? userById(users, item.userId) : null;
          const post = item.postId ? posts.find((entry) => entry.id === item.postId) : null;
          const href = item.type === "strike" ? "/rules#clean-language" : item.type === "follow" ? `/profile/${actor?.handle}` : `/post/${post?.rootId || post?.id || ""}`;
          const title = item.type === "strike"
            ? "Strike 1 of 3 — profanity"
            : item.type === "reply"
              ? `${actor?.name} replied to your post`
              : item.type === "like"
                ? `${actor?.name} liked your post`
                : item.type === "repost"
                  ? `${actor?.name} reposted your post`
                  : `${actor?.name} followed you`;
          return (
            <li key={item.id}>
              <Link
                to={href}
                onClick={() => markNotificationRead(item.id)}
                className={cx(
                  "flex gap-3 border-b px-4 py-3",
                  ui.line,
                  ui.hover,
                  !item.read && "bg-[#f3faf9] dark:bg-[#0f6e6b]/15",
                )}
              >
                {item.type === "strike" ? (
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200">
                    <ShieldAlert className="h-5 w-5" />
                  </span>
                ) : (
                  <Avatar user={actor} size={40} />
                )}
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="font-bold leading-5">{title}</span>
                    <span className={`shrink-0 text-[13px] ${ui.muted}`}>{item.time}</span>
                  </span>
                  {item.type === "strike" ? (
                    <span className={`mt-1 block text-[14px] leading-5 ${ui.muted}`}>
                      A reply was removed because it contained a curse word. AI moderation applies this to language, not to beliefs.{" "}
                      <span className={`font-semibold ${ui.accent}`}>Read the rule</span>
                    </span>
                  ) : (
                    post && <span className={`mt-1 block truncate text-[14px] ${ui.muted}`}>{post.text}</span>
                  )}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
