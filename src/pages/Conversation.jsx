import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { Avatar } from "../components/Avatar";
import { useTitle } from "../useTitle";
import { cx, ui, userById } from "../lib";
import { useApp } from "../state";

export default function Conversation() {
  const { id } = useParams();
  const { conversations, users, self, sendMessage, markConversationRead } = useApp();
  const conversation = conversations.find((item) => item.id === id);
  const person = conversation ? userById(users, conversation.participantId) : null;
  const [text, setText] = useState("");
  useTitle(person ? person.name : "Message");

  useEffect(() => {
    if (conversation?.unread) markConversationRead(conversation.id);
  }, [conversation?.id, conversation?.unread, markConversationRead]);

  const navigate = useNavigate();

  if (!conversation || !person) {
    return (
      <div className="px-6 py-16 text-center">
        <button type="button" onClick={() => navigate("/messages")} className={`mb-6 font-bold ${ui.accent}`}>Back to messages</button>
        <p className={ui.muted}>That conversation isn't in this mockup.</p>
      </div>
    );
  }

  const submit = (event) => {
    event.preventDefault();
    if (!text.trim()) return;
    sendMessage(conversation.id, text);
    setText("");
  };

  return (
    <div className="flex h-[100dvh] flex-col overflow-hidden md:h-screen">
      <header className={`flex h-[53px] shrink-0 items-center gap-2 border-b px-1 ${ui.line}`}>
        <button
          type="button"
          aria-label="Back"
          onClick={() => navigate("/messages")}
          className={`grid h-9 w-9 place-items-center rounded-full ${ui.hover}`}
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <Link to={`/profile/${person.handle}`} className="flex min-w-0 items-center gap-2">
          <Avatar user={person} size={32} />
          <span className="min-w-0">
            <span className="block truncate text-[15px] font-bold leading-5">{person.name}</span>
            <span className={`block truncate text-[12px] ${ui.muted}`}>@{person.handle}</span>
          </span>
        </Link>
      </header>
      <div className="flex flex-1 flex-col gap-3 overflow-y-auto px-4 py-4">
        {conversation.messages.map((message) => {
          const mine = message.senderId === self.id;
          return (
            <div key={message.id} className={cx("flex max-w-[85%] flex-col", mine ? "self-end items-end" : "self-start")}>
              <p className={cx(
                "rounded-2xl px-3.5 py-2 text-[15px] leading-6",
                mine ? "rounded-br-md bg-[#0f6e6b] text-white" : `rounded-bl-md ${ui.soft}`,
              )}>
                {message.text}
              </p>
              <span className={`mt-1 text-[11px] ${ui.muted}`}>{message.time}</span>
            </div>
          );
        })}
      </div>
      <form onSubmit={submit} className={`flex shrink-0 items-center gap-2 border-t px-3 py-3 pb-[calc(0.75rem+4.5rem)] md:pb-3 ${ui.line}`}>
        <label className="min-w-0 flex-1">
          <span className="sr-only">Message</span>
          <input
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="Write a message"
            className={`w-full rounded-full border bg-transparent px-4 py-2.5 text-[15px] outline-none focus:border-[#0f6e6b] ${ui.line}`}
          />
        </label>
        <button type="submit" disabled={!text.trim()} className={`rounded-full px-4 py-2 text-[14px] font-bold ${ui.accentBg} disabled:opacity-40`}>
          Send
        </button>
      </form>
    </div>
  );
}
