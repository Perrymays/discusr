import { useEffect, useState } from "react";
import { cx } from "../lib";

export function Avatar({ user, size = 40, className }) {
  const [broken, setBroken] = useState(false);
  useEffect(() => {
    setBroken(false);
  }, [user?.photo]);
  if (!user) return null;
  const style = { width: size, height: size };
  if (user.photo && !broken) {
    return (
      <img
        src={user.photo}
        alt=""
        className={cx("shrink-0 rounded-full object-cover", className)}
        style={style}
        onError={() => setBroken(true)}
      />
    );
  }
  return (
    <span
      className={cx("grid shrink-0 place-items-center rounded-full font-semibold text-white", className)}
      style={{ ...style, background: user.color, fontSize: Math.max(11, size * 0.34) }}
      aria-hidden="true"
    >
      {user.initials}
    </span>
  );
}
