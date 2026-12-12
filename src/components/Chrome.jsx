import { useEffect } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  Bell,
  Bookmark,
  Home,
  Mail,
  PenLine,
  CircleDollarSign,
  Info,
  ScrollText,
  Search,
  Settings,
  UserRound,
  X,
} from "lucide-react";
import { topics, traditionLabel } from "../data";
import { cx, ui } from "../lib";
import { useApp } from "../state";
import { Avatar } from "./Avatar";
import { FollowButton } from "./FollowButton";
import { Logo } from "./Logo";
import { SealMark, UserSeal } from "./Seal";

const mainNav = [
  { to: "/", label: "Home", icon: Home, end: true },
  { to: "/explore", label: "Explore", icon: Search },
  { to: "/notifications", label: "Notifications", icon: Bell, badge: "notes" },
  { to: "/messages", label: "Messages", icon: Mail, badge: "mail" },
  { to: "/bookmarks", label: "Bookmarks", icon: Bookmark },
  { to: "/profile", label: "Profile", icon: UserRound, profile: true },
  { to: "/seal", label: "The Seal", icon: SealMark },
  { to: "/about", label: "About", icon: Info },
  { to: "/rules", label: "Rules", icon: ScrollText },
  { to: "/pricing", label: "Pricing", icon: CircleDollarSign },
  { to: "/settings", label: "Settings", icon: Settings },
];

function badgeCount(item, app) {
  if (item.badge === "notes") return app.unreadNotes;
  if (item.badge === "mail") return app.unreadMessages;
  return 0;
}

export function SideNav() {
  const app = useApp();
  return (
    <aside className="sticky top-0 hidden h-screen shrink-0 md:flex md:w-[76px] xl:w-[250px]">
      <div className="flex h-full w-full flex-col overflow-y-auto px-2 py-2">
        <Link to="/" aria-label="Discusr home" className="mb-1 flex items-center justify-center rounded-full p-2 xl:justify-start xl:px-3">
          <Logo word={false} markClassName="h-8 w-8 xl:hidden" />
          <Logo className="hidden xl:inline-flex" />
        </Link>
        <nav aria-label="Primary" className="flex flex-col gap-0.5">
          {mainNav.map((item) => {
            const to = item.profile ? (app.self ? `/profile/${app.self.handle}` : "/login") : item.to;
            const count = badgeCount(item, app);
            return (
              <NavLink
                key={item.label}
                to={to}
                end={item.end || item.profile}
                className={({ isActive }) => cx(
                  "flex items-center justify-center gap-4 rounded-full px-3 py-3 text-[18px] xl:justify-start",
                  ui.hover,
                  isActive && "font-bold",
                )}
              >
                {({ isActive }) => (
                  <>
                    <span className="relative">
                      <item.icon className="h-[26px] w-[26px]" strokeWidth={isActive ? 2.6 : 2} />
                      {count > 0 && (
                        <span className="absolute -right-1.5 -top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-[#0f6e6b] px-1 text-[11px] font-bold text-white xl:hidden">
                          {count}
                        </span>
                      )}
                    </span>
                    <span className="hidden flex-1 xl:block">{item.label}</span>
                    {count > 0 && (
                      <span className="hidden h-[18px] min-w-[18px] place-items-center rounded-full bg-[#0f6e6b] px-1 text-[11px] font-bold text-white xl:grid">
                        {count}
                      </span>
                    )}
                  </>
                )}
              </NavLink>
            );
          })}
        </nav>
        <Link to="/compose" className={`mx-auto mt-4 grid h-12 w-12 place-items-center rounded-full font-bold xl:h-auto xl:w-[92%] xl:py-3 ${ui.accentBg}`}>
          <PenLine className="h-5 w-5 xl:hidden" />
          <span className="hidden xl:inline">Post</span>
        </Link>
        {app.self ? (
          <Link to={`/profile/${app.self.handle}`} className={`mt-auto mb-2 flex items-center gap-3 rounded-full p-2 xl:p-3 ${ui.hover}`}>
            <Avatar user={app.self} size={40} />
            <span className="hidden min-w-0 xl:block">
              <span className="block truncate text-[15px] font-bold">{app.self.name}</span>
              <span className={`block truncate text-[14px] ${ui.muted}`}>@{app.self.handle}</span>
            </span>
          </Link>
        ) : (
          <Link to="/login" className={`mt-auto mb-2 flex items-center gap-3 rounded-full p-2 xl:p-3 ${ui.hover}`}>
            <span className="grid h-10 w-10 place-items-center rounded-full bg-[#0f6e6b] text-[13px] font-bold text-white">In</span>
            <span className="hidden text-[15px] font-bold xl:block">Log in</span>
          </Link>
        )}
      </div>
    </aside>
  );
}

