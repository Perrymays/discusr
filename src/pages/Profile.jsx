import { useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { BusyLabel } from "../components/BusyLabel";
import { InnerHeader } from "../components/Chrome";
import { Avatar } from "../components/Avatar";
import { EditProfile } from "../components/EditProfile";
import { FollowButton } from "../components/FollowButton";
import { PostCard } from "../components/PostCard";
import { SealProgress, UserSeal } from "../components/Seal";
import { useTitle } from "../useTitle";
import { cx, formatCount, profileEntries, ui } from "../lib";
import { userByHandle } from "../lib";
import { useApp } from "../state";

export default function Profile() {
  const { handle } = useParams();
  const { users, posts, boosts, showFaithTag, self, startConversation, pushToast, sealLimits } = useApp();
  const navigate = useNavigate();
  const user = userByHandle(users, handle);
  const [params, setParams] = useSearchParams();
  const [editing, setEditing] = useState(false);
  const [openingMessage, setOpeningMessage] = useState(false);
  const tab = params.get("tab") === "replies" ? "replies" : "posts";
  useTitle(user ? user.name : "Profile");

  if (!user) {
    return (
      <div>
        <InnerHeader title="Profile" />
        <p className={`px-6 py-16 text-center ${ui.muted}`}>That account isn't here.</p>
      </div>
    );
  }

  const showTag = user.isSelf ? showFaithTag : true;
  const list = profileEntries({ posts, boosts, user, tab });

  return (
    <div>
      <InnerHeader title={user.name} />
      <div
        className="h-28 bg-cover bg-center md:h-36"
        style={user.bannerImage ? { backgroundImage: `url(${user.bannerImage})` } : { background: user.banner }}
      />
      <div className="px-4">
        <div className="-mt-10 flex items-end justify-between">
          <span className="rounded-full border-4 border-white dark:border-black">
            <Avatar user={user} size={80} />
          </span>
          {user.isSelf ? (
            user.status === "suspended" ? (
              <span className={`mb-1 max-w-[14rem] text-right text-[13px] leading-5 ${ui.muted}`}>
                Profile editing is paused while the account is suspended.
              </span>
            ) : (
              <button type="button" onClick={() => setEditing(true)} className={`mb-1 rounded-full border px-4 py-1.5 text-[14px] font-bold ${ui.line}`}>
                Edit profile
              </button>
            )
          ) : (
            <span className="mb-1 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                disabled={openingMessage}
                aria-busy={openingMessage}
                onClick={async () => {
                  if (!self) {
                    navigate(`/login?next=/profile/${user.handle}`);
                    return;
                  }
                  if (openingMessage) return;
                  setOpeningMessage(true);
                  try {
                    const id = await startConversation(user.id);
                    navigate(`/messages/${id}`);
                  } catch (error) {
                    pushToast(error.message);
                    setOpeningMessage(false);
                  }
                }}
                className={`rounded-full border px-4 py-1.5 text-[14px] font-bold ${ui.line} disabled:opacity-60`}
              >
                <BusyLabel busy={openingMessage} idle="Message" pending="Opening…" />
              </button>
              <FollowButton user={user} />
            </span>
          )}
        </div>
        <div className="mt-3 flex items-center gap-2">
          <h2 className="flex items-center gap-1.5 text-[20px] font-extrabold leading-6">
            {user.name}
            <UserSeal user={user} className="translate-y-px" />
          </h2>
          {user.followsYou && <span className={`rounded px-1.5 py-0.5 text-[12px] font-medium ${ui.soft} ${ui.muted}`}>Follows you</span>}
        </div>
        <p className={`text-[15px] ${ui.muted}`}>@{user.handle}</p>
        {user.isSelf && (
          <p className="mt-2 text-[14px] leading-5">
            <Link to="/settings" className="font-bold hover:underline">{user.plan?.name || "Free"}</Link>
            <span className={ui.muted}>
              {" · "}
              {(user.plan?.characters || 140).toLocaleString("en-US")} characters
              {user.plan?.complimentary ? " · complimentary, for life" : ""}
            </span>
          </p>
        )}
        {showTag && (
          <p className="mt-3">
            <span className="inline-flex rounded-full bg-[#e7f4f3] px-3 py-1 text-[13px] font-semibold text-[#0f6e6b] dark:bg-[#0f6e6b]/20 dark:text-[#9ee8e1]">
              {user.worldview}
            </span>
          </p>
        )}
        <p className="mt-3 text-[15px] leading-6">{user.bio}</p>
        {user.isSelf && (
          <Link to="/rules#clean-language" className="mt-3 block rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-3 dark:border-amber-900/70 dark:bg-amber-950/40">
            <span className="block text-[14px] font-bold text-amber-950 dark:text-amber-100">Strikes · {user.strikes} of {user.strikeLimit || 3}</span>
            <span className="mt-0.5 block text-[13px] leading-5 text-amber-900/80 dark:text-amber-100/80">
              Only you can see this. A third strike suspends the account pending investigation.
            </span>
          </Link>
        )}
        {user.isSelf && <SealProgress stats={user.sealStats} limits={sealLimits} />}
        <p className={`mt-3 text-[14px] ${ui.muted}`}>
          {user.location}
          {user.website ? ` · ${user.website.replace(/^https?:\/\//, "")}` : ""}
          {` · Joined ${user.joined}`}
        </p>
        <p className="mt-2 text-[14px]">
          <span className="font-bold">{formatCount(user.followingCount)}</span> <span className={ui.muted}>Following</span>
          <span className="px-2" />
          <span className="font-bold">{formatCount(user.followers)}</span> <span className={ui.muted}>Followers</span>
        </p>
      </div>
      <div className={`sticky top-[53px] z-10 mt-3 flex border-b backdrop-blur-md ${ui.line} bg-white/90 dark:bg-black/85`} role="tablist">
        {[
          ["posts", "Posts"],
          ["replies", "Replies"],
        ].map(([id, label]) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setParams(id === "replies" ? { tab: "replies" } : {}, { replace: true })}
              className={cx("relative flex-1 py-4 text-[15px]", active ? "font-bold" : ui.muted)}
            >
              {label}
              {active && <span className="absolute bottom-0 left-1/2 h-1 w-14 -translate-x-1/2 rounded-full bg-[#0f6e6b]" />}
            </button>
          );
        })}
      </div>
      {list.length === 0 ? (
        <p className={`px-8 py-14 text-center text-[15px] ${ui.muted}`}>
          {tab === "replies" ? "No replies yet." : "No posts yet."}
        </p>
      ) : (
        list.map((item) => <PostCard key={item.key} post={item.post} boostBy={item.boostBy} />)
      )}
      {editing && user.isSelf && <EditProfile onClose={() => setEditing(false)} />}
    </div>
  );
}
