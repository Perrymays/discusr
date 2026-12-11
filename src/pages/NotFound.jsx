import { Link } from "react-router-dom";
import { useTitle } from "../useTitle";
import { ui } from "../lib";

export default function NotFound() {
  useTitle("Not found");
  return (
    <div className="px-8 py-20 text-center">
      <h1 className="text-[22px] font-extrabold">This page isn't on Discusr</h1>
      <p className={`mt-2 text-[15px] ${ui.muted}`}>The mockup doesn't have that route.</p>
      <Link to="/" className={`mt-4 inline-block font-bold hover:underline ${ui.accent}`}>Back home</Link>
    </div>
  );
}
