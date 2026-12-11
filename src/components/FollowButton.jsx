import { cx, ui } from "../lib";
import { useApp } from "../state";

export function FollowButton({ user, className }) {
  const { toggleFollow } = useApp();
  if (!user || user.isSelf) return null;
  return (
    <button
      type="button"
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        toggleFollow(user.id);
      }}
      className={cx(
        "shrink-0 rounded-full px-4 py-1.5 text-[14px] font-bold",
        user.followedByMe ? `border ${ui.line} ${ui.canvas}` : ui.fill,
        className,
      )}
    >
      {user.followedByMe ? "Following" : "Follow"}
    </button>
  );
}
