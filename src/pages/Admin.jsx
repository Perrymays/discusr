import { useEffect, useState } from "react";
import { api } from "../api";
import { BusyLabel } from "../components/BusyLabel";
import { InnerHeader } from "../components/Chrome";
import { ui } from "../lib";
import { useTitle } from "../useTitle";

const STATUSES = [
  ["suspended", "Suspended"],
  ["reinstated", "Reinstated"],
  ["restricted", "Restricted"],
  ["deactivated", "Deactivated"],
  ["active", "Active"],
];

export default function Admin() {
  useTitle("Suspension review");
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [status, setStatus] = useState("reinstated");
  const [busy, setBusy] = useState("");

  const load = () => api("/api/admin/overview").then(setData).catch((err) => setError(err.message));
  useEffect(() => { load(); }, []);

  const needsCitation = status === "restricted" || status === "deactivated";

  const save = async (userId) => {
    const citation = note.trim();
    if (needsCitation && !citation) {
      setError("Enter the cited violation. Restricted and deactivated outcomes require it.");
      return;
    }
    setBusy(userId);
    setError("");
    try {
      await api(`/api/admin/users/${userId}/status`, { method: "POST", body: { status, note: citation } });
      setNote("");
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy("");
    }
  };

  return (
    <div>
      <InnerHeader title="Suspension review" />
      <div className="px-4 py-4">
        <p className={`text-[15px] leading-6 ${ui.muted}`}>
          This is an operations view for investigating suspensions. Discusr has no human moderator, and this page is not a moderator role. A suspension is pending investigation. It ends in Reinstated (no violation found), Restricted (violation found and cited), or Deactivated (egregious or habitual violations, cited). Restricted and deactivated require the cited violation. Reinstated needs no citation. The button records the outcome you choose.
        </p>
        {error && <p className="mt-3 text-[14px] text-[#9f1239]">{error}</p>}
        <label className="mt-4 grid gap-1 text-[14px] font-semibold">
          Outcome to apply
          <select value={status} onChange={(event) => setStatus(event.target.value)} className={`rounded-xl border bg-transparent px-3 py-2.5 ${ui.line}`}>
            {STATUSES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
        <label className="mt-3 grid gap-1 text-[14px] font-semibold">
          {needsCitation ? "Cited violation" : "Note"}
          <textarea
            value={note}
            onChange={(event) => setNote(event.target.value)}
            required={needsCitation}
            rows={3}
            placeholder={needsCitation ? "Cite the violation. This is shown to the account holder." : status === "reinstated" ? "Optional. Reinstated needs no citation." : "Optional"}
            className={`resize-none rounded-xl border bg-transparent px-3 py-2.5 text-[15px] outline-none focus:border-[#0f6e6b] ${ui.line}`}
          />
        </label>
        <p className={`mt-1 text-[13px] leading-5 ${ui.muted}`}>
          {needsCitation
            ? "Required. The account holder sees this citation."
            : status === "reinstated"
              ? "Reinstated needs no citation."
              : "Optional."}
        </p>
        <h2 className="mt-6 text-[16px] font-bold">Accounts</h2>
        <ul className="mt-2 space-y-3">
          {(data?.users || []).map((user) => {
            const strikes = (data.strikes || []).filter((strike) => strike.userId === user.id);
            return (
              <li key={user.id} className={`rounded-2xl border px-3.5 py-3 ${ui.line}`}>
                <p className="text-[15px] font-bold">{user.name} <span className={`font-medium ${ui.muted}`}>@{user.handle}</span></p>
                <p className={`text-[13px] ${ui.muted}`}>{user.email} · {user.status}</p>
                {user.statusNote && (
                  <p className="mt-1 whitespace-pre-wrap break-words text-[13px] leading-5">
                    {(user.status === "restricted" || user.status === "deactivated") ? `Cited violation: ${user.statusNote}` : user.statusNote}
                  </p>
                )}
                {strikes.map((strike) => (
                  <p key={strike.id} className="mt-2 whitespace-pre-wrap break-words rounded-xl bg-[#f7f9f9] px-3 py-2 text-[13px] leading-5 dark:bg-[#16181c]">
                    <span className="font-semibold">{strike.resolvedAt ? "Resolved" : "Open"} · {strike.source}.</span> {strike.reason}
                    <span className="mt-1 block">{strike.offendingText}</span>
                  </p>
                ))}
                <button type="button" disabled={busy === user.id} aria-busy={busy === user.id} onClick={() => save(user.id)} className={`mt-3 rounded-full px-4 py-1.5 text-[14px] font-bold ${ui.accentBg} disabled:opacity-40`}>
                  <BusyLabel busy={busy === user.id} idle={`Set ${status}`} pending="Saving…" />
                </button>
              </li>
            );
          })}
        </ul>
        <h2 className="mt-6 text-[16px] font-bold">Profile photos</h2>
        <ul className="mt-2 space-y-2">
          {(data?.photoReviews || []).map((photo) => (
            <li key={photo.id} className={`rounded-2xl border px-3.5 py-3 text-[14px] leading-5 ${ui.line}`}>
              <span className="font-semibold">{photo.status}</span>
              {photo.reason ? ` · ${photo.reason}` : ""}
              {photo.detail ? <span className={`mt-1 block ${ui.muted}`}>{photo.detail}</span> : null}
            </li>
          ))}
          {!data?.photoReviews?.length && <li className={ui.muted}>No photo decisions yet.</li>}
        </ul>
        <h2 className="mt-6 text-[16px] font-bold">Appeals</h2>
        <ul className="mt-2 space-y-2">
          {(data?.appeals || []).map((appeal) => (
            <li key={appeal.id} className={`rounded-2xl border px-3.5 py-3 text-[14px] leading-5 ${ui.line}`}>
              <span className="font-semibold">{appeal.status}</span> · {appeal.body}
            </li>
          ))}
          {!data?.appeals?.length && <li className={ui.muted}>No appeals yet.</li>}
        </ul>
      </div>
    </div>
  );
}
