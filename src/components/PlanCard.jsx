import { useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ui } from "../lib";
import { openStripe } from "../openStripe";
import { FREE_CHAR_LIMIT } from "../plans";
import { useApp } from "../state";
import { BusyLabel } from "./BusyLabel";

function formatWhen(iso) {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

function planDetail(plan) {
  const characters = (plan?.characters || FREE_CHAR_LIMIT).toLocaleString("en-US");
  if (plan?.complimentary) {
    return `${plan.name} is active for life. Posts can be ${characters} characters. This plan is complimentary.`;
  }
  if (plan?.status === "past_due" || plan?.status === "unpaid" || plan?.status === "incomplete") {
    return `Payment didn't go through. Posts stay at ${characters} characters until it does.`;
  }
  const when = formatWhen(plan?.currentPeriodEnd);
  if (plan?.status === "trialing" && when) return `Trial ends ${when}. Posts can be ${characters} characters.`;
  if (plan?.status === "active" && when) return `Renews ${when}. Posts can be ${characters} characters.`;
  return `Posts can be ${characters} characters. A quoted source does not count toward that length.`;
}

export function PlanCard() {
  const { self, pushToast } = useApp();
  const navigate = useNavigate();
  const plan = self?.plan || { name: "Free", characters: FREE_CHAR_LIMIT, subscriber: false };
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);

  const manage = async () => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      await openStripe("/api/stripe/portal", {});
    } catch (error) {
      lock.current = false;
      setBusy(false);
      if (error?.status === 401) {
        navigate("/login?next=/settings");
        return;
      }
      pushToast(error?.message || "Couldn't open subscription management.");
    }
  };

  return (
    <section className="px-4 py-4">
      <h2 className="text-[13px] font-semibold uppercase tracking-wide text-[#0f6e6b]">Your plan</h2>
      <div className={`mt-3 rounded-2xl border px-4 py-4 ${ui.line}`}>
        <p className="text-[18px] font-extrabold leading-6" data-testid="current-plan">{plan.name}</p>
        <p className={`mt-1 text-[14px] leading-6 ${ui.muted}`}>{planDetail(plan)}</p>
        {plan.subscriber && !plan.complimentary && (
          <button
            type="button"
            data-testid="settings-manage-subscription"
            disabled={busy}
            aria-busy={busy}
            onClick={manage}
            className={`mt-4 flex min-h-11 w-full items-center justify-center rounded-full px-4 py-2.5 text-[15px] font-bold sm:w-auto ${ui.accentBg} disabled:cursor-not-allowed disabled:opacity-60`}
          >
            <BusyLabel busy={busy} idle="Manage subscription" pending="Opening…" />
          </button>
        )}
        <Link to="/pricing" className={`mt-3 inline-block text-[14px] font-semibold hover:underline ${ui.accent}`}>See plans</Link>
      </div>
    </section>
  );
}
