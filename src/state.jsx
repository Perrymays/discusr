import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { conversations as conversationSeed, notifications as notificationSeed, posts as postSeed, SELF_ID, users as userSeed } from "./data";

const AppContext = createContext(null);

function cloneConversations() {
  return conversationSeed.map((conversation) => ({
    ...conversation,
    messages: conversation.messages.map((message) => ({ ...message })),
  }));
}

export function AppProvider({ children }) {
  const [users, setUsers] = useState(() => userSeed.map((user) => ({ ...user })));
  const [posts, setPosts] = useState(() => postSeed.map((post) => ({ ...post, source: post.source ? { ...post.source } : null })));
  const [notifications, setNotifications] = useState(() => notificationSeed.map((item) => ({ ...item })));
  const [conversations, setConversations] = useState(cloneConversations);
  const [theme, setThemeState] = useState(() => localStorage.getItem("discusr-theme") || "light");
  const [showFaithTag, setShowFaithTagState] = useState(() => localStorage.getItem("discusr-faith-tag") !== "0");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [toasts, setToasts] = useState([]);

  useEffect(() => {
    const root = document.documentElement;
    const apply = () => {
      const dark = theme === "dark" || (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
      root.classList.toggle("dark", dark);
    };
    apply();
    localStorage.setItem("discusr-theme", theme);
    if (theme !== "system") return undefined;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [theme]);

  useEffect(() => {
    localStorage.setItem("discusr-faith-tag", showFaithTag ? "1" : "0");
  }, [showFaithTag]);

  const pushToast = (text) => {
    const id = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    setToasts((prev) => [...prev, { id, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((toast) => toast.id !== id));
    }, 2400);
  };

  const updatePost = (id, updater) => {
    setPosts((prev) => prev.map((post) => (post.id === id ? updater(post) : post)));
  };

  const value = useMemo(() => {
    const self = users.find((user) => user.id === SELF_ID);
    return {
      users,
      posts,
      notifications,
      conversations,
      theme,
      setTheme: setThemeState,
      showFaithTag,
      setShowFaithTag: setShowFaithTagState,
      drawerOpen,
      setDrawerOpen,
      toasts,
      pushToast,
      self,
      unreadNotes: notifications.filter((item) => !item.read).length,
      unreadMessages: conversations.reduce((sum, conversation) => sum + conversation.unread, 0),
      toggleLike: (id) => updatePost(id, (post) => ({ ...post, liked: !post.liked, likes: post.likes + (post.liked ? -1 : 1) })),
      toggleWellArgued: (id) => updatePost(id, (post) => ({
        ...post,
        wellArguedByMe: !post.wellArguedByMe,
        wellArgued: post.wellArgued + (post.wellArguedByMe ? -1 : 1),
      })),
      toggleRepost: (id) => {
        let next = false;
        updatePost(id, (post) => {
          next = !post.reposted;
          return { ...post, reposted: next, reposts: post.reposts + (post.reposted ? -1 : 1) };
        });
        pushToast(next ? "Reposted" : "Repost removed");
      },
      toggleBookmark: (id) => {
        let next = false;
        updatePost(id, (post) => {
          next = !post.bookmarked;
          return { ...post, bookmarked: next, bookmarks: post.bookmarks + (post.bookmarked ? -1 : 1) };
        });
        pushToast(next ? "Saved to Bookmarks" : "Removed from Bookmarks");
      },
      updateSelf: (patch) => {
        setUsers((prev) => prev.map((user) => (user.isSelf ? { ...user, ...patch } : user)));
      },
      toggleFollow: (userId) => {
        setUsers((prev) => {
          const target = prev.find((user) => user.id === userId);
          if (!target || target.isSelf) return prev;
          const delta = target.followedByMe ? -1 : 1;
          return prev.map((user) => {
            if (user.id === userId) return { ...user, followedByMe: !user.followedByMe, followers: user.followers + delta };
            if (user.isSelf) return { ...user, followingCount: user.followingCount + delta };
            return user;
          });
        });
      },
      addPost: ({ text, replyToId = null, source = null, image = null }) => {
        const id = `local-${Date.now()}`;
        let rootId = id;
        setPosts((prev) => {
          const parent = replyToId ? prev.find((post) => post.id === replyToId) : null;
          rootId = parent ? parent.rootId : id;
          const post = {
            id,
            authorId: SELF_ID,
            text: text.replace(/\u200b/g, ""),
            time: "now",
            sort: Date.now(),
            likes: 0,
            reposts: 0,
            bookmarks: 0,
            wellArgued: 0,
            liked: false,
            reposted: false,
            bookmarked: false,
            wellArguedByMe: false,
            replyToId,
            rootId,
            topicSlug: parent?.topicSlug || null,
            source: source?.text?.trim() ? { text: source.text.trim(), citation: source.citation || "Source" } : null,
            image,
          };
          return [post, ...prev];
        });
        return { id, rootId };
      },
      markNotificationRead: (id) => setNotifications((prev) => prev.map((item) => (item.id === id ? { ...item, read: true } : item))),
      markAllRead: () => setNotifications((prev) => prev.map((item) => ({ ...item, read: true }))),
      markConversationRead: (id) => setConversations((prev) => prev.map((conversation) => (conversation.id === id ? { ...conversation, unread: 0 } : conversation))),
      sendMessage: (conversationId, text) => {
        const message = { id: `m-${Date.now()}`, senderId: SELF_ID, text: text.trim(), time: "now" };
        setConversations((prev) => prev.map((conversation) => (
          conversation.id === conversationId
            ? { ...conversation, unread: 0, messages: [...conversation.messages, message] }
            : conversation
        )));
      },
    };
  }, [users, posts, notifications, conversations, theme, showFaithTag, drawerOpen, toasts]);

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const context = useContext(AppContext);
  if (!context) throw new Error("useApp must be used inside AppProvider");
  return context;
}
