import { useEffect, useRef, useState } from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import ReactMarkdown from "react-markdown";
import { MessageCircle, Send, X } from "lucide-react";

const WA_NUMBER = "254758499393";
const WA_LINK = `https://wa.me/${WA_NUMBER}?text=${encodeURIComponent(
  "Hello Swafie Tech, I'd like help creating a Stockwise account.",
)}`;

// Brand WhatsApp colours are intentional here (recognisable chat identity).
const WA_GREEN = "#25D366";
const WA_DARK = "#075E54";

export function WhatsAppChat() {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const { messages, sendMessage, status, error } = useChat({
    transport: new DefaultChatTransport({ api: "/api/public/support-chat" }),
  });
  const busy = status === "submitted" || status === "streaming";

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, status]);

  const send = (text: string) => {
    const t = text.trim();
    if (!t || busy) return;
    sendMessage({ text: t });
    setInput("");
  };

  return (
    <>
      {open && (
        <div className="fixed bottom-24 right-4 z-50 flex h-[32rem] max-h-[calc(100vh-8rem)] w-[calc(100vw-2rem)] max-w-sm flex-col overflow-hidden rounded-2xl border bg-card shadow-2xl">
          <div className="flex items-center gap-3 px-4 py-3" style={{ background: WA_DARK, color: "#fff" }}>
            <div className="relative flex h-10 w-10 items-center justify-center rounded-full font-bold" style={{ background: WA_GREEN }}>
              ST
              <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2" style={{ background: WA_GREEN, borderColor: WA_DARK }} />
            </div>
            <div className="flex-1">
              <div className="font-semibold leading-tight">Swafie Support Team</div>
              <div className="text-xs opacity-90">● Online · replies instantly, 24/7</div>
            </div>
            <button aria-label="Close chat" onClick={() => setOpen(false)} className="opacity-80 hover:opacity-100">
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto bg-muted/40 p-3 text-sm">
            <div className="max-w-[85%] rounded-lg rounded-tl-none bg-card p-3 shadow-sm">
              Hi 👋 Karibu! I'm the Swafie assistant. Ask me about packages, prices, features or how to create an account.
            </div>
            {messages.length === 0 && (
              <div className="flex flex-wrap gap-2">
                {["What packages do you offer?", "How do I create an account?", "Does it support M-Pesa?"].map((q) => (
                  <button key={q} onClick={() => send(q)} className="rounded-full border bg-card px-3 py-1 text-xs hover:bg-accent">
                    {q}
                  </button>
                ))}
              </div>
            )}
            {messages.map((m) => {
              const text = m.parts.map((p) => (p.type === "text" ? p.text : "")).join("");
              if (!text) return null;
              return m.role === "user" ? (
                <div key={m.id} className="ml-auto max-w-[85%] rounded-lg rounded-tr-none p-3 shadow-sm" style={{ background: "#DCF8C6", color: "#111" }}>
                  {text}
                </div>
              ) : (
                <div key={m.id} className="prose prose-sm max-w-[85%] rounded-lg rounded-tl-none bg-card p-3 text-foreground shadow-sm dark:prose-invert [&_p]:my-1 [&_ul]:my-1">
                  <ReactMarkdown>{text}</ReactMarkdown>
                </div>
              );
            })}
            {status === "submitted" && (
              <div className="w-fit rounded-lg bg-card px-3 py-2 text-muted-foreground shadow-sm">typing…</div>
            )}
            {error && (
              <div className="rounded-lg border border-destructive/40 bg-card p-3 text-destructive">
                Sorry, the assistant is unavailable right now. Please chat with us on WhatsApp below.
              </div>
            )}
            <div ref={endRef} />
          </div>

          <a href={WA_LINK} target="_blank" rel="noopener noreferrer" className="flex items-center justify-center gap-2 py-2 text-sm font-medium" style={{ background: WA_GREEN, color: "#fff" }}>
            <MessageCircle className="h-4 w-4" /> Chat with a human on WhatsApp · 0758499393
          </a>
          <form onSubmit={(e) => { e.preventDefault(); send(input); }} className="flex items-center gap-2 border-t bg-card p-2">
            <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Type a message" className="flex-1 rounded-full border bg-background px-4 py-2 text-sm outline-none focus:ring-2 focus:ring-ring" />
            <button type="submit" disabled={busy || !input.trim()} aria-label="Send" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full disabled:opacity-50" style={{ background: WA_GREEN, color: "#fff" }}>
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>
      )}

      <button onClick={() => setOpen((o) => !o)} aria-label="Chat with Swafie support" className="fixed bottom-5 right-4 z-50 flex items-center gap-2 rounded-full px-4 py-3 font-medium shadow-xl transition hover:scale-105" style={{ background: WA_GREEN, color: "#fff" }}>
        <svg viewBox="0 0 24 24" className="h-6 w-6" fill="currentColor" aria-hidden><path d="M17.5 14.4c-.3-.1-1.8-.9-2-1s-.5-.1-.7.1-.8 1-.9 1.2-.3.2-.6.1a8 8 0 0 1-4-3.5c-.3-.5.3-.5.9-1.6.1-.2 0-.4 0-.5l-.9-2.2c-.2-.6-.5-.5-.7-.5h-.6a1.2 1.2 0 0 0-.8.4 3.5 3.5 0 0 0-1.1 2.6 6 6 0 0 0 1.3 3.2 13.9 13.9 0 0 0 5.3 4.7c2 .8 2.8.9 3.8.8.6-.1 1.8-.8 2.1-1.5s.3-1.3.2-1.5-.3-.2-.6-.3zM12 21.8a9.8 9.8 0 0 1-5-1.4l-.4-.2-3.7 1 1-3.6-.2-.4A9.8 9.8 0 1 1 12 21.8zm8.4-18.2A11.8 11.8 0 0 0 1.9 17.8L.2 24l6.4-1.7A11.8 11.8 0 0 0 24 12a11.7 11.7 0 0 0-3.6-8.4z"/></svg>
        <span className="hidden sm:inline">We're online</span>
        <span className="h-2 w-2 animate-pulse rounded-full bg-background" />
      </button>
    </>
  );
}
