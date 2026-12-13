import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { api } from "./api";

const AppContext = createContext(null);

const EMPTY = {
  users: [],
  posts: [],
  boosts: [],
  notifications: [],
  conversations: [],
  sealLimits: { accountDays: 90, cleanDays: 90, posts: 50, traditions: 3, minWords: 40 },
  strikeLimit: 3,
};

export function AppProvider({ children }) {
  const [users, setUsers] = useState(EMPTY.users);
  const [posts, setPosts] = useState(EMPTY.posts);
  const [boosts, setBoosts] = useState(EMPTY.boosts);
  const [notifications, setNotifications] = useState(EMPTY.notifications);
  const [conversations, setConversations] = useState(EMPTY.conversations);
  const [sealLimits, setSealLimits] = useState(EMPTY.sealLimits);
  const [strikeLimit, setStrikeLimit] = useState(EMPTY.strikeLimit);
  const [theme, setThemeState] = useState(() => localStorage.getItem("discusr-theme") || "light");
  const [showFaithTag, setShowFaithTagState] = useState(() => localStorage.getItem("discusr-faith-tag") !== "0");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [toasts, setToasts] = useState([]);
  const [ready, setReady] = useState(false);
  const selfRef = useRef(null);

  const self = users.find((user) => user.isSelf) || null;
  selfRef.current = self;

  const pushToast = useCallback((text) => {
    const id = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    setToasts((prev) => [...prev, { id, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((toast) => toast.id !== id));
    }, 2800);
  }, []);

  const refresh = useCallback(async () => {
    const data = await api("/api/bootstrap");
    setUsers(data.users || []);
    setPosts(data.posts || []);
    setBoosts(data.boosts || []);
    setNotifications(data.notifications || []);
    setConversations(data.conversations || []);
    setSealLimits(data.sealLimits || EMPTY.sealLimits);
    setStrikeLimit(data.strikeLimit || 3);
    if (data.self) setShowFaithTagState(Boolean(data.self.showFaithTag));
    return data;
  }, []);

  useEffect(() => {
    refresh()
      .catch((error) => pushToast(error.message))
      .finally(() => setReady(true));
  }, [refresh, pushToast]);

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

  const replacePost = useCallback((post) => {
    setPosts((prev) => prev.map((item) => (item.id === post.id ? post : item)));
  }, []);

  const guarded = useCallback(async (fn) => {
    if (!selfRef.current) {
      pushToast("Log in to do that.");
      return { error: true, auth: true };
    }
    try {
      return await fn();
    } catch (error) {
      if (error.body?.code === "strike" || error.body?.code === "threat") {
        await refresh();
        return error.body;
      }
      pushToast(error.message);
      return { error: true };
    }
  }, [pushToast, refresh]);

  const setShowFaithTag = useCallback((value) => {
    setShowFaithTagState((current) => {
      const next = typeof value === "function" ? value(current) : value;
      if (selfRef.current) {
        api("/api/me", { method: "PATCH", body: { showFaithTag: next } }).catch((error) => pushToast(error.message));
      }
      return next;
    });
  }, [pushToast]);

  const value = useMemo(() => ({
    users,
    posts,
    boosts,
    notifications,
    conversations,
    theme,
    setTheme: setThemeState,
    showFaithTag,
    setShowFaithTag,
    drawerOpen,
    setDrawerOpen,
    toasts,
    pushToast,
    self,
    ready,
    sealLimits,
    strikeLimit,
    authed: Boolean(self),
    unreadNotes: notifications.filter((item) => !item.read).length,
    unreadMessages: conversations.reduce((sum, conversation) => sum + conversation.unread, 0),
    refresh,
    login: async (email, password) => {
      await api("/api/auth/login", { method: "POST", body: { email, password } });
      await refresh();
    },
    signup: async (body) => {
      const data = await api("/api/auth/signup", { method: "POST", body });
      await refresh();
      return data;
    },
    logout: async () => {
      await api("/api/auth/logout", { method: "POST", body: {} });
      await refresh();
    },
    resendVerification: () => api("/api/auth/resend-verification", { method: "POST", body: {} }),
    changePassword: (current, next) => api("/api/auth/password", { method: "POST", body: { current, next } }),
    toggleLike: (id) => guarded(async () => {
      const data = await api(`/api/posts/${id}/react`, { method: "POST", body: { kind: "like" } });
      replacePost(data.post);
      return data;
    }),
    toggleWellArgued: (id) => guarded(async () => {
      const data = await api(`/api/posts/${id}/react`, { method: "POST", body: { kind: "well_argued" } });
      replacePost(data.post);
      return data;
    }),
    toggleRepost: (id) => guarded(async () => {
      const data = await api(`/api/posts/${id}/react`, { method: "POST", body: { kind: "repost" } });
      replacePost(data.post);
      pushToast(data.post.reposted ? "Reposted" : "Repost removed");
      return data;
    }),
    toggleBookmark: (id) => guarded(async () => {
      const data = await api(`/api/posts/${id}/react`, { method: "POST", body: { kind: "bookmark" } });
      replacePost(data.post);
      pushToast(data.post.bookmarked ? "Saved to Bookmarks" : "Removed from Bookmarks");
      return data;
    }),
    toggleBoost: (id) => guarded(async () => {
      const data = await api(`/api/posts/${id}/boost`, { method: "POST", body: {} });
      replacePost(data.post);
      const me = selfRef.current?.id;
      setBoosts((prev) => {
        const without = prev.filter((boost) => !(boost.userId === me && boost.postId === id));
        return data.boost ? [data.boost, ...without] : without;
      });
      pushToast(data.boost ? "Boosted" : "Boost removed");
      return data;
    }),
    togglePin: (id) => guarded(async () => {
      const data = await api(`/api/posts/${id}/pin`, { method: "POST", body: {} });
      setPosts((prev) => prev.map((item) => {
        if (item.id === data.post.id) return data.post;
        if (data.unpinnedId && item.id === data.unpinnedId) return { ...item, pinned: false };
        if (data.post.pinned && item.authorId === data.post.authorId && item.pinned) return { ...item, pinned: false };
        return item;
      }));
      pushToast(data.post.pinned ? "Pinned to your profile" : "Unpinned");
      return data;
    }),
    editPost: (id, text) => guarded(async () => {
      const next = String(text || "").replace(/\u0000/g, "").replace(/\u200b/g, "").trim();
      let previous = null;
      setPosts((prev) => prev.map((post) => {
        if (post.id !== id) return post;
        previous = post;
        return { ...post, text: next, edited: true };
      }));
      try {
        const data = await api(`/api/posts/${id}`, { method: "PATCH", body: { text } });
        replacePost(data.post);
        return data;
      } catch (error) {
        if (previous) setPosts((current) => current.map((post) => (post.id === id ? previous : post)));
        throw error;
      }
    }),
    deletePost: (id) => guarded(async () => {
      await api(`/api/posts/${id}`, { method: "DELETE" });
      setPosts((prev) => prev.filter((post) => post.id !== id));
      setBoosts((prev) => prev.filter((boost) => boost.postId !== id));
      pushToast("Post deleted");
      return { ok: true };
    }),
    updateSelf: (patch) => guarded(async () => {
      const data = await api("/api/me", { method: "PATCH", body: patch });
      await refresh();
      return data;
    }),
    toggleFollow: (userId) => guarded(async () => {
      const data = await api(`/api/follows/${userId}`, { method: "POST", body: {} });
      setUsers((prev) => prev.map((user) => {
        if (user.id === data.user.id) return data.user;
        if (user.id === data.self.id) return data.self;
        return user;
      }));
      return data;
    }),
    addPost: (input) => guarded(async () => {
      const me = selfRef.current;
      const tempId = `pending-${Date.now()}-${Math.random().toString(16).slice(2)}`;
      const parent = input.replyToId ? posts.find((post) => post.id === input.replyToId) : null;
      const text = String(input.text || "").replace(/\u0000/g, "").replace(/\u200b/g, "").trim();
      const optimistic = {
        id: tempId,
        authorId: me.id,
        text,
        time: "now",
        sort: Date.now(),
        likes: 0,
        reposts: 0,
        bookmarks: 0,
        wellArgued: 0,
        boosts: 0,
        liked: false,
        reposted: false,
        bookmarked: false,
        wellArguedByMe: false,
        boosted: false,
        edited: false,
        pinned: false,
        replyToId: input.replyToId || null,
        rootId: parent?.rootId || tempId,
        topicSlug: parent?.topicSlug || null,
        source: input.source || null,
        image: typeof input.image === "string" && input.image.startsWith("data:") ? input.image : null,
      };
      setPosts((prev) => [optimistic, ...prev.filter((post) => post.id !== tempId)]);
      try {
        const data = await api("/api/posts", { method: "POST", body: input });
        setPosts((prev) => [data.post, ...prev.filter((post) => post.id !== tempId && post.id !== data.post.id)]);
        return data;
      } catch (error) {
        setPosts((prev) => prev.filter((post) => post.id !== tempId));
        throw error;
      }
    }),
    markNotificationRead: async (id) => {
      setNotifications((prev) => prev.map((item) => (item.id === id ? { ...item, read: true } : item)));
      try {
        await api(`/api/notifications/${id}/read`, { method: "POST", body: {} });
      } catch {
        // The row still looks read. The next refresh reconciles it.
      }
    },
    markAllRead: async () => {
      setNotifications((prev) => prev.map((item) => ({ ...item, read: true })));
      try {
        await api("/api/notifications/read-all", { method: "POST", body: {} });
      } catch (error) {
        pushToast(error.message);
      }
    },
    markConversationRead: async (id) => {
      setConversations((prev) => prev.map((conversation) => (conversation.id === id ? { ...conversation, unread: 0 } : conversation)));
      try {
        await api(`/api/conversations/${id}/read`, { method: "POST", body: {} });
      } catch {
        // Reading is local until the next refresh.
      }
    },
    sendMessage: (conversationId, text) => guarded(async () => {
      const data = await api(`/api/conversations/${conversationId}/messages`, { method: "POST", body: { text } });
      setConversations((prev) => prev.map((conversation) => (
        conversation.id === conversationId
          ? { ...conversation, unread: 0, messages: [...conversation.messages, data.message] }
          : conversation
      )));
      return data;
    }),
    startConversation: async (userId) => {
      const data = await api("/api/conversations", { method: "POST", body: { userId } });
      await refresh();
      return data.id;
    },
  }), [
    users, posts, boosts, notifications, conversations, theme, showFaithTag, drawerOpen, toasts,
    self, ready, sealLimits, strikeLimit, pushToast, refresh, setShowFaithTag, guarded, replacePost,
  ]);

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const context = useContext(AppContext);
  if (!context) throw new Error("useApp must be used inside AppProvider");
  return context;
}