const mobileNav = [
  { to: "/", label: "Home", icon: Home, end: true },
  { to: "/explore", label: "Explore", icon: Search },
  { to: "/notifications", label: "Notifications", icon: Bell, badge: "notes" },
  { to: "/messages", label: "Messages", icon: Mail, badge: "mail" },
];

export function BottomNav() {
  const app = useApp();
  return (
    <nav aria-label="Primary" className={`fixed inset-x-0 bottom-0 z-40 border-t pb-[env(safe-area-inset-bottom)] md:hidden ${ui.line} bg-white/95 backdrop-blur-md dark:bg-black/95`}>
      <div className="mx-auto flex max-w-[600px] items-stretch justify-around">
        {mobileNav.map((item) => {
          const count = badgeCount(item, app);
          return (
            <NavLink
              key={item.label}
              to={item.to}
              end={item.end}
              className={({ isActive }) => cx("relative flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px]", isActive ? "font-semibold" : ui.muted)}
            >
              {({ isActive }) => (
                <>
                  <span className="relative">
                    <item.icon className="h-6 w-6" strokeWidth={isActive ? 2.6 : 2} />
                    {count > 0 && (
                      <span className="absolute -right-2 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-[#0f6e6b] px-1 text-[10px] font-bold text-white">
                        {count}
                      </span>
                    )}
                  </span>
                  {item.label}
                </>
              )}
            </NavLink>
          );
        })}
      </div>
    </nav>
  );
}

export function ComposeFab() {
  return (
    <Link
      to="/compose"
      aria-label="New post"
      className={`fixed bottom-[4.75rem] right-4 z-40 grid h-14 w-14 place-items-center rounded-full shadow-[0_8px_24px_rgba(15,110,107,0.35)] md:hidden ${ui.accentBg}`}
    >
      <PenLine className="h-6 w-6" />
    </Link>
  );
}

