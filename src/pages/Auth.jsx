import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { BusyLabel } from "../components/BusyLabel";
import { Logo } from "../components/Logo";
import { WORLDVIEWS } from "../data";
import { ui } from "../lib";
import { useApp } from "../state";
import { useTitle } from "../useTitle";

const inputClass = `w-full rounded-xl border bg-transparent px-3 py-3 text-[16px] outline-none focus:border-[#0f6e6b] ${ui.line}`;

function AuthFrame({ title, lede, children }) {
  return (
    <div className={`min-h-screen ${ui.canvas}`}>
      <div className="mx-auto flex min-h-screen w-full max-w-[420px] flex-col px-6 py-8">
        <Link to="/" aria-label="Discusr home" className="self-start"><Logo /></Link>
        <h1 className="mt-8 font-display text-[32px] font-semibold leading-none tracking-[-0.03em]">{title}</h1>
        {lede && <p className={`mt-3 text-[15px] leading-6 ${ui.muted}`}>{lede}</p>}
        <div className="mt-6">{children}</div>
      </div>
    </div>
  );
}

function ErrorNote({ children }) {
  if (!children) return null;
  return <p className="rounded-xl bg-[#fff1f2] px-3 py-2 text-[14px] leading-5 text-[#9f1239] dark:bg-[#3f1218] dark:text-[#fecdd3]">{children}</p>;
}

export function Login() {
  useTitle("Log in");
  const { login } = useApp();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const next = safeNext(params.get("next"));

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await login(email, password);
      navigate(next);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthFrame title="Log in" lede="Open to every faith and to none. There is no statement of faith.">
      <form onSubmit={submit} className="grid gap-3">
        <ErrorNote>{error}</ErrorNote>
        <label className="grid gap-1 text-[14px] font-semibold">
          Email
          <input type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} className={inputClass} />
        </label>
        <label className="grid gap-1 text-[14px] font-semibold">
          Password
          <input type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} className={inputClass} />
        </label>
        <button type="submit" disabled={busy} aria-busy={busy} className={`mt-2 rounded-full py-3 text-[15px] font-bold ${ui.accentBg} disabled:opacity-50`}>
          <BusyLabel busy={busy} idle="Log in" pending="Logging in…" />
        </button>
      </form>
      <p className={`mt-4 text-[14px] ${ui.muted}`}>
        <Link to="/forgot" className={`font-semibold ${ui.accent}`}>Forgot password</Link>
      </p>
      <p className={`mt-2 text-[14px] ${ui.muted}`}>
        New here? <Link to="/signup" className={`font-semibold ${ui.accent}`}>Create an account</Link>
      </p>
      {import.meta.env.DEV && (
        <p className={`mt-6 text-[13px] leading-5 ${ui.muted}`}>
          Local sample: elenavoss@discusr.example · discusr-demo
        </p>
      )}
    </AuthFrame>
  );
}

export function Signup() {
  useTitle("Sign up");
  const { signup } = useApp();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: "", handle: "", email: "", password: "", worldview: "", ageConfirmed: false });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [verifyUrl, setVerifyUrl] = useState("");
  const set = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const data = await signup(form);
      if (data.devVerifyUrl) setVerifyUrl(data.devVerifyUrl);
      else navigate("/");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (verifyUrl) {
    return (
      <AuthFrame title="Check your email" lede="We sent a verification link. You can keep using Discusr while it waits.">
        <p className={`text-[14px] leading-6 ${ui.muted}`}>
          No email provider is configured on this machine, so the link is here too.
        </p>
        <p className="mt-3 break-all text-[14px]"><a className={ui.accent} href={verifyUrl}>{verifyUrl}</a></p>
        <Link to="/" className={`mt-6 inline-block rounded-full px-4 py-2 text-[15px] font-bold ${ui.accentBg}`}>Continue</Link>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame title="Create your account" lede="Christians, Jews, Muslims, Hindus, Buddhists, Sikhs, Taoists, agnostics, atheists, and everyone else.">
      <aside className={`mb-5 rounded-2xl border-l-4 border-[#0f6e6b] px-4 py-3.5 ${ui.soft}`}>
        <p className="text-[15px] leading-6">
          A place where theology can be discussed without the noise of current events, sports, news and entertainment. We exist for the sole purpose of discussing and sharing one's faith.
        </p>
        <Link to="/about" className={`mt-2 inline-block text-[14px] font-semibold hover:underline ${ui.accent}`}>Learn more</Link>
      </aside>
      <form onSubmit={submit} className="grid gap-3">
        <ErrorNote>{error}</ErrorNote>
        <label className="grid gap-1 text-[14px] font-semibold">
          Name
          <input required value={form.name} onChange={set("name")} autoComplete="name" className={inputClass} />
        </label>
        <label className="grid gap-1 text-[14px] font-semibold">
          Handle
          <input required value={form.handle} onChange={set("handle")} autoCapitalize="none" autoCorrect="off" placeholder="yourname" className={inputClass} />
        </label>
        <label className="grid gap-1 text-[14px] font-semibold">
          Email
          <input type="email" required value={form.email} onChange={set("email")} autoComplete="email" className={inputClass} />
        </label>
        <label className="grid gap-1 text-[14px] font-semibold">
          Password
          <input type="password" required minLength={8} value={form.password} onChange={set("password")} autoComplete="new-password" className={inputClass} />
        </label>
        <label className="grid gap-1 text-[14px] font-semibold">
          Faith tag, if you want one
          <select value={form.worldview} onChange={set("worldview")} className={inputClass}>
            <option value="">Prefer not to say</option>
            {WORLDVIEWS.map((option) => <option key={option}>{option}</option>)}
          </select>
        </label>
        <div className="flex items-start gap-3 pt-1">
          <input
            id="age-confirm"
            type="checkbox"
            required
            checked={form.ageConfirmed}
            onChange={(event) => setForm((current) => ({ ...current, ageConfirmed: event.target.checked }))}
            className="mt-0.5 h-5 w-5 shrink-0 accent-[#0f6e6b]"
          />
          <label htmlFor="age-confirm" className="text-[14px] leading-5">
            I am at least 16 years old and agree to the Community <Link to="/rules" className={`font-semibold underline ${ui.accent}`}>Rules</Link>
          </label>
        </div>
        <button type="submit" disabled={busy || !form.ageConfirmed} aria-busy={busy} className={`mt-2 rounded-full py-3 text-[15px] font-bold ${ui.accentBg} disabled:opacity-50`}>
          <BusyLabel busy={busy} idle="Sign up" pending="Signing up…" />
        </button>
      </form>
      <p className={`mt-4 text-[14px] ${ui.muted}`}>
        Already here? <Link to="/login" className={`font-semibold ${ui.accent}`}>Log in</Link>
      </p>
    </AuthFrame>
  );
}

