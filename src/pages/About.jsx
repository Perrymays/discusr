import { Link } from "react-router-dom";
import { InnerHeader } from "../components/Chrome";
import { ui } from "../lib";
import { useTitle } from "../useTitle";

export default function About() {
  useTitle("About Discusr");

  return (
    <div>
      <InnerHeader title="About Discusr" />
      <article className="px-4 py-5 pb-10">
        <h2 className="font-display text-[28px] font-semibold leading-none tracking-[-0.03em]">About Discusr</h2>
        <p className="mt-4 text-[15.5px] leading-7">
          Discusr is a place where theology can be discussed without the noise of current events, sports, news, entertainment, and everything else that crowds the rest of the internet. We exist for the sole purpose of discussing and sharing one's faith.
        </p>
        <p className="mt-3 text-[15.5px] leading-7">
          Every belief is welcome here, and so is honest doubt. Whether you're a lifelong believer, still searching, or questioning it all, you'll find people ready to talk about what matters most. Disagree as deeply as you like, as long as you do it with clean language and respect for the person on the other side.
        </p>
        <p className={`mt-5 rounded-2xl px-4 py-4 text-[16px] font-semibold leading-7 ${ui.soft}`}>
          No distractions and no trends, just serious conversations about faith.
        </p>
        <p className="mt-5 text-[15.5px] leading-7">
          <Link to="/rules" className={`font-semibold hover:underline ${ui.accent}`}>Community Rules</Link>
          <span className={`px-2 ${ui.muted}`} aria-hidden="true">·</span>
          <Link to="/pricing" className={`font-semibold hover:underline ${ui.accent}`}>Pricing</Link>
        </p>
      </article>
    </div>
  );
}
