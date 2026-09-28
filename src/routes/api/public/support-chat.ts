import { createFileRoute } from "@tanstack/react-router";
import { handleSupportChat } from "@/lib/ai/support-chat.server";

export const Route = createFileRoute("/api/public/support-chat")({
  server: { handlers: { POST: ({ request }) => handleSupportChat(request) } },
});