export function Forgot() {
  useTitle("Reset password");
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [resetUrl, setResetUrl] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const data = await api("/api/auth/forgot", { method: "POST", body: { email } });
      setSent(true);
      if (data.devResetUrl) setResetUrl(data.devResetUrl);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthFrame title="Reset password" lede="If an account uses that email, we'll send a link.">
      {sent ? (
        <div>
          <p className="text-[15px] leading-6">Check your inbox. The link expires in one hour.</p>
          {resetUrl && (
            <p className="mt-3 break-all text-[14px]">
              <span className={ui.muted}>Local link: </span>
              <a className={ui.accent} href={resetUrl}>{resetUrl}</a>
            </p>
          )}
          <Link to="/login" className={`mt-6 inline-block font-semibold ${ui.accent}`}>Back to log in</Link>
        </div>
      ) : (
        <form onSubmit={submit} className="grid gap-3">
          <ErrorNote>{error}</ErrorNote>
          <label className="grid gap-1 text-[14px] font-semibold">
            Email
            <input type="email" required value={email} onChange={(event) => setEmail(event.target.value)} className={inputClass} />
          </label>
          <button type="submit" disabled={busy} aria-busy={busy} className={`rounded-full py-3 text-[15px] font-bold ${ui.accentBg} disabled:opacity-50`}>
            <BusyLabel busy={busy} idle="Send reset link" pending="Sending…" />
          </button>
        </form>
      )}
    </AuthFrame>
  );
}

export function Reset() {
  useTitle("Choose a new password");
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/api/auth/reset", { method: "POST", body: { token: params.get("token") || "", password } });
      navigate("/");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthFrame title="Choose a new password">
      <form onSubmit={submit} className="grid gap-3">
        <ErrorNote>{error}</ErrorNote>
        <label className="grid gap-1 text-[14px] font-semibold">
          New password
          <input type="password" required minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" className={inputClass} />
        </label>
        <button type="submit" disabled={busy} aria-busy={busy} className={`rounded-full py-3 text-[15px] font-bold ${ui.accentBg} disabled:opacity-50`}>
          <BusyLabel busy={busy} idle="Save password" pending="Saving…" />
        </button>
      </form>
    </AuthFrame>
  );
}

export function Verify() {
  useTitle("Verify email");
  const [params] = useSearchParams();
  const [message, setMessage] = useState("Verifying your email…");
  const [done, setDone] = useState(false);
  const token = params.get("token") || "";

  useEffect(() => {
    let cancel = false;
    api("/api/auth/verify", { method: "POST", body: { token } })
      .then(() => {
        if (cancel) return;
        setMessage("Your email is verified.");
        setDone(true);
      })
      .catch((error) => {
        if (!cancel) setMessage(error.message);
      });
    return () => {
      cancel = true;
    };
  }, [token]);

  return (
    <AuthFrame title="Email verification" lede={message}>
      <Link to={done ? "/" : "/login"} className={`inline-block rounded-full px-4 py-2 text-[15px] font-bold ${ui.accentBg}`}>
        {done ? "Continue" : "Log in"}
      </Link>
    </AuthFrame>
  );
}

function safeNext(value) {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return "/";
  return value;
}
