import { useSearchParams } from "react-router-dom";
import { Logo } from "../components/Logo";
import { MenuButton } from "../components/Chrome";
import { PostCard } from "../components/PostCard";
import { useTitle } from "../useTitle";
import { cx, ui } from "../lib";
import { useApp } from "../state";

export default function Home() {
  useTitle("Home");
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "following" ? "following" : "latest";
  const { posts, users, self } = useApp();
  const followed = new Set(users.filter((user) => user.followedByMe || user.isSelf).map((user) => user.id));
  const feed = posts
    .filter((post) => !post.replyToId)
    .filter((post) => tab === "latest" || followed.has(post.authorId))
    .sort((a, b) => b.sort - a.sort);

  return (
    <div>
      <header className={`sticky top-0 z-20 border-b backdrop-blur-md ${ui.line} bg-white/85 dark:bg-black/80`}>
        <div className="flex h-[53px] items-center px-3">
          <div className="w-8 md:hidden"><MenuButton /></div>
          <div className="flex flex-1 justify-center md:justify-start md:px-1">
            <Logo className="md:hidden" markClassName="h-6 w-6" />
            <h1 className="hidden text-[20px] font-bold md:block">Home</h1>
          </div>
          <div className="w-8 md:hidden" />
        </div>
        <div className="flex" role="tablist" aria-label="Feed">
          {[
            ["latest", "Latest"],
            ["following", "Following"],
          ].map(([id, label]) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setParams(id === "following" ? { tab: "following" } : {}, { replace: true })}
                className={cx("relative flex-1 py-4 text-[15px]", ui.hover, active ? "font-bold" : ui.muted)}
              >
                {label}
                {active && <span className="absolute bottom-0 left-1/2 h-1 w-16 -translate-x-1/2 rounded-full bg-[#0f6e6b]" />}
              </button>
            );
          })}
        </div>
      </header>
      {feed.length === 0 ? (
        <p className={`px-8 py-16 text-center text-[15px] leading-6 ${ui.muted}`}>
          {self ? "Follow a few people and their posts will gather here. Beliefs aren't ranked. You choose who you read." : "Log in and follow a few people. Beliefs aren't ranked. You choose who you read."}
        </p>
      ) : (
        feed.map((post) => <PostCard key={post.id} post={post} />)
      )}
    </div>
  );
}
