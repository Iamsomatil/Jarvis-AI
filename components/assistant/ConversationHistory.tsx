"use client";
import { useEffect, useRef } from "react";
import { X, Volume2, MessageSquare, ArrowUpRight } from "lucide-react";
import type { Message } from "@/lib/types";
export function ConversationHistory({
  messages,
  onClose,
  onSpeak,
}: {
  messages: Message[];
  onClose: () => void;
  onSpeak: (text: string) => void;
}) {
  const bottom = useRef<HTMLDivElement>(null);
  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);
  return (
    <aside className="history-panel" aria-label="Conversation history">
      <div className="panel-heading">
        <div>
          <span className="eyebrow">YOUR SPACE</span>
          <h2>Conversation</h2>
        </div>
        <button
          className="icon-button"
          onClick={onClose}
          aria-label="Close history"
        >
          <X size={18} />
        </button>
      </div>
      <div className="history-body">
        {!messages.length ? (
          <div className="empty-state">
            <MessageSquare size={24} />
            <h3>A little context goes a long way.</h3>
            <p>
              Your conversations will appear here, ready to pick up where you
              left off.
            </p>
          </div>
        ) : (
          messages.map((m) => (
            <article key={m.id} className={"message " + m.role}>
              <div className="message-author">
                {m.role === "user" ? "YOU" : "JARVIS"}
                <span>
                  {new Date(m.createdAt).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              </div>
              <p>{m.content || "Connecting…"}</p>
              <div className="message-actions">
                {m.status !== "complete" && <span>{m.status}</span>}
                {m.role === "assistant" && m.content && (
                  <button
                    aria-label="Read response aloud"
                    onClick={() => onSpeak(m.content)}
                  >
                    <Volume2 size={13} /> Listen
                  </button>
                )}
              </div>
            </article>
          ))
        )}
        <div ref={bottom} />
      </div>
      <div className="panel-foot">
        <ArrowUpRight size={13} /> Stored privately in your local database
      </div>
    </aside>
  );
}