export function RightRail() {
  const location = useLocation();
  const navigate = useNavigate();
  const { users } = useApp();
  const suggestions = users.filter((user) => user.listed !== false && !user.isSelf && !user.followedByMe).slice(0, 3);
  const onExplore = location.pathname === "/explore";

  return (
    <aside className="sticky top-0 hidden h-screen w-[340px] shrink-0 overflow-y-auto px-6 py-3 xl:block">
      {!onExplore && (
        <form
          role="search"
          className="sticky top-0 z-10 bg-white pb-3 pt-1 dark:bg-black"
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            const q = String(data.get("q") || "").trim();
            navigate(q ? `/explore?q=${encodeURIComponent(q)}` : "/explore");
          }}
        >
          <label className="relative block">
            <span className="sr-only">Search Discusr</span>
            <Search className={`absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 ${ui.muted}`} />
            <input
              name="q"
              placeholder="Search Discusr"
              className={`w-full rounded-full py-3 pl-11 pr-4 text-[15px] outline-none ring-[#0f6e6b] placeholder:text-[#536471] focus:ring-2 ${ui.soft}`}
            />
          </label>
        </form>
      )}

      <section className={`mt-3 overflow-hidden rounded-2xl ${ui.soft}`}>
        <div className="flex items-center justify-between px-4 pt-3">
          <h2 className="text-[18px] font-extrabold">Debate topics</h2>
          <Link to="/explore" className={`text-[13px] font-medium ${ui.accent}`}>See all</Link>
        </div>
        <div className="pb-2">
          {topics.slice(0, 5).map((topic) => (
            <Link key={topic.slug} to={`/topic/${topic.slug}`} className={`block px-4 py-3 ${ui.hover}`}>
              <p className={`text-[12px] font-medium ${ui.accent}`}>{traditionLabel(topic.tradition)}</p>
              <p className="text-[15px] font-bold leading-5">{topic.title}</p>
              <p className={`mt-0.5 line-clamp-3 text-[13px] leading-5 ${ui.muted}`}>{topic.question}</p>
            </Link>
          ))}
        </div>
      </section>

      <section className={`mt-4 overflow-hidden rounded-2xl ${ui.soft}`}>
        <h2 className="px-4 pt-3 text-[18px] font-extrabold">Who to follow</h2>
        <div className="pb-2">
          {suggestions.map((user) => (
            <div key={user.id} className="flex items-center gap-3 px-4 py-3">
              <Link to={`/profile/${user.handle}`} aria-label={user.name}><Avatar user={user} size={40} /></Link>
              <div className="min-w-0 flex-1">
                <span className="flex min-w-0 items-center gap-1">
                  <Link to={`/profile/${user.handle}`} className="truncate text-[15px] font-bold hover:underline">{user.name}</Link>
                  <UserSeal user={user} />
                </span>
                <p className={`truncate text-[13px] ${ui.muted}`}>@{user.handle}</p>
                <p className={`text-[13px] leading-4 ${ui.muted}`}>{user.worldview}</p>
              </div>
              <FollowButton user={user} />
            </div>
          ))}
        </div>
      </section>

      <footer className={`mt-4 space-y-1 px-2 pb-6 text-[13px] ${ui.muted}`}>
        <nav className="flex flex-wrap gap-x-3 gap-y-1">
          <Link to="/seal" className="hover:underline">The Seal</Link>
          <Link to="/about" className="hover:underline">About</Link>
          <Link to="/rules" className="hover:underline">Rules</Link>
          <Link to="/pricing" className="hover:underline">Pricing</Link>
          <Link to="/rules#clean-language" className="hover:underline">Strikes</Link>
          <Link to="/rules#appeals" className="hover:underline">Appeals</Link>
          <Link to="/settings" className="hover:underline">Settings</Link>
        </nav>
        <p>© 2026 Discusr</p>
        <p>A project of Michael E. Perry</p>
      </footer>
    </aside>
  );
}

