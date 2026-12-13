import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { BusyLabel } from "../components/BusyLabel";
import { InnerHeader } from "../components/Chrome";
import { SealProgress } from "../components/Seal";
import { useTitle } from "../useTitle";
import { cx, ui } from "../lib";
import { useApp } from "../state";

export default function Settings() {
  useTitle("Settings");
  const { theme, setTheme, showFaithTag, setShowFaithTag, self, logout, sealLimits, changePassword, pushToast } = useApp();

  return (
    <div>
      <InnerHeader title="Settings" />

      <section className="px-4 py-4">
        <h2 className={`text-[13px] font-semibold uppercase tracking-wide ${ui.muted}`}>Appearance</h2>
        <div className={`mt-3 grid grid-cols-3 gap-2 rounded-2xl p-1 ${ui.soft}`}>
          {[
            ["light", "Light"],
            ["dark", "Dark"],
            ["system", "System"],
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTheme(id)}
              aria-pressed={theme === id}
              className={cx("rounded-xl py-2.5 text-[14px] font-bold", theme === id ? "bg-white shadow-sm dark:bg-black" : ui.muted)}
            >
              {label}
            </button>
          ))}
        </div>
      </section>

      <section className={`border-t px-4 py-4 ${ui.line}`}>
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-[16px] font-bold">Faith tag</h2>
            <p className={`mt-1 text-[14px] leading-5 ${ui.muted}`}>Show {self.worldview ? `“${self.worldview}”` : "your faith tag"} on your profile. Other people choose for themselves.</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={showFaithTag}
            aria-label="Show faith tag on profile"
            onClick={() => setShowFaithTag((value) => !value)}
            className={cx("relative h-7 w-12 shrink-0 rounded-full", showFaithTag ? "bg-[#0f6e6b]" : "bg-[#cfd9de] dark:bg-[#3a3f44]")}
          >
            <span className={cx("absolute top-0.5 h-6 w-6 rounded-full bg-white transition-all", showFaithTag ? "left-5" : "left-0.5")} />
          </button>
        </div>
      </section>

      <section className={`border-t px-4 py-4 ${ui.line}`}>
        <h2 className="text-[16px] font-bold">Moderation</h2>
        <p className={`mt-1 text-[14px] leading-6 ${ui.muted}`}>
          Discusr is moderated only by AI. There are no human moderators. The check looks at conduct and language, not at which faith you hold.
        </p>
        <Link to="/rules#clean-language" className="mt-3 block rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-3 dark:border-amber-900/70 dark:bg-amber-950/40">
          <span className="block text-[14px] font-bold text-amber-950 dark:text-amber-100">Your strikes · {self.strikes} of {self.strikeLimit || 3}</span>
          <span className="mt-0.5 block text-[13px] leading-5 text-amber-900/80 dark:text-amber-100/80">Only you can see this count. A third strike suspends the account pending investigation.</span>
        </Link>
        <SealProgress stats={self.sealStats} limits={sealLimits} />
        <Link to="/appeals" className={`mt-3 inline-block text-[14px] font-semibold hover:underline ${ui.accent}`}>Review strikes and appeals</Link>
        {self.isAdmin && <Link to="/admin" className={`mt-2 block text-[14px] font-semibold hover:underline ${ui.accent}`}>Suspension review</Link>}
      </section>

      <section className={`border-t px-4 py-4 ${ui.line}`}>
        <h2 className="text-[16px] font-bold">Free tier</h2>
        <p className={`mt-1 text-[14px] leading-6 ${ui.muted}`}>Posts on the free tier stop at about 300 words. A quoted, attributed source does not count toward that limit.</p>
      </section>

      <AccountSection self={self} changePassword={changePassword} pushToast={pushToast} logout={logout} />

      <section className={`border-t px-4 py-5 ${ui.line}`}>
        <h2 className="text-[16px] font-bold">About Discusr</h2>
        <p className={`mt-2 text-[14px] leading-6 ${ui.muted}`}>
          Discusr is a social platform for theological discussion and debate, owned by Michael E. Perry. It is open to every faith and to none. There is no statement of faith. Moderation is done by AI. There are no human moderators.
        </p>
        <Link to="/rules" className={`mt-3 inline-block text-[14px] font-semibold hover:underline ${ui.accent}`}>Read the community rules</Link>
      </section>
    </div>
  );
}

function AccountSection({ self, changePassword, pushToast, logout }) {
  const navigate = useNavigate();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [busy, setBusy] = useState(false);
  const inputClass = `mt-1 w-full rounded-xl border bg-transparent px-3 py-2.5 text-[15px] outline-none focus:border-[#0f6e6b] ${ui.line}`;

  return (
    <section className={`border-t px-4 py-4 ${ui.line}`}>
      <h2 className="text-[16px] font-bold">Account</h2>
      <p className={`mt-1 text-[14px] ${ui.muted}`}>{self.email}{self.emailVerified ? "" : " · not verified yet"}</p>
      <form
        className="mt-4 grid gap-3"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          try {
            await changePassword(current, next);
            setCurrent("");
            setNext("");
            pushToast("Password updated");
          } catch (error) {
            pushToast(error.message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <label className="text-[14px] font-semibold">
          Current password
          <input type="password" value={current} onChange={(event) => setCurrent(event.target.value)} autoComplete="current-password" className={inputClass} />
        </label>
        <label className="text-[14px] font-semibold">
          New password
          <input type="password" value={next} onChange={(event) => setNext(event.target.value)} autoComplete="new-password" minLength={8} className={inputClass} />
        </label>
        <button type="submit" disabled={busy || next.length < 8} aria-busy={busy} className={`rounded-full px-4 py-2 text-[14px] font-bold ${ui.accentBg} disabled:opacity-40`}>
          <BusyLabel busy={busy} idle="Change password" pending="Saving…" />
        </button>
      </form>
      <button
        type="button"
        onClick={() => {
          logout();
          navigate("/login");
        }}
        className={`mt-4 rounded-full border px-4 py-2 text-[14px] font-bold ${ui.line}`}
      >
        Log out
      </button>
    </section>
  );
}
