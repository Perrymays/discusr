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
  const [billingEnabled, setBillingEnabled] = useState(false);
  const [theme, setThemeState] = useState(() => localStorage.getItem("discusr-theme") || "light");
  const [showFaithTag, setShowFaithTagState] = useState(() => localStorage.getItem("discusr-faith-tag") !== "0");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [toasts, setToasts] = useState([]);
  const [ready, setReady] = useState(false);
  const selfRef = useRef(null);
  const postsRef = useRef(posts);
  const usersRef = useRef(users);
  const boostsRef = useRef(boosts);
  const chainsRef = useRef(new Map());
  const gensRef = useRef(new Map());

  const self = users.find((user) => user.isSelf) || null;
  selfRef.current = self;
  postsRef.current = posts;
  usersRef.current = users;
  boostsRef.current = boosts;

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
    setBillingEnabled(Boolean(data.billing?.enabled));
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
    setPosts((prev) => {
      const next = prev.map((item) => (item.id === post.id ? post : item));
      postsRef.current = next;
      return next;
    });
  }, []);

  const runToggle = useCallback((key, { apply, request, reconcile }) => {
    if (!selfRef.current) {
      pushToast("Log in to do that.");
      return Promise.resolve({ error: true, auth: true });
    }
    const gen = (gensRef.current.get(key) || 0) + 1;
    gensRef.current.set(key, gen);
    const snapshot = apply();
    if (!snapshot) return Promise.resolve({ error: true });
    const previous = chainsRef.current.get(key) || Promise.resolve();
    const run = previous.then(async () => {
      try {
        const data = await request();
        if (gensRef.current.get(key) === gen) reconcile(data);
        return data;
      } catch (error) {
        if (gensRef.current.get(key) === gen) snapshot.restore();
        if (error.body?.code === "strike" || error.body?.code === "threat") {
          await refresh();
          return error.body;
        }
        pushToast(error.message || "That didn't work.");
        return { error: true };
      }
    });
    chainsRef.current.set(key, run.then(() => {}, () => {}));
    return run;
  }, [pushToast, refresh]);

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
    billingEnabled,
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
      setUsers((prev) => {
        const next = prev.map((user) => (user.isSelf ? { ...user, isSelf: false } : user));
        usersRef.current = next;
        return next;
      });
      setNotifications([]);
      setConversations([]);
      try {
        await api("/api/auth/logout", { method: "POST", body: {} });
      } catch (error) {
        pushToast(error.message);
      }
      try {
        await refresh();
      } catch {
        // The screen already shows a signed-out session.
      }
    },
    resendVerification: () => api("/api/auth/resend-verification", { method: "POST", body: {} }),
    changePassword: (current, next) => api("/api/auth/password", { method: "POST", body: { current, next } }),
    toggleLike: (id) => runToggle(`like:${id}`, {
      apply: () => flipPost(postsRef, setPosts, id, (post) => ({
        ...post,
        liked: !post.liked,
        likes: Math.max(0, post.likes + (post.liked ? -1 : 1)),
      })),
      request: () => api(`/api/posts/${id}/react`, { method: "POST", body: { kind: "like" } }),
      reconcile: (data) => replacePost(data.post),
    }),
    toggleWellArgued: (id) => runToggle(`well:${id}`, {
      apply: () => flipPost(postsRef, setPosts, id, (post) => ({
        ...post,
        wellArguedByMe: !post.wellArguedByMe,
        wellArgued: Math.max(0, post.wellArgued + (post.wellArguedByMe ? -1 : 1)),
      })),
      request: () => api(`/api/posts/${id}/react`, { method: "POST", body: { kind: "well_argued" } }),
      reconcile: (data) => replacePost(data.post),
    }),
    toggleRepost: (id) => runToggle(`repost:${id}`, {
      apply: () => flipPost(postsRef, setPosts, id, (post) => ({
        ...post,
        reposted: !post.reposted,
        reposts: Math.max(0, post.reposts + (post.reposted ? -1 : 1)),
      })),
      request: () => api(`/api/posts/${id}/react`, { method: "POST", body: { kind: "repost" } }),
      reconcile: (data) => {
        replacePost(data.post);
        pushToast(data.post.reposted ? "Reposted" : "Repost removed");
      },
    }),
    toggleBookmark: (id) => runToggle(`bookmark:${id}`, {
      apply: () => flipPost(postsRef, setPosts, id, (post) => ({
        ...post,
        bookmarked: !post.bookmarked,
        bookmarks: Math.max(0, post.bookmarks + (post.bookmarked ? -1 : 1)),
      })),
      request: () => api(`/api/posts/${id}/react`, { method: "POST", body: { kind: "bookmark" } }),
      reconcile: (data) => {
        replacePost(data.post);
        pushToast(data.post.bookmarked ? "Saved to Bookmarks" : "Removed from Bookmarks");
      },
    }),
    toggleBoost: (id) => runToggle(`boost:${id}`, {
      apply: () => {
        const post = postsRef.current.find((item) => item.id === id);
        if (!post) return null;
        const boosted = !post.boosted;
        const me = selfRef.current?.id;
        const postsBefore = postsRef.current;
        const boostsBefore = boostsRef.current;
        const nextPosts = postsBefore.map((item) => (
          item.id === id ? { ...item, boosted, boosts: Math.max(0, item.boosts + (boosted ? 1 : -1)) } : item
        ));
        const nextBoosts = boostsBefore.filter((boost) => !(boost.userId === me && boost.postId === id));
        if (boosted) nextBoosts.unshift({ userId: me, postId: id, sort: Date.now() });
        postsRef.current = nextPosts;
        boostsRef.current = nextBoosts;
        setPosts(nextPosts);
        setBoosts(nextBoosts);
        return {
          restore() {
            postsRef.current = postsBefore;
            boostsRef.current = boostsBefore;
            setPosts(postsBefore);
            setBoosts(boostsBefore);
          },
        };
      },
      request: () => api(`/api/posts/${id}/boost`, { method: "POST", body: {} }),
      reconcile: (data) => {
        replacePost(data.post);
        const me = selfRef.current?.id;
        setBoosts((prev) => {
          const without = prev.filter((boost) => !(boost.userId === me && boost.postId === id));
          const next = data.boost ? [data.boost, ...without] : without;
          boostsRef.current = next;
          return next;
        });
        pushToast(data.boost ? "Boosted" : "Boost removed");
      },
    }),
    togglePin: (id) => runToggle(`pin:${id}`, {
      apply: () => {
        const before = postsRef.current;
        const post = before.find((item) => item.id === id);
        if (!post) return null;
        const pinning = !post.pinned;
        const next = before.map((item) => {
          if (item.id === id) return { ...item, pinned: pinning };
          if (pinning && item.authorId === post.authorId && item.pinned) return { ...item, pinned: false };
          return item;
        });
        postsRef.current = next;
        setPosts(next);
        return {
          restore() {
            postsRef.current = before;
            setPosts(before);
          },
        };
      },
      request: () => api(`/api/posts/${id}/pin`, { method: "POST", body: {} }),
      reconcile: (data) => {
        setPosts((prev) => {
          const next = prev.map((item) => {
            if (item.id === data.post.id) return data.post;
            if (data.unpinnedId && item.id === data.unpinnedId) return { ...item, pinned: false };
            if (data.post.pinned && item.authorId === data.post.authorId && item.pinned) return { ...item, pinned: false };
            return item;
          });
          postsRef.current = next;
          return next;
        });
        pushToast(data.post.pinned ? "Pinned to your profile" : "Unpinned");
      },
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
      const postsBefore = postsRef.current;
      const boostsBefore = boostsRef.current;
      const nextPosts = postsBefore.filter((post) => post.id !== id);
      const nextBoosts = boostsBefore.filter((boost) => boost.postId !== id);
      postsRef.current = nextPosts;
      boostsRef.current = nextBoosts;
      setPosts(nextPosts);
      setBoosts(nextBoosts);
      try {
        await api(`/api/posts/${id}`, { method: "DELETE" });
        pushToast("Post deleted");
        return { ok: true };
      } catch (error) {
        postsRef.current = postsBefore;
        boostsRef.current = boostsBefore;
        setPosts(postsBefore);
        setBoosts(boostsBefore);
        throw error;
      }
    }),
    updateSelf: (patch) => guarded(async () => {
      const me = selfRef.current;
      const before = usersRef.current;
      const nextName = patch.name !== undefined ? String(patch.name).trim() : me.name;
      const localPhoto = typeof patch.photo === "string" && patch.photo.startsWith("data:") ? patch.photo : null;
      const localBanner = typeof patch.bannerImage === "string" && patch.bannerImage.startsWith("data:") ? patch.bannerImage : null;
      const optimistic = before.map((user) => {
        if (user.id !== me.id) return user;
        return {
          ...user,
          name: nextName,
          bio: patch.bio !== undefined ? String(patch.bio).trim() : user.bio,
          location: patch.location !== undefined ? String(patch.location).trim() : user.location,
          website: patch.website !== undefined ? String(patch.website).trim() : user.website,
          worldview: patch.worldview !== undefined ? patch.worldview : user.worldview,
          showFaithTag: patch.showFaithTag !== undefined ? Boolean(patch.showFaithTag) : user.showFaithTag,
          initials: initialsOf(nextName),
          photo: patch.photo === undefined ? user.photo : (localPhoto || patch.photo || null),
          bannerImage: patch.bannerImage === undefined ? user.bannerImage : (localBanner || patch.bannerImage || null),
        };
      });
      usersRef.current = optimistic;
      setUsers(optimistic);
      if (patch.showFaithTag !== undefined) setShowFaithTagState(Boolean(patch.showFaithTag));
      try {
        const data = await api("/api/me", { method: "PATCH", body: patch });
        const pendingPhoto = data.photoReview?.status === "pending";
        setUsers((prev) => {
          const next = prev.map((user) => {
            if (user.id !== me.id) return user;
            return {
              ...user,
              ...data.user,
              photo: pendingPhoto ? data.user.photo : (localPhoto || data.user.photo),
              bannerImage: localBanner && data.user.bannerImage ? localBanner : data.user.bannerImage,
            };
          });
          usersRef.current = next;
          return next;
        });
        if (data.user) setShowFaithTagState(Boolean(data.user.showFaithTag));
        return data;
      } catch (error) {
        usersRef.current = before;
        setUsers(before);
        setShowFaithTagState(Boolean(me.showFaithTag));
        throw error;
      }
    }),
    toggleFollow: (userId) => runToggle(`follow:${userId}`, {
      apply: () => {
        const before = usersRef.current;
        const target = before.find((user) => user.id === userId);
        if (!target || target.isSelf) return null;
        const followed = !target.followedByMe;
        const next = before.map((user) => {
          if (user.id === userId) {
            return { ...user, followedByMe: followed, followers: Math.max(0, user.followers + (followed ? 1 : -1)) };
          }
          if (user.isSelf) {
            return { ...user, followingCount: Math.max(0, user.followingCount + (followed ? 1 : -1)) };
          }
          return user;
        });
        usersRef.current = next;
        setUsers(next);
        return {
          restore() {
            usersRef.current = before;
            setUsers(before);
          },
        };
      },
      request: () => api(`/api/follows/${userId}`, { method: "POST", body: {} }),
      reconcile: (data) => {
        setUsers((prev) => {
          const next = prev.map((user) => {
            if (user.id === data.user?.id) return data.user;
            if (user.id === data.self?.id) return data.self;
            return user;
          });
          usersRef.current = next;
          return next;
        });
      },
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
      const me = selfRef.current;
      const tempId = `pending-${Date.now()}-${Math.random().toString(16).slice(2)}`;
      const optimistic = { id: tempId, senderId: me.id, text: String(text || "").trim(), time: "now" };
      setConversations((prev) => prev.map((conversation) => (
        conversation.id === conversationId
          ? { ...conversation, unread: 0, messages: [...conversation.messages, optimistic] }
          : conversation
      )));
      try {
        const data = await api(`/api/conversations/${conversationId}/messages`, { method: "POST", body: { text } });
        setConversations((prev) => prev.map((conversation) => (
          conversation.id === conversationId
            ? { ...conversation, unread: 0, messages: conversation.messages.map((message) => (message.id === tempId ? data.message : message)) }
            : conversation
        )));
        return data;
      } catch (error) {
        setConversations((prev) => prev.map((conversation) => (
          conversation.id === conversationId
            ? { ...conversation, messages: conversation.messages.filter((message) => message.id !== tempId) }
            : conversation
        )));
        throw error;
      }
    }),
    startConversation: async (userId) => {
      const data = await api("/api/conversations", { method: "POST", body: { userId } });
      setConversations((prev) => (
        prev.some((conversation) => conversation.id === data.id)
          ? prev
          : [{ id: data.id, participantId: userId, unread: 0, messages: [], updatedAt: new Date().toISOString() }, ...prev]
      ));
      return data.id;
    },
  }), [
    users, posts, boosts, notifications, conversations, theme, showFaithTag, drawerOpen, toasts,
    self, ready, sealLimits, strikeLimit, billingEnabled, pushToast, refresh, setShowFaithTag, guarded, replacePost, runToggle,
  ]);

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

function initialsOf(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  const letters = ((parts[0]?.[0] || "") + (parts[1]?.[0] || "")).toUpperCase();
  return letters || "D";
}

function flipPost(postsRef, setPosts, id, mutate) {
  const before = postsRef.current;
  const post = before.find((item) => item.id === id);
  if (!post) return null;
  const next = before.map((item) => (item.id === id ? mutate(post) : item));
  postsRef.current = next;
  setPosts(next);
  return {
    restore() {
      postsRef.current = before;
      setPosts(before);
    },
  };
}

export function useApp() {
  const context = useContext(AppContext);
  if (!context) throw new Error("useApp must be used inside AppProvider");
  return context;
}
