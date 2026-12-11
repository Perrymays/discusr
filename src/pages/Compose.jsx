import { useSearchParams } from "react-router-dom";
import { Composer } from "../components/Composer";
import { useTitle } from "../useTitle";

export default function Compose() {
  const [params] = useSearchParams();
  const replyTo = params.get("replyTo");
  useTitle(replyTo ? "Reply" : "New post");
  return <Composer replyToId={replyTo} variant="page" />;
}
