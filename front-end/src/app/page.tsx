import { Suspense } from "react";
import { ChatView } from "./chat-view";

export default function ChatPage() {
  // ChatView reads the conversation id from the URL (useSearchParams).
  return (
    <Suspense>
      <ChatView />
    </Suspense>
  );
}
