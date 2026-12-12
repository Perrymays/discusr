import { Link, useSearchParams } from "react-router-dom";
import { Search, X } from "lucide-react";
import { MenuButton } from "../components/Chrome";
import { FollowButton } from "../components/FollowButton";
import { UserSeal } from "../components/Seal";
import { Avatar } from "../components/Avatar";
import { PostCard } from "../components/PostCard";
import { topics, traditionLabel, traditions } from "../data";
import { useTitle } from "../useTitle";
import { cx, ui, userById } from "../lib";
import { useApp } from "../state";

export default function Explore() {
  useTitle("Explore");
  const { users, posts } = useApp();
  const [params, setParams] = useSearchParams();
  const q = params.get("q") || "";
  const tradition = params.get("tradition") || "all";
  const query = q.trim().toLowerCase();

  const setQuery = (value) => {
    const next = {};
    if (value.trim()) next.q = value;
    if (tradition !== "all") next.tradition = tradition;
    setParams(next, { replace: true });
  };

  const setTradition = (id) => {
    const next = {};
    if (q.trim()) next.q = q;
    if (id !== "all") next.tradition = id;
    setParams(next, { replace: true });
  };

  const topicMatches = topics.filter((topic) => {
    const inTradition = tradition === "all" || topic.tradition === tradition;
    if (!query) return inTradition;
    const haystack = `${topic.title} ${topic.question} ${traditionLabel(topic.tradition)}`.toLowerCase();
    return inTradition && haystack.includes(query);
  });

  const people = users.filter((user) => {
    if (user.listed === false || !query) return false;
    return `${user.name} ${user.handle} ${user.worldview} ${user.bio}`.toLowerCase().includes(query);
  });

  const matchedPosts = posts.filter((post) => {
    if (post.replyToId || !query) return false;
    const author = userById(users, post.authorId);
    return `${post.text} ${author?.name || ""} ${author?.handle || ""}`.toLowerCase().includes(query);
  });

  const suggestions = users.filter((user) => user.listed !== false && !user.isSelf && !user.followedByMe).slice(0, 4);

  return (
    <div>
      <header className={`sticky top-0 z-20 border-b backdrop-blur-md ${ui.line} bg-white/90 dark:bg-black/85`}>
        <div className="flex items-center gap-2 px-3 py-2">
          <div className="md:hidden"><MenuButton /></div>
          <label className="relative block min-w-0 flex-1">
            <span className="sr-only">Search people, posts, and topics</span>
            <Search className={`absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 ${ui.muted}`} />
            <input
              value={q}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search Discusr"
              className={`w-full rounded-full py-2.5 pl-10 pr-10 text-[15px] outline-none ring-[#0f6e6b] placeholder:text-[#536471] focus:ring-2 ${ui.soft}`}
            />
            {q && (
              <button type="button" aria-label="Clear search" onClick={() => setQuery("")} className="absolute right-3 top-1/2 -translate-y-1/2">
                <X className="h-4 w-4" />
              </button>
            )}
          </label>
        </div>
      </header>

      <section className="pt-3">
        <div className="flex items-end justify-between px-4">
          <h2 className="text-[18px] font-extrabold">Debate topics</h2>
        </div>
        <p className={`px-4 pt-1 text-[13px] leading-5 ${ui.muted}`}>Browse by tradition. Nothing here is ranked by outrage.</p>
        <div className="flex flex-wrap gap-2 px-4 py-3">
          {traditions.map((item) => {
            const active = tradition === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTradition(item.id)}
                className={cx(
                  "shrink-0 rounded-full px-3 py-1.5 text-[13px] font-semibold",
                  active ? "bg-[#0f6e6b] text-white" : `${ui.soft} ${ui.muted}`,
                )}
              >
                {item.label}
              </button>
            );
          })}
        </div>
        {topicMatches.length === 0 ? (
          <p className={`px-4 py-6 text-[15px] ${ui.muted}`}>No topics match that.</p>
        ) : (
          topicMatches.map((topic) => (
            <Link key={topic.slug} to={`/topic/${topic.slug}`} className={`block border-b px-4 py-3.5 ${ui.line} ${ui.hover}`}>
              <p className={`text-[12px] font-semibold ${ui.accent}`}>{traditionLabel(topic.tradition)}</p>
              <h3 className="mt-0.5 text-[16px] font-bold leading-5">{topic.title}</h3>
              <p className={`mt-1 text-[14px] leading-5 ${ui.muted}`}>{topic.question}</p>
            </Link>
          ))
        )}
      </section>

      {query && (
        <section className={`border-t ${ui.line}`}>
          <h2 className="px-4 pt-4 text-[18px] font-extrabold">People</h2>
          {people.length === 0 ? <p className={`px-4 py-4 text-[15px] ${ui.muted}`}>No people match.</p> : people.map((user) => (
            <PersonRow key={user.id} user={user} />
          ))}
          <h2 className={`border-t px-4 pt-4 text-[18px] font-extrabold ${ui.line}`}>Posts</h2>
          {matchedPosts.length === 0 ? <p className={`px-4 py-4 text-[15px] ${ui.muted}`}>No posts match.</p> : matchedPosts.map((post) => (
            <PostCard key={post.id} post={post} />
          ))}
        </section>
      )}

      {!query && (
        <section className={`border-t ${ui.line}`}>
          <h2 className="px-4 pb-1 pt-4 text-[18px] font-extrabold">People</h2>
          {suggestions.map((user) => <PersonRow key={user.id} user={user} />)}
        </section>
      )}
    </div>
  );
}

function PersonRow({ user }) {
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <Link to={`/profile/${user.handle}`} aria-label={user.name}><Avatar user={user} size={44} /></Link>
      <div className="min-w-0 flex-1">
        <span className="flex min-w-0 items-center gap-1">
          <Link to={`/profile/${user.handle}`} className="truncate font-bold hover:underline">{user.name}</Link>
          <UserSeal user={user} />
        </span>
        <p className={`truncate text-[13px] ${ui.muted}`}>@{user.handle}</p>
        <p className={`truncate text-[13px] ${ui.muted}`}>{user.worldview}</p>
      </div>
      <FollowButton user={user} />
    </div>
  );
}
