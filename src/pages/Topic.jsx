import { Link, useParams } from "react-router-dom";
import { InnerHeader } from "../components/Chrome";
import { PostCard } from "../components/PostCard";
import { topics, traditionLabel } from "../data";
import { useTitle } from "../useTitle";
import { ui } from "../lib";
import { useApp } from "../state";

export default function Topic() {
  const { slug } = useParams();
  const topic = topics.find((item) => item.slug === slug);
  const { posts } = useApp();
  useTitle(topic ? topic.title : "Topic");

  if (!topic) {
    return (
      <div>
        <InnerHeader title="Topic" />
        <p className={`px-6 py-16 text-center ${ui.muted}`}>That topic isn't in this mockup.</p>
      </div>
    );
  }

  const related = topics.filter((item) => item.tradition === topic.tradition && item.slug !== topic.slug);
  const list = posts
    .filter((post) => !post.replyToId && (post.topicSlug === topic.slug || topic.postIds.includes(post.id)))
    .sort((a, b) => b.sort - a.sort);

  return (
    <div>
      <InnerHeader title="Debate topic" />
      <div className="px-4 py-4">
        <p className={`text-[13px] font-semibold ${ui.accent}`}>{traditionLabel(topic.tradition)}</p>
        <h2 className="mt-1 text-[22px] font-extrabold leading-7">{topic.title}</h2>
        <p className={`mt-2 text-[15px] leading-6 ${ui.muted}`}>{topic.question}</p>
      </div>
      {list.map((post) => <PostCard key={post.id} post={post} />)}
      {related.length > 0 && (
        <section className={`border-t px-4 py-4 ${ui.line}`}>
          <h3 className="text-[16px] font-bold">More in {traditionLabel(topic.tradition)}</h3>
          <div className="mt-2 flex flex-col">
            {related.map((item) => (
              <Link key={item.slug} to={`/topic/${item.slug}`} className={`border-b py-3 text-[15px] font-semibold last:border-b-0 ${ui.line} hover:underline`}>
                {item.title}
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
