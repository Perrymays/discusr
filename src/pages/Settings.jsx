import { Link } from "react-router-dom";
import { InnerHeader } from "../components/Chrome";
import { SealProgress } from "../components/Seal";
import { useTitle } from "../useTitle";
import { cx, ui } from "../lib";
import { useApp } from "../state";

export default function Settings() {
  useTitle("Settings");
  const { theme, setTheme, showFaithTag, setShowFaithTag, self } = useApp();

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
            <p className={`mt-1 text-[14px] leading-5 ${ui.muted}`}>Show “{self.worldview}” on your profile. Other people choose for themselves.</p>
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
          <span className="block text-[14px] font-bold text-amber-950 dark:text-amber-100">Your strikes · {self.strikes} of 3</span>
          <span className="mt-0.5 block text-[13px] leading-5 text-amber-900/80 dark:text-amber-100/80">Only you can see this count. A third strike suspends the account pending investigation.</span>
        </Link>
        <SealProgress stats={self.sealStats} />
      </section>

      <section className={`border-t px-4 py-4 ${ui.line}`}>
        <h2 className="text-[16px] font-bold">Free tier</h2>
        <p className={`mt-1 text-[14px] leading-6 ${ui.muted}`}>Posts on the free tier stop at about 300 words. A quoted, attributed source does not count toward that limit.</p>
      </section>

      <section className={`border-t px-4 py-5 ${ui.line}`}>
        <h2 className="text-[16px] font-bold">About Discusr</h2>
        <p className={`mt-2 text-[14px] leading-6 ${ui.muted}`}>
          Discusr is a social platform for theological discussion and debate, owned by Michael E. Perry. It is open to every faith and to none. There is no statement of faith.
        </p>
        <p className={`mt-2 text-[14px] leading-6 ${ui.muted}`}>
          This is a front-end mockup. Posts, follows, and messages stay in your browser and are not sent to a server.
        </p>
        <Link to="/rules" className={`mt-3 inline-block text-[14px] font-semibold hover:underline ${ui.accent}`}>Read the community rules</Link>
      </section>
    </div>
  );
}
