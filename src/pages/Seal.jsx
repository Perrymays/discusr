import { Link } from "react-router-dom";
import { InnerHeader } from "../components/Chrome";
import { SealMark, SealProgress } from "../components/Seal";
import { useTitle } from "../useTitle";
import { ui } from "../lib";
import { useApp } from "../state";

export default function Seal() {
  useTitle("The Seal");
  const { self, sealLimits } = useApp();
  const limits = sealLimits || { accountDays: 90, cleanDays: 90, posts: 50, traditions: 3, minWords: 40 };
  const criteria = [
    {
      title: `${limits.accountDays} days on Discusr`,
      body: "The account is at least this old. A new voice can be worth reading on day one. The Seal waits until the habit is visible.",
    },
    {
      title: `No strikes in the last ${limits.cleanDays} days`,
      body: "Clean language for a full season. A strike pauses the Seal until that many clean days have passed, even if it had already been awarded.",
    },
    {
      title: `${limits.posts} substantive posts or replies`,
      body: `At least ${limits.posts} posts or replies of ${limits.minWords} words or more. A one-line reaction does not count. The count is the body of the post, not a quoted source.`,
    },
    {
      title: `Well argued across ${limits.traditions} other traditions`,
      body: "Members of at least that many traditions other than your own have marked your posts Well argued. Agreement is not the test. Care is.",
    },
  ];

  return (
    <div>
      <InnerHeader title="The Seal" />
      <article className="px-4 py-5">
        <div className="flex items-center gap-3">
          <SealMark className="h-16 w-[72px] shrink-0" />
          <div>
            <h2 className="font-display text-[28px] font-semibold leading-none tracking-[-0.03em]">The Discusr Seal</h2>
            <p className={`mt-2 text-[16px] font-semibold ${ui.accent}`}>Earned, never bought.</p>
          </div>
        </div>
        <p className="mt-4 text-[15.5px] leading-7">
          The Seal is Discusr’s own mark. The AI awards it automatically when every requirement below is met. It is advertised, and kept, as something you cannot purchase.
        </p>
        <ol className="mt-5 space-y-3">
          {criteria.map((item, index) => (
            <li key={item.title} className={`rounded-2xl border px-3.5 py-3 ${ui.line}`}>
              <p className="text-[14px] font-bold">
                <span className={ui.accent}>{index + 1}.</span> {item.title}
              </p>
              <p className={`mt-1 text-[14px] leading-6 ${ui.muted}`}>{item.body}</p>
            </li>
          ))}
        </ol>
        <p className="mt-5 text-[15px] leading-7">
          Well argued sits beside like on every post. It is how a reader from another tradition says the argument was careful. Those marks are what the fourth requirement counts.
        </p>
        <p className="mt-3 text-[15px] font-semibold leading-7">It cannot be purchased, ever.</p>
        {self?.sealStats && (
          <div className="mt-6">
            <h3 className="text-[16px] font-bold">Your progress</h3>
            <SealProgress stats={self.sealStats} limits={limits} />
          </div>
        )}
        <p className={`mt-6 text-[13px] leading-6 ${ui.muted}`}>
          The Seal does not mean Discusr agrees with the person who holds it.{" "}
          <Link to="/rules" className={`font-semibold hover:underline ${ui.accent}`}>Read the community rules</Link>
        </p>
      </article>
    </div>
  );
}
