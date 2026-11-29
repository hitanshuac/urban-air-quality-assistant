"use client";

import { useState, type FormEvent } from "react";
import { Send } from "lucide-react";
import type { AirQualitySnapshot, ChatResponse, UserProfile } from "@/lib/schemas";

interface GroundedChatTabProps {
  snapshot: AirQualitySnapshot | null;
  profile: UserProfile;
}

interface ChatEntry {
  role: "user" | "assistant";
  content: string;
  languageDetected?: ChatResponse["languageDetected"];
  citedNumbers?: string[];
}

const MAX_HISTORY_TURNS_SENT = 8;
const MAX_CITED_BADGES = 6;

const STARTER_CHIPS = [
  "Is it safe to open windows right now?",
  "Aaj bahar walk kab karu aur khidki kab kholu?",
  "How much CO2 can I save by switching commute?",
];

/** Grounded English & Hinglish assistant tab constrained strictly to active snapshot numbers. */
export default function GroundedChatTab({ snapshot, profile }: GroundedChatTabProps) {
  const [messages, setMessages] = useState<ChatEntry[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [contextKey, setContextKey] = useState(`${snapshot?.pincode ?? ""}:${profile.id}`);

  const nextKey = `${snapshot?.pincode ?? ""}:${profile.id}`;
  if (contextKey !== nextKey) {
    setContextKey(nextKey);
    setMessages([]);
    setError(null);
  }

  const sendMessage = async (text: string) => {
    const clean = text.trim();
    if (!clean || !snapshot || sending) return;
    setError(null);
    const historyPayload = messages.slice(-MAX_HISTORY_TURNS_SENT).map((m) => ({ role: m.role, content: m.content }));
    setMessages((prev) => [...prev, { role: "user", content: clean }]);
    setDraft("");
    setSending(true);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ snapshot, profile, history: historyPayload, message: clean }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? "Unable to answer right now.");
      }
      const data = (await res.json()) as ChatResponse;
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: data.reply,
          languageDetected: data.languageDetected,
          citedNumbers: data.citedNumbers,
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send message.");
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendMessage(draft);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {STARTER_CHIPS.map((chip) => (
          <button
            key={chip}
            type="button"
            disabled={!snapshot || sending}
            onClick={() => void sendMessage(chip)}
            className="rounded-full border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-1.5 text-left text-xs font-semibold text-[#0F172A] hover:bg-[#EFF6FF] hover:border-[#BFDBFE] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] disabled:opacity-50"
          >
            {chip}
          </button>
        ))}
      </div>

      <div
        role="log"
        tabIndex={0}
        aria-label="Air quality assistant messages"
        className="min-h-[220px] max-h-[340px] space-y-2.5 overflow-y-auto rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]"
      >
        {messages.length === 0 ? (
          <p className="py-12 text-center text-xs text-[#475569]">
            Ask in English or Hinglish about live NAQI, window timing, masks, or school commute for PIN {snapshot?.pincode ?? "..."}.
          </p>
        ) : (
          messages.map((msg, idx) => (
            <div
              key={`${msg.role}-${idx}`}
              className={`rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed ${
                msg.role === "user"
                  ? "ml-6 border-[#BFDBFE] bg-[#EFF6FF] font-semibold text-[#1E3A8A]"
                  : "mr-4 border-[#E2E8F0] bg-[#FFFFFF] text-[#0F172A]"
              }`}
            >
              <p className="whitespace-pre-wrap">{msg.content}</p>
              {msg.role === "assistant" && msg.citedNumbers && msg.citedNumbers.length > 0 && (
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {msg.languageDetected && (
                    <span className="rounded border border-[#CBD5E1] bg-[#F8FAFC] px-1.5 py-0.5 text-[10px] font-bold uppercase text-[#475569]">
                      {msg.languageDetected}
                    </span>
                  )}
                  {msg.citedNumbers.slice(0, MAX_CITED_BADGES).map((num, nIdx) => (
                    <span
                      key={`${num}-${nIdx}`}
                      className="rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2 py-0.5 text-[10px] font-bold text-[#065F46] tabular-nums"
                    >
                      {num}
                    </span>
                  ))}
                </div>
              )}
            </div>
          ))
        )}
        {sending && (
          <div className="mr-4 h-12 animate-pulse rounded-xl border border-[#E2E8F0] bg-[#FFFFFF]" aria-busy="true" />
        )}
      </div>

      {error && (
        <p role="alert" className="text-xs font-semibold text-[#991B1B]">
          {error}
        </p>
      )}

      <form onSubmit={handleSubmit} className="flex items-center gap-2">
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Ask in English or Hinglish (e.g. Aaj mask pehne?)"
          aria-label="Ask a question about local air quality"
          disabled={!snapshot || sending}
          className="min-w-0 flex-1 rounded-full border border-[#CBD5E1] bg-[#FFFFFF] px-4 py-2 text-xs font-medium text-[#0F172A] placeholder:text-[#64748B] focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8] disabled:bg-[#F1F5F9]"
        />
        <button
          type="submit"
          disabled={!snapshot || sending || draft.trim().length === 0}
          aria-label="Send chat question"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-[#FFFFFF] hover:bg-[#1E40AF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] disabled:cursor-not-allowed disabled:bg-[#94A3B8]"
        >
          <Send className="h-3.5 w-3.5" aria-hidden="true" />
          Send
        </button>
      </form>
    </div>
  );
}

