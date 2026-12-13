import { useEffect, useRef, useState } from "react";
import { Link, Navigate, Outlet, Route, Routes, useLocation } from "react-router-dom";
import { BottomNav, ComposeFab, Drawer, RightRail, SideNav, Toasts } from "./components/Chrome";
import { Logo } from "./components/Logo";
import Bookmarks from "./pages/Bookmarks";
import Compose from "./pages/Compose";
import Conversation from "./pages/Conversation";
import Explore from "./pages/Explore";
import Home from "./pages/Home";
import Messages from "./pages/Messages";
import NotFound from "./pages/NotFound";
import Notifications from "./pages/Notifications";
import PostDetail from "./pages/PostDetail";
import Profile from "./pages/Profile";
import About from "./pages/About";
import Rules from "./pages/Rules";
import Pricing from "./pages/Pricing";
import Seal from "./pages/Seal";
import Settings from "./pages/Settings";
import Topic from "./pages/Topic";
import Appeals from "./pages/Appeals";
import Admin from "./pages/Admin";
import { Forgot, Login, Reset, Signup, Verify } from "./pages/Auth";
import { BusyLabel } from "./components/BusyLabel";
import { ui } from "./lib";
import { useApp } from "./state";

function RequireAuth() {
  const { self } = useApp();
  const location = useLocation();
  if (!self) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname)}`} replace />;
  return <Outlet />;
}

function RequireAdmin() {
  const { self } = useApp();
  if (!self) return <Navigate to="/login?next=/admin" replace />;
  if (!self.isAdmin) return <Navigate to="/" replace />;
  return <Admin />;
}

function ResendLink({ resendVerification, pushToast, refresh }) {
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  return (
    <button
      type="button"
      disabled={busy}
      aria-busy={busy}
      className={`font-semibold ${ui.accent} disabled:opacity-60`}
      onClick={async () => {
        if (busyRef.current) return;
        busyRef.current = true;
        setBusy(true);
        try {
          const data = await resendVerification();
          pushToast(data.devVerifyUrl ? "Verification link ready in the server log" : "Verification email sent");
          if (data.devVerifyUrl) pushToast("Open the link from your signup screen or the server log");
          await refresh();
        } catch (error) {
          pushToast(error.message);
        } finally {
          busyRef.current = false;
          setBusy(false);
        }
      }}
    >
      <BusyLabel busy={busy} idle="Resend the link" pending="Sending…" />
    </button>
  );
}

function AccountBanner() {
  const { self, resendVerification, pushToast, refresh } = useApp();
  if (!self) return null;
  if (self.status === "suspended") {
    return (
      <Link to="/appeals" className="block border-b border-amber-200 bg-amber-50 px-4 py-3 text-[14px] leading-5 text-amber-950 dark:border-amber-900/70 dark:bg-amber-950/40 dark:text-amber-100">
        <span className="font-bold">Account suspended pending investigation.</span> You can read and appeal. You can't post until the state changes.
      </Link>
    );
  }
  if (self.status === "restricted") {
    return (
      <p className={`border-b px-4 py-3 text-[14px] leading-5 ${ui.line}`}>
        <span className="font-bold">This account is restricted because of a cited violation.</span>
        {self.statusNote ? <span className="mt-1 block whitespace-pre-wrap break-words">{self.statusNote}</span> : null}
      </p>
    );
  }
  if (self.status === "deactivated") {
    return (
      <p className={`border-b px-4 py-3 text-[14px] leading-5 ${ui.line}`}>
        <span className="font-bold">This account is deactivated because of an egregious or habitual violation.</span>
        {self.statusNote ? <span className="mt-1 block whitespace-pre-wrap break-words">The violations are cited: {self.statusNote}</span> : null}
      </p>
    );
  }
  if (!self.emailVerified) {
    return (
      <p className={`border-b px-4 py-3 text-[14px] leading-5 ${ui.line} ${ui.muted}`}>
        Verify {self.email} when you can.{" "}
        <ResendLink resendVerification={resendVerification} pushToast={pushToast} refresh={refresh} />
      </p>
    );
  }
  return null;
}

function Shell() {
  const { pathname } = useLocation();
  const { self } = useApp();
  const guestHome = pathname === "/" && !self;
  const hideNav = pathname === "/compose";
  const ownScroll = pathname === "/compose" || /^\/messages\/.+/.test(pathname);
  const hideFab = guestHome || ownScroll || pathname.startsWith("/post/") || pathname === "/seal" || pathname === "/pricing" || pathname === "/rules" || pathname === "/about";

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  if (guestHome) {
    return (
      <div className={`min-h-screen ${ui.canvas}`}>
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded-full focus:bg-white focus:px-3 focus:py-2">
          Skip to content
        </a>
        <main id="main">
          <Outlet />
        </main>
        <Toasts />
      </div>
    );
  }

  return (
    <div className={`min-h-screen ${ui.canvas}`}>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded-full focus:bg-white focus:px-3 focus:py-2">
        Skip to content
      </a>
      <div className="mx-auto flex w-full max-w-[1265px] items-start justify-center">
        <SideNav />
        <main id="main" className={`w-full min-w-0 max-w-[600px] border-x ${ui.line} ${ownScroll ? "" : "pb-[4.75rem] md:pb-0"}`}>
          <AccountBanner />
          <Outlet />
        </main>
        <RightRail />
      </div>
      {!hideNav && <BottomNav />}
      {!hideFab && <ComposeFab />}
      <Drawer />
      <Toasts />
    </div>
  );
}

function Splash() {
  return (
    <div className={`grid min-h-screen place-items-center ${ui.canvas}`}>
      <Logo />
    </div>
  );
}

export default function App() {
  const { ready } = useApp();
  if (!ready) return <Splash />;
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/signup" element={<Signup />} />
      <Route path="/forgot" element={<Forgot />} />
      <Route path="/reset" element={<Reset />} />
      <Route path="/verify" element={<Verify />} />
      <Route element={<Shell />}>
        <Route index element={<Home />} />
        <Route path="post/:id" element={<PostDetail />} />
        <Route path="compose" element={<Compose />} />
        <Route path="explore" element={<Explore />} />
        <Route path="topic/:slug" element={<Topic />} />
        <Route path="profile/:handle" element={<Profile />} />
        <Route path="about" element={<About />} />
        <Route path="rules" element={<Rules />} />
        <Route path="pricing" element={<Pricing />} />
        <Route path="seal" element={<Seal />} />
        <Route element={<RequireAuth />}>
          <Route path="notifications" element={<Notifications />} />
          <Route path="messages" element={<Messages />} />
          <Route path="messages/:id" element={<Conversation />} />
          <Route path="bookmarks" element={<Bookmarks />} />
          <Route path="settings" element={<Settings />} />
          <Route path="appeals" element={<Appeals />} />
        </Route>
        <Route path="admin" element={<RequireAdmin />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
