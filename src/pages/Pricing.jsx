import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { BusyLabel } from "../components/BusyLabel";
import { InnerHeader } from "../components/Chrome";
import { ui } from "../lib";
import { openStripe } from "../openStripe";
import { POST_PLANS } from "../plans";
import { useApp } from "../state";
import { useTitle } from "../useTitle";

const NOTICES = {
  subscribed: "You're back from checkout. Your plan updates as soon as Stripe confirms the payment, and your post length follows it.",
  canceled: "Checkout canceled. You weren't charged.",
};

export default function Pricing() {
  useTitle("Pricing");
  const { self, billingEnabled, pushToast, refresh } = useApp();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const notice = NOTICES[params.get("notice")] || "";
  const [busy, setBusy] = useState("");
  const lock = useRef(false);
  const plan = self?.plan;

  useEffect(() => {
    if (params.get("notice") !== "subscribed") return undefined;
    refresh().catch(() => {});
    return undefined;
  }, [params, refresh]);

  const begin = (id) => {
    if (lock.current) return false;
    lock.current = true;
    setBusy(id);
    return true;
  };

  const fail = (error) => {
    lock.current = false;
    setBusy("");
    if (error?.status === 401) {
      navigate("/login?next=/pricing");
      return;
    }
    pushToast(error?.message || "That didn't work.");
  };

  const subscribe = async (planId) => {
    if (!begin(planId)) return;
    if (!self) {
      navigate("/login?next=/pricing");
      return;
    }
    try {
      await openStripe("/api/stripe/checkout", { plan: planId });
    } catch (error) {
      fail(error);
    }
  };

  const manage = async (id) => {
    if (!begin(id)) return;
    if (!self) {
      navigate("/login?next=/pricing");
      return;
    }
    try {
      await openStripe("/api/stripe/portal", {});
    } catch (error) {
      fail(error);
    }
  };

  return (
    <div>
      <InnerHeader title="Pricing" />
      <article className="px-4 py-5 pb-10">
        {notice && (
          <p className="mb-4 rounded-2xl border border-[#0f6e6b]/30 bg-[#f3faf9] px-3.5 py-3 text-[14px] leading-6 text-[#0f1419] dark:bg-[#0f6e6b]/15 dark:text-[#e7e9ea]" role="status">
            {notice}
          </p>
        )}
        <h2 className="font-display text-[28px] font-semibold leading-none tracking-[-0.03em]">Plans by post length</h2>
        <p className={`mt-3 text-[15.5px] leading-7 ${ui.muted}`}>
          The plan sets the longest post you can publish. A short reply and a long essay are different kinds of argument.
        </p>
        {plan?.subscriber && !plan?.complimentary && (
          <button
            type="button"
            data-testid="manage-subscription"
            disabled={Boolean(busy)}
            aria-busy={busy === "manage"}
            onClick={() => manage("manage")}
            className={`mt-4 flex min-h-11 w-full items-center justify-center rounded-full px-4 py-2.5 text-[15px] font-bold ${ui.accentBg} disabled:cursor-not-allowed disabled:opacity-60`}
          >
            <BusyLabel busy={busy === "manage"} idle="Manage subscription" pending="Opening…" />
          </button>
        )}
        <ul className="mt-5 grid gap-3">
          {POST_PLANS.map((item) => {
            const current = Boolean(self) && (plan?.billingId || "free") === item.id;
            const complimentary = Boolean(plan?.complimentary);
            const paymentIssue = current && !complimentary && (plan?.status === "past_due" || plan?.status === "unpaid" || plan?.status === "incomplete");
            return (
              <li
                key={item.id}
                className={`rounded-2xl border px-4 py-4 ${item.top ? "border-[#0f6e6b] bg-[#f3faf9] shadow-[0_0_0_1px_#0f6e6b] dark:bg-[#0f6e6b]/15" : ui.line}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[12px] font-bold uppercase tracking-[0.08em] text-[#0f6e6b]">{item.eyebrow}</p>
                    <p className="mt-1 text-[18px] font-extrabold leading-6">{item.characters.toLocaleString("en-US")} characters</p>
                    <p className={`mt-1 text-[14px] leading-5 ${ui.muted}`}>Posts up to {item.characters.toLocaleString("en-US")} characters.</p>
                  </div>
                  <p className="shrink-0 text-right">
                    {current && complimentary ? (
                      <>
                        <span className="block font-display text-[22px] font-semibold leading-none tracking-[-0.03em]">For life</span>
                        <span className={`mt-1 block text-[12px] ${ui.muted}`}>complimentary</span>
                      </>
                    ) : (
                      <>
                        <span className="block font-display text-[28px] font-semibold leading-none tracking-[-0.03em]">{item.price}</span>
                        {item.cadence ? <span className={`mt-1 block text-[12px] ${ui.muted}`}>{item.cadence}</span> : <span className={`mt-1 block text-[12px] ${ui.muted}`}>no charge</span>}
                      </>
                    )}
                  </p>
                </div>
                {current && !complimentary && <p className="mt-3 text-[13px] font-bold text-[#0f6e6b]">Current plan</p>}
                {current && complimentary && (
                  <p className="mt-3 text-[13px] font-bold text-[#0f6e6b]" data-testid="complimentary-plan">
                    {item.name} is active for life. Complimentary.
                  </p>
                )}
                {paymentIssue && (
                  <p className="mt-1 text-[13px] leading-5 text-[#9f1239] dark:text-[#fecdd3]">
                    Payment didn't go through. Posts use the free 140-character limit until it does.
                  </p>
                )}
                {item.paid && !billingEnabled && !complimentary && (
                  <button
                    type="button"
                    disabled
                    className="mt-4 min-h-11 w-full cursor-not-allowed rounded-full bg-[#eff3f4] py-2.5 text-[15px] font-bold text-[#536471] dark:bg-[#2f3336] dark:text-[#71767b]"
                  >
                    Coming soon
                  </button>
                )}
                {item.paid && billingEnabled && !complimentary && current && (plan?.status === "active" || plan?.status === "trialing") && (
                  <p className={`mt-3 text-[13px] leading-5 ${ui.muted}`}>This is the length your posts can use.</p>
                )}
                {item.paid && billingEnabled && !complimentary && (!current || paymentIssue) && (
                  <button
                    type="button"
                    data-testid={plan?.subscriber ? `change-${item.id}` : `subscribe-${item.id}`}
                    disabled={Boolean(busy)}
                    aria-busy={busy === item.id}
                    onClick={() => (plan?.subscriber ? manage(item.id) : subscribe(item.id))}
                    className={`mt-4 flex min-h-11 w-full items-center justify-center rounded-full px-4 py-2.5 text-[15px] font-bold ${ui.accentBg} disabled:cursor-not-allowed disabled:opacity-60`}
                  >
                    <BusyLabel
                      busy={busy === item.id}
                      idle={plan?.subscriber ? (paymentIssue && current ? "Update payment" : "Change plan") : "Subscribe"}
                      pending={plan?.subscriber ? "Opening…" : "Redirecting…"}
                    />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
        <p className="mt-5 text-[15.5px] leading-7">
          The Discusr Seal is earned, not bought, and isn't part of any plan. The gold checkmark isn't either.{" "}
          <Link to="/seal" className={`font-semibold hover:underline ${ui.accent}`}>How the Seal is earned</Link>
        </p>
        {!billingEnabled && !plan?.complimentary && (
          <p className={`mt-3 text-[13px] leading-6 ${ui.muted}`}>
            Paid plans are not open yet. Posting still uses the free limit of 140 characters.
          </p>
        )}
      </article>
    </div>
  );
}
