import { Link } from "react-router-dom";
import { InnerHeader } from "../components/Chrome";
import { ui } from "../lib";
import { useTitle } from "../useTitle";

const PLANS = [
  {
    id: "free",
    eyebrow: "Free",
    length: "140 characters",
    detail: "Posts up to 140 characters.",
    price: "$0",
    cadence: "",
    paid: false,
  },
  {
    id: "500",
    eyebrow: "Paid",
    length: "500 characters",
    detail: "Posts up to 500 characters.",
    price: "$2.99",
    cadence: "per month",
    paid: true,
  },
  {
    id: "10000",
    eyebrow: "Paid",
    length: "10,000 characters",
    detail: "Posts up to 10,000 characters.",
    price: "$9.99",
    cadence: "per month",
    paid: true,
  },
  {
    id: "20000",
    eyebrow: "Top tier",
    length: "20,000 characters",
    detail: "Posts up to 20,000 characters.",
    price: "$19.99",
    cadence: "per month",
    paid: true,
    top: true,
  },
];

export default function Pricing() {
  useTitle("Pricing");

  return (
    <div>
      <InnerHeader title="Pricing" />
      <article className="px-4 py-5 pb-10">
        <h2 className="font-display text-[28px] font-semibold leading-none tracking-[-0.03em]">Plans by post length</h2>
        <p className={`mt-3 text-[15.5px] leading-7 ${ui.muted}`}>
          The plan sets the longest post you can publish. A short reply and a long essay are different kinds of argument.
        </p>
        <ul className="mt-5 grid gap-3">
          {PLANS.map((plan) => (
            <li
              key={plan.id}
              className={`rounded-2xl border px-4 py-4 ${plan.top ? "border-[#0f6e6b] bg-[#f3faf9] shadow-[0_0_0_1px_#0f6e6b] dark:bg-[#0f6e6b]/15" : ui.line}`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[12px] font-bold uppercase tracking-[0.08em] text-[#0f6e6b]">{plan.eyebrow}</p>
                  <p className="mt-1 text-[18px] font-extrabold leading-6">{plan.length}</p>
                  <p className={`mt-1 text-[14px] leading-5 ${ui.muted}`}>{plan.detail}</p>
                </div>
                <p className="shrink-0 text-right">
                  <span className="block font-display text-[28px] font-semibold leading-none tracking-[-0.03em]">{plan.price}</span>
                  {plan.cadence ? <span className={`mt-1 block text-[12px] ${ui.muted}`}>{plan.cadence}</span> : <span className={`mt-1 block text-[12px] ${ui.muted}`}>no charge</span>}
                </p>
              </div>
              {plan.paid && (
                <button
                  type="button"
                  disabled
                  className="mt-4 w-full cursor-not-allowed rounded-full bg-[#eff3f4] py-2.5 text-[15px] font-bold text-[#536471] dark:bg-[#2f3336] dark:text-[#71767b]"
                >
                  Coming soon
                </button>
              )}
            </li>
          ))}
        </ul>
        <p className="mt-5 text-[15.5px] leading-7">
          The Discusr Seal is earned, not bought, and isn't part of any plan.{" "}
          <Link to="/seal" className={`font-semibold hover:underline ${ui.accent}`}>How the Seal is earned</Link>
        </p>
        <p className={`mt-3 text-[13px] leading-6 ${ui.muted}`}>
          Paid plans are not open yet. Posting still uses today's limit until a plan can be chosen.
        </p>
      </article>
    </div>
  );
}