export function Drawer() {
  const { drawerOpen, setDrawerOpen, self, theme, setTheme, logout } = useApp();
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname, setDrawerOpen]);

  useEffect(() => {
    if (!drawerOpen) return undefined;
    const onKey = (event) => {
      if (event.key === "Escape") setDrawerOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [drawerOpen, setDrawerOpen]);

  if (!drawerOpen || !self) return null;

  const links = [
    { to: `/profile/${self.handle}`, label: "Profile", icon: UserRound },
    { to: "/bookmarks", label: "Bookmarks", icon: Bookmark },
    { to: "/seal", label: "The Seal", icon: SealMark },
    { to: "/about", label: "About", icon: Info },
    { to: "/rules", label: "Rules", icon: ScrollText },
    { to: "/pricing", label: "Pricing", icon: CircleDollarSign },
    { to: "/settings", label: "Settings", icon: Settings },
  ];

  return (
    <div className="fixed inset-0 z-50 md:hidden">
      <button type="button" aria-label="Close menu" className="absolute inset-0 bg-black/40" onClick={() => setDrawerOpen(false)} />
      <div className="absolute inset-y-0 left-0 flex w-[82%] max-w-[320px] flex-col bg-white shadow-2xl dark:bg-black">
        <div className="flex items-center justify-between px-4 pt-4">
          <Logo />
          <button type="button" aria-label="Close menu" onClick={() => setDrawerOpen(false)} className={`grid h-9 w-9 place-items-center rounded-full ${ui.hover}`}>
            <X className="h-5 w-5" />
          </button>
        </div>
        <Link to={`/profile/${self.handle}`} className="mx-3 mt-4 flex items-center gap-3 rounded-2xl p-2">
          <Avatar user={self} size={48} />
          <span>
            <span className="block font-bold">{self.name}</span>
            <span className={`block text-[14px] ${ui.muted}`}>@{self.handle}</span>
          </span>
        </Link>
        <p className={`px-5 text-[13px] ${ui.muted}`}>
          <span className="font-semibold text-[#0f1419] dark:text-white">{self.followingCount.toLocaleString("en-US")}</span> Following
          <span className="px-2">·</span>
          <span className="font-semibold text-[#0f1419] dark:text-white">{self.followers.toLocaleString("en-US")}</span> Followers
        </p>
        <nav className="mt-3 flex flex-col px-2" aria-label="Account">
          {links.map((item) => (
            <Link key={item.label} to={item.to} className={`flex items-center gap-4 rounded-full px-3 py-3 text-[18px] font-semibold ${ui.hover}`}>
              <item.icon className="h-6 w-6" />
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="mt-4 px-5">
          <p className={`mb-2 text-[13px] font-semibold ${ui.muted}`}>Appearance</p>
          <div className={`grid grid-cols-3 gap-1 rounded-full p-1 ${ui.soft}`}>
            {["light", "dark", "system"].map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => setTheme(option)}
                className={cx("rounded-full py-1.5 text-[13px] font-semibold capitalize", theme === option ? "bg-white shadow-sm dark:bg-black" : ui.muted)}
              >
                {option}
              </button>
            ))}
          </div>
        </div>
        <button
          type="button"
          onClick={async () => {
            await logout();
            navigate("/login");
          }}
          className={`mx-3 mt-4 rounded-full px-3 py-3 text-left text-[16px] font-semibold ${ui.hover}`}
        >
          Log out
        </button>
        <p className={`mt-auto px-5 pb-6 text-[13px] leading-5 ${ui.muted}`}>
          Discusr is a project of Michael E. Perry. Open to every faith and to none.
        </p>
      </div>
    </div>
  );
}

export function Toasts() {
  const { toasts } = useApp();
  if (!toasts.length) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex flex-col items-center gap-2 px-4 md:bottom-8">
      {toasts.map((toast) => (
        <div key={toast.id} role="status" className="rounded-full bg-[#0f1419] px-4 py-2 text-[14px] font-medium text-white shadow-lg dark:bg-[#e7e9ea] dark:text-black">
          {toast.text}
        </div>
      ))}
    </div>
  );
}

export function InnerHeader({ title, action }) {
  const navigate = useNavigate();
  return (
    <header className={`sticky top-0 z-20 flex h-[53px] items-center gap-1 border-b px-1 backdrop-blur-md ${ui.line} bg-white/90 dark:bg-black/80`}>
      <button
        type="button"
        aria-label="Back"
        onClick={() => (window.history.state?.idx > 0 ? navigate(-1) : navigate("/"))}
        className={`grid h-9 w-9 place-items-center rounded-full ${ui.hover}`}
      >
        <ArrowLeft className="h-5 w-5" />
      </button>
      <h1 className="min-w-0 flex-1 truncate text-[18px] font-bold">{title}</h1>
      {action}
    </header>
  );
}

export function MenuButton() {
  const { self, setDrawerOpen } = useApp();
  if (!self) {
    return (
      <Link to="/login" aria-label="Log in" className="grid h-8 w-8 place-items-center rounded-full bg-[#0f6e6b] text-[11px] font-bold text-white">
        In
      </Link>
    );
  }
  return (
    <button type="button" aria-label="Open menu" onClick={() => setDrawerOpen(true)} className="rounded-full md:hidden">
      <Avatar user={self} size={32} />
    </button>
  );
}
