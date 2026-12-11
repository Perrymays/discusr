import { MenuButton } from "../components/Chrome";
import { PostCard } from "../components/PostCard";
import { useTitle } from "../useTitle";
import { ui } from "../lib";
import { useApp } from "../state";

export default function Bookmarks() {
  useTitle("Bookmarks");
  const { posts } = useApp();
  const saved = posts.filter((post) => post.bookmarked).sort((a, b) => b.sort - a.sort);

  return (
    <div>
      <header className={`sticky top-0 z-20 flex h-[53px] items-center gap-2 border-b px-3 backdrop-blur-md ${ui.line} bg-white/90 dark:bg-black/80`}>
        <div className="md:hidden"><MenuButton /></div>
        <h1 className="text-[18px] font-bold md:px-1">Bookmarks</h1>
      </header>
      {saved.length === 0 ? (
        <div className="px-8 py-16 text-center">
          <h2 className="text-[20px] font-extrabold">Save a thread for later</h2>
          <p className={`mt-2 text-[15px] leading-6 ${ui.muted}`}>
            Bookmarks keep a debate where you can find it. They stay on this device in the mockup.
          </p>
        </div>
      ) : (
        saved.map((post) => <PostCard key={post.id} post={post} />)
      )}
    </div>
  );
}
