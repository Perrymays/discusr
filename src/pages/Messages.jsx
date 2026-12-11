import { Link } from "react-router-dom";
import { MenuButton } from "../components/Chrome";
import { Avatar } from "../components/Avatar";
import { useTitle } from "../useTitle";
import { ui, userById } from "../lib";
import { useApp } from "../state";

export default function Messages() {
  useTitle("Messages");
  const { conversations, users } = useApp();

  return (
    <div>
      <header className={`sticky top-0 z-20 flex h-[53px] items-center gap-2 border-b px-3 backdrop-blur-md ${ui.line} bg-white/90 dark:bg-black/80`}>
        <div className="md:hidden"><MenuButton /></div>
        <h1 className="text-[18px] font-bold md:px-1">Messages</h1>
      </header>
      {!conversations.length && (
        <p className={`px-6 py-16 text-center text-[15px] leading-6 ${ui.muted}`}>
          No messages yet. Open someone's profile and choose Message.
        </p>
      )}
      <ul>
        {conversations.map((conversation) => {
          const person = userById(users, conversation.participantId);
          const last = conversation.messages[conversation.messages.length - 1];
          if (!person || !last) return null;
          return (
            <li key={conversation.id}>
              <Link to={`/messages/${conversation.id}`} className={`flex gap-3 border-b px-4 py-3 ${ui.line} ${ui.hover}`}>
                <Avatar user={person} size={48} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="truncate font-bold">{person.name}</span>
                    <span className={`shrink-0 text-[13px] ${ui.muted}`}>{last.time}</span>
                  </span>
                  <span className={`block truncate text-[14px] ${ui.muted}`}>@{person.handle}</span>
                  <span className={`mt-0.5 block truncate text-[14px] ${conversation.unread ? "font-semibold" : ui.muted}`}>{last.text}</span>
                </span>
                {conversation.unread > 0 && <span className="mt-2 h-2.5 w-2.5 shrink-0 rounded-full bg-[#0f6e6b]" aria-label="Unread" />}
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
