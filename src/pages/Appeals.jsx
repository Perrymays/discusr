import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { BusyLabel } from "../components/BusyLabel";
import { InnerHeader } from "../components/Chrome";
import { ui } from "../lib";
import { useApp } from "../state";
import { useTitle } from "../useTitle";

export default function Appeals() {
  useTitle("Appeals");
  const { self, pushToast, refresh } = useApp();
  const [data, setData] = useState(null);
  const [body, setBody] = useState("");
  const [strikeId, setStrikeId] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = () => api("/api/appeals").then(setData).catch((err) => setError(err.message));
  useEffect(() => { load(); }, []);

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/api/appeals", { method: "POST", body: { body, strikeId: strikeId || null } });
      setBody("");
      await load();
      await refresh();
      pushToast("Appeal received");
    } catch (err) {
      setError(err.message);
      if (err.body?.code) await refresh();
      await load();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <InnerHeader title="Appeals" />
      <div className="px-4 py-4">
        <p className={`text-[15px] leading-6 ${ui.muted}`}>
          If you think the AI got it wrong, say so here. Appeals are saved. How they are reviewed, and the deadlines, are still to be defined. Discusr has no human moderator. Sending an appeal does not by itself remove a strike or a suspension.
        </p>
        {self?.status === "suspended" && (
          <p className="mt-3 rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-[14px] leading-5 text-amber-950 dark:border-amber-900/70 dark:bg-amber-950/40 dark:text-amber-100">
            Your account is suspended pending investigation. You can read, and you can appeal. You can't post until the account state changes.
          </p>
        )}
        <h2 className="mt-6 text-[16px] font-bold">Strikes</h2>
        {!data?.strikes?.length && <p className={`mt-2 text-[14px] ${ui.muted}`}>No strikes on this account.</p>}
        <ul className="mt-2 space-y-2">
          {(data?.strikes || []).map((strike) => (
            <li key={strike.id} className={`rounded-2xl border px-3.5 py-3 ${ui.line}`}>
              <p className="text-[14px] font-semibold">
                {strike.source} · {new Date(strike.createdAt).toLocaleString()}
                {strike.resolvedAt ? " · resolved" : ""}
              </p>
              <p className={`mt-1 text-[14px] leading-5 ${ui.muted}`}>{strike.reason}</p>
              <p className="mt-2 whitespace-pre-wrap break-words rounded-xl bg-[#f7f9f9] px-3 py-2 text-[14px] dark:bg-[#16181c]">{strike.offendingText}</p>
            </li>
          ))}
        </ul>
        <h2 className="mt-6 text-[16px] font-bold">Submit an appeal</h2>
        <form onSubmit={submit} className="mt-3 grid gap-3">
          {error && <p className="text-[14px] text-[#9f1239]">{error}</p>}
          <label className="grid gap-1 text-[14px] font-semibold">
            Which strike, if you have one in mind
            <select value={strikeId} onChange={(event) => setStrikeId(event.target.value)} className={`rounded-xl border bg-transparent px-3 py-2.5 ${ui.line}`}>
              <option value="">The suspension or the latest decision</option>
              {(data?.strikes || []).map((strike) => (
                <option key={strike.id} value={strike.id}>{strike.source} · {strike.offendingText.slice(0, 48)}</option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-[14px] font-semibold">
            What should be reconsidered
            <textarea value={body} onChange={(event) => setBody(event.target.value)} rows={5} className={`resize-none rounded-xl border bg-transparent px-3 py-2.5 text-[15px] outline-none focus:border-[#0f6e6b] ${ui.line}`} />
          </label>
          <button type="submit" disabled={busy || body.trim().length < 10} aria-busy={busy} className={`rounded-full py-2.5 text-[15px] font-bold ${ui.accentBg} disabled:opacity-40`}>
            <BusyLabel busy={busy} idle="Submit appeal" pending="Submitting…" />
          </button>
        </form>
        {!!data?.appeals?.length && (
          <>
            <h2 className="mt-6 text-[16px] font-bold">Appeals you've sent</h2>
            <ul className="mt-2 space-y-2">
              {data.appeals.map((appeal) => (
                <li key={appeal.id} className={`rounded-2xl border px-3.5 py-3 ${ui.line}`}>
                  <p className="text-[13px] font-semibold uppercase tracking-wide text-[#0f6e6b]">{appeal.status}</p>
                  <p className="mt-1 whitespace-pre-wrap text-[14px] leading-5">{appeal.body}</p>
                </li>
              ))}
            </ul>
          </>
        )}
        <Link to="/rules#appeals" className={`mt-6 inline-block text-[14px] font-semibold ${ui.accent}`}>Read the appeals rule</Link>
      </div>
    </div>
  );
}
