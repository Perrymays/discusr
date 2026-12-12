import { Link, useSearchParams } from "react-router-dom";
import { Logo, Mark } from "../components/Logo";
import { Avatar } from "../components/Avatar";
import { HomeComposer } from "../components/HomeComposer";
import { PostCard } from "../components/PostCard";
import { useTitle } from "../useTitle";
import { cx, timelineEntries, ui } from "../lib";
import { useApp } from "../state";

export default function Home() {
  const { self } = useApp();
  if (!self) return <GuestHome />;
  return <Feed />;
}

function GuestHome() {
  useTitle("Discusr");
  return (
    <div data-testid="guest-home" className="flex min-h-screen flex-col">
      <div className="mx-auto flex w-full max-w-[1000px] flex-1 flex-col justify-center px-7 py-10 md:flex-row md:items-center md:gap-16 md:px-12">
        <div className="flex items-center gap-3 text-[#0f6e6b] md:flex-1 md:justify-center">
          <Mark className="h-16 w-16 md:h-64 md:w-64" />
          <span className="font-display text-[42px] font-semibold leading-none tracking-[-0.03em] text-[#0f1419] dark:text-white md:hidden">
            Discusr
          </span>
        </div>
        <div className="mt-8 w-full max-w-[360px] md:mt-0 md:max-w-[400px]">
          <h1 className="font-display text-[40px] font-semibold leading-[1.05] tracking-[-0.03em] md:text-[58px]">
            Faith, discussed.
          </h1>
          <p className="mt-3 text-[17px] leading-6 md:mt-6 md:text-[22px] md:leading-7">
            Join the conversation today.
          </p>
          <Link
            to="/signup"
            data-testid="create-account"
            className={`mt-7 block rounded-full py-3 text-center text-[16px] font-bold md:mt-8 ${ui.accentBg}`}
          >
            Create account
          </Link>
          <p className={`mt-7 text-[15px] font-bold md:mt-10`}>Already have an account?</p>
          <Link
            to="/login"
            data-testid="sign-in"
            className={`mt-3 block rounded-full border border-[#cfd9de] py-3 text-center text-[16px] font-bold dark:border-[#536471] ${ui.accent}`}
          >
            Sign in
          </Link>
        </div>
      </div>
      <footer className={`px-6 py-5 text-[13px] ${ui.muted}`}>
        <nav className="flex flex-wrap justify-center gap-x-4 gap-y-2" aria-label="About Discusr">
          <Link to="/about" className="hover:underline">About</Link>
          <Link to="/explore" className="hover:underline">Explore</Link>
          <Link to="/rules" className="hover:underline">Rules</Link>
          <Link to="/pricing" className="hover:underline">Pricing</Link>
        </nav>
      </footer>
    </div>
  );
}

function Feed() {
  useTitle("Home");
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "following" ? "following" : "latest";
  const { posts, boosts, users, self, setDrawerOpen } = useApp();
  const followed = new Set(users.filter((user) => user.followedByMe || user.isSelf).map((user) => user.id));
  const feed = timelineEntries({ posts, boosts, users, tab, followedIds: followed });

  return (
    <div>
      <header className={`sticky top-0 z-20 border-b backdrop-blur-md ${ui.line} bg-white/85 dark:bg-black/80`}>
        <div className="grid h-[53px] grid-cols-[2.25rem_1fr_2.25rem] items-center px-3 md:flex md:px-4">
          <button
            type="button"
            aria-label="Open menu"
            onClick={() => setDrawerOpen(true)}
            className="justify-self-start rounded-full md:hidden"
          >
            <Avatar user={self} size={32} className="ring-1 ring-black/15 dark:ring-white/20" />
          </button>
          <div className="flex justify-center md:flex-1 md:justify-start">
            <Logo className="md:hidden" markClassName="h-7 w-7" />
            <h1 className="hidden text-[20px] font-extrabold md:block">Home</h1>
          </div>
          <span className="md:hidden" aria-hidden="true" />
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
                className={cx("relative flex-1 py-3.5 text-[15px]", ui.hover, active ? "font-bold" : `font-medium ${ui.muted}`)}
              >
                {label}
                {active && <span className="absolute bottom-0 left-1/2 h-1 w-14 -translate-x-1/2 rounded-full bg-[#0f6e6b]" />}
              </button>
            );
          })}
        </div>
      </header>
      <HomeComposer />
      {feed.length === 0 ? (
        <EmptyFeed tab={tab} />
      ) : (
        feed.map((item) => <PostCard key={item.key} post={item.post} boostBy={item.boostBy} />)
      )}
    </div>
  );
}

function EmptyFeed({ tab }) {
  const following = tab === "following";
  return (
    <div className="px-8 py-16 text-center">
      <h2 className="text-[20px] font-extrabold">{following ? "Your Following feed is quiet" : "The conversation starts here"}</h2>
      <p className={`mx-auto mt-2 max-w-sm text-[15px] leading-6 ${ui.muted}`}>
        {following
          ? "Follow a few people and their posts will gather here. Beliefs aren't ranked. You choose who you read."
          : "Write a careful argument, or follow people whose questions you want to read."}
      </p>
      {following && (
        <Link to="/explore" className={`mt-5 inline-block rounded-full border px-4 py-2 text-[15px] font-bold ${ui.line}`}>
          Find people
        </Link>
      )}
    </div>
  );
}
