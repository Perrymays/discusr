import { useEffect } from "react";
import { Route, Routes, useLocation } from "react-router-dom";
import { BottomNav, ComposeFab, Drawer, RightRail, SideNav, Toasts } from "./components/Chrome";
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
import Rules from "./pages/Rules";
import Seal from "./pages/Seal";
import Settings from "./pages/Settings";
import Topic from "./pages/Topic";
import { ui } from "./lib";

function Shell() {
  const { pathname } = useLocation();
  const hideNav = pathname === "/compose";
  const ownScroll = pathname === "/compose" || /^\/messages\/.+/.test(pathname);
  const hideFab = ownScroll || pathname.startsWith("/post/") || pathname === "/seal";

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return (
    <div className={`min-h-screen ${ui.canvas}`}>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded-full focus:bg-white focus:px-3 focus:py-2">
        Skip to content
      </a>
      <div className="mx-auto flex w-full max-w-[1265px] items-start justify-center">
        <SideNav />
        <main id="main" className={`w-full min-w-0 max-w-[600px] border-x ${ui.line} ${ownScroll ? "" : "pb-[4.75rem] md:pb-0"}`}>
          <Routes>
            <Route index element={<Home />} />
            <Route path="post/:id" element={<PostDetail />} />
            <Route path="compose" element={<Compose />} />
            <Route path="explore" element={<Explore />} />
            <Route path="topic/:slug" element={<Topic />} />
            <Route path="notifications" element={<Notifications />} />
            <Route path="messages" element={<Messages />} />
            <Route path="messages/:id" element={<Conversation />} />
            <Route path="bookmarks" element={<Bookmarks />} />
            <Route path="profile/:handle" element={<Profile />} />
            <Route path="rules" element={<Rules />} />
            <Route path="seal" element={<Seal />} />
            <Route path="settings" element={<Settings />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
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

export default function App() {
  return <Shell />;
}
