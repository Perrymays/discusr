import { useEffect } from "react";
import { useParams } from "react-router-dom";
import { Composer } from "../components/Composer";
import { InnerHeader } from "../components/Chrome";
import { PostCard } from "../components/PostCard";
import { useTitle } from "../useTitle";
import { ui, userById } from "../lib";
import { useApp } from "../state";

export default function PostDetail() {
  const { id } = useParams();
  const { posts, users } = useApp();
  const focus = posts.find((post) => post.id === id);
  const root = focus ? posts.find((post) => post.id === focus.rootId) : null;
  const author = root ? userById(users, root.authorId) : null;
  useTitle(author ? `Post by ${author.name}` : "Post");

  useEffect(() => {
    if (!focus || focus.id === focus.rootId) return undefined;
    const timer = window.setTimeout(() => {
      document.getElementById(`post-${focus.id}`)?.scrollIntoView({ block: "center" });
    }, 40);
    return () => window.clearTimeout(timer);
  }, [focus]);

  if (!root) {
    return (
      <div>
        <InnerHeader title="Post" />
        <p className={`px-6 py-16 text-center ${ui.muted}`}>That post isn't in this mockup.</p>
      </div>
    );
  }

  const direct = posts
    .filter((post) => post.replyToId === root.id)
    .sort((a, b) => b.sort - a.sort);

  return (
    <div>
      <InnerHeader title="Post" />
      <PostCard post={root} />
      <div>
        {direct.map((reply) => {
          const children = posts.filter((post) => post.replyToId === reply.id).sort((a, b) => b.sort - a.sort);
          return (
            <div key={reply.id}>
              <PostCard post={reply} />
              {children.length > 0 && (
                <div className={`ml-8 border-l-2 ${ui.line}`}>
                  {children.map((child) => <PostCard key={child.id} post={child} />)}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <Composer replyToId={root.id} variant="inline" />
    </div>
  );
}
