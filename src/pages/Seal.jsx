import { Link } from "react-router-dom";
import { InnerHeader } from "../components/Chrome";
import { SealMark, SealProgress } from "../components/Seal";
import { useTitle } from "../useTitle";
import { ui } from "../lib";
import { useApp } from "../state";

const criteria = [
  {
    title: "90 days on Discusr",
    body: "The account is at least 90 days old. A new voice can be worth reading on day one. The Seal waits until the habit is visible.",
  },
  {
    title: "No strikes in the last 90 days",
    body: "Clean language for a full season. A strike pauses the Seal until 90 clean days have passed, even if it had already been awarded.",
  },
  {
    title: "50 substantive posts or replies",
    body: "At least 50 posts or replies that carry an argument, not a one-line reaction. The AI counts the body of the post.",
  },
  {
    title: "Well argued across 3 other traditions",
    body: "Members of at least three traditions other than your own have marked your posts Well argued. Agreement is not the test. Care is.",
  },
];

export default function Seal() {
  useTitle("The Seal");
  const { self } = useApp();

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
        {self.sealStats && (
          <div className="mt-6">
            <h3 className="text-[16px] font-bold">Your progress</h3>
            <SealProgress stats={self.sealStats} />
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
