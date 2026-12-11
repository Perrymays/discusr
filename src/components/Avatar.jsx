import { cx } from "../lib";

export function Avatar({ user, size = 40, className }) {
  if (!user) return null;
  return (
    <span
      className={cx("grid shrink-0 place-items-center rounded-full font-semibold text-white", className)}
      style={{ width: size, height: size, background: user.color, fontSize: Math.max(11, size * 0.34) }}
      aria-hidden="true"
    >
      {user.initials}
    </span>
  );
}
