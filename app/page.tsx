"use client";
import { useState, useEffect, useRef } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  Settings2,
  Mic,
  ArrowUp,
  Volume2,
  VolumeX,
  History,
  Plus,
  X,
  Square,
  Pause,
  Play,
  ArrowUpRight,
  CornerDownLeft,
  Sparkles,
  Check,
  FileText,
  ListTodo,
  Command,
} from "lucide-react";
import { useAssistant } from "@/hooks/useAssistant";
import { JarvisCore } from "@/components/assistant/JarvisCore";
import { AudioWaveform } from "@/components/assistant/AudioWaveform";
import { ConversationHistory } from "@/components/assistant/ConversationHistory";
import { SettingsPanel } from "@/components/assistant/SettingsPanel";
const labels = {
  INITIALIZING: "Initializing",
  STANDBY: "Ready when you are",
  LISTENING: "Listening to you",
  TRANSCRIBING: "Making sense of your words",
  THINKING: "Thinking it through",
  SPEAKING: "Speaking",
  EXECUTING: "Taking care of it",
  ERROR: "Needs your attention",
  OFFLINE: "You’re offline",
};
export default function Home() {
  const a = useAssistant();
  const [now, setNow] = useState<Date | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [text, setText] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const reduce = useReducedMotion();
  const busy =
    a.paused ||
    ["THINKING", "SPEAKING", "TRANSCRIBING", "EXECUTING", "LISTENING"].includes(
      a.state,
    );
  useEffect(() => {
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        input.current?.focus();
      }
      if (e.key === "Escape" && !settingsOpen) a.interrupt();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  });
  useEffect(() => {
    const handler = (event: Event) => {
      const command = (event as CustomEvent<string>).detail;
      if (command === "settings") setSettingsOpen(true);
      if (command === "stop") a.interrupt();
      if (command === "mute")
        void a
          .saveSettings({
            ...a.settings,
            voiceEnabled: !a.settings.voiceEnabled,
          })
          .catch(() => a.setError("Could not update voice settings."));
    };
    window.addEventListener("jarvis-desktop-command", handler);
    return () => window.removeEventListener("jarvis-desktop-command", handler);
  });
  useEffect(() => {
    const host = (
      window as typeof window & {
        webkit?: {
          messageHandlers?: {
            jarvisStatus?: { postMessage: (value: unknown) => void };
          };
        };
      }
    ).webkit?.messageHandlers?.jarvisStatus;
    const publish = () =>
      host?.postMessage({
        state: a.state,
        voiceEnabled: a.settings.voiceEnabled,
      });
    publish();
    const timer = host ? setInterval(publish, 3000) : undefined;
    return () => {
      if (timer) clearInterval(timer);
    };
  }, [a.state, a.settings.voiceEnabled]);
  const hour = now
    ? Number(
        new Intl.DateTimeFormat("en", {
          hour: "numeric",
          hour12: false,
          timeZone: a.settings.timeZone,
        }).format(now),
      )
    : 12;
  const greeting =
    hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const last = a.messages.filter((m) => m.role === "assistant").at(-1);
  const showReply = !!last?.content && !historyOpen;
  function send() {
    if (
      !text.trim() ||
      a.generating ||
      ["LISTENING", "TRANSCRIBING"].includes(a.state)
    )
      return;
    a.unlock();
    void a.submit(text);
    setText("");
  }
  function prompt(value: string) {
    setText(value);
    input.current?.focus();
  }
  return (
    <div
      className={
        "app-shell " +
        (a.settings.reducedMotion || reduce ? "reduced-motion" : "")
      }
    >
      <div className="ambient-light" />
      <div className="noise" />
      <header className="topbar">
        <a className="brand" href="/" aria-label="JARVIS home">
          <span className="brand-mark">
            <i />
            <i />
            <i />
          </span>
          <span>
            JARVIS<small>PERSONAL INTELLIGENCE</small>
          </span>
        </a>
        <div className="header-right">
          <div className="clock">
            <time suppressHydrationWarning>
              {now?.toLocaleTimeString("en-GB", {
                hour: "2-digit",
                minute: "2-digit",
                timeZone: a.settings.timeZone,
              }) ?? "—:—"}
            </time>
            <span>
              {now
                ?.toLocaleDateString("en-GB", {
                  day: "2-digit",
                  month: "short",
                  year: "numeric",
                  timeZone: a.settings.timeZone,
                })
                .toUpperCase() ?? "YOUR LOCAL TIME"}
            </span>
          </div>
          <div className="header-divider" />
          <button
            className="icon-button settings-trigger"
            aria-label="Open settings"
            onClick={() => setSettingsOpen(true)}
          >
            <Settings2 size={19} />
          </button>
        </div>
      </header>
      <main className={"main-stage " + (historyOpen ? "with-history" : "")}>
        <div className="session-label">
          <span className="small-cross">+</span> YOUR PERSONAL AI ASSISTANT{" "}
          <span className="small-cross">+</span>
        </div>
        <div className={"core-stage state-" + a.state.toLowerCase()}>
          <JarvisCore
            state={a.state}
            level={a.level}
            reducedMotion={a.settings.reducedMotion || !!reduce}
          />
        </div>
        <div className="assistant-content">
          <div
            className={"status-indicator " + a.state.toLowerCase()}
            role="status"
          >
            <i />
            {labels[a.state]}
            {a.settings.conversationMode && (
              <span className="mode-pill">CONVERSATION MODE</span>
            )}
          </div>
          <h1>
            {greeting}, <span>{a.settings.name}.</span>
          </h1>
          <p className="greeting-subtitle">How can I assist you today?</p>
          <AudioWaveform
            level={a.level}
            active={a.state === "LISTENING" || a.state === "SPEAKING"}
          />
          <AnimatePresence>
            {showReply && (
              <motion.div
                key={last.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className="live-response"
                aria-label="Latest response"
              >
                <p>{last.content}</p>
                <button
                  className="text-button"
                  onClick={() => setHistoryOpen(true)}
                >
                  View conversation <ArrowUpRight size={12} />
                </button>
              </motion.div>
            )}
          </AnimatePresence>
          {a.confirmations.map((c) => (
            <div className="action-confirmation" key={c.id}>
              <span>Confirm {c.name.replaceAll("_", " ")}?</span>
              <code>{JSON.stringify(c.args)}</code>
              <div>
                <button
                  className="secondary-button"
                  onClick={() =>
                    void a.confirm(c, false).catch((e) => a.setError(e.message))
                  }
                >
                  Cancel
                </button>
                <button
                  className="primary-button"
                  onClick={() =>
                    void a.confirm(c, true).catch((e) => a.setError(e.message))
                  }
                >
                  Confirm action <Check size={14} />
                </button>
              </div>
            </div>
          ))}
          {a.error && (
            <div className="error-banner" role="alert">
              <span>{a.error}</span>
              <button
                className="icon-button"
                aria-label="Dismiss error"
                onClick={() => a.setError("")}
              >
                <X size={14} />
              </button>
            </div>
          )}
          {a.speechError && (
            <div className="error-banner">
              <span>{a.speechError.error} Your text is still available.</span>
              <button className="text-button" onClick={() => a.retrySpeech()}>
                Retry voice
              </button>
              <button
                className="icon-button"
                aria-label="Dismiss voice error"
                onClick={a.silence}
              >
                <X size={13} />
              </button>
            </div>
          )}
          <div className="command-area">
            <form
              className={
                "command-input " +
                (a.state === "LISTENING" ? "is-listening" : "")
              }
              onSubmit={(e) => {
                e.preventDefault();
                send();
              }}
            >
              <span className="input-glyph">
                <Command size={17} />
              </span>
              <input
                ref={input}
                aria-label="Message JARVIS"
                placeholder={
                  a.state === "LISTENING"
                    ? "I’m listening. Speak naturally…"
                    : "Ask anything, or just start talking…"
                }
                value={text}
                onChange={(e) => setText(e.target.value)}
                maxLength={8000}
              />
              <button
                type="button"
                className={
                  "mic-button " + (a.state === "LISTENING" ? "listening" : "")
                }
                aria-label={
                  a.state === "LISTENING"
                    ? "Finish recording"
                    : "Start voice command"
                }
                title="Start or finish a voice turn"
                disabled={a.state === "INITIALIZING"}
                onClick={() => void a.startListening()}
              >
                {a.state === "LISTENING" ? (
                  <Square size={15} />
                ) : (
                  <Mic size={18} />
                )}
              </button>
              <span className="input-divider" />
              {busy && a.state !== "LISTENING" ? (
                <button
                  type="button"
                  className="submit-button stop"
                  aria-label="Stop response"
                  onClick={a.interrupt}
                >
                  <Square size={13} />
                </button>
              ) : (
                <button
                  type="submit"
                  className="submit-button"
                  disabled={!text.trim() || a.state === "INITIALIZING"}
                  aria-label="Send command"
                >
                  <ArrowUp size={19} />
                </button>
              )}
            </form>
            <div className="input-helper">
              <span>
                {a.state === "LISTENING" ? (
                  <>
                    <i className="recording-dot" />
                    Microphone on · pauses after silence
                  </>
                ) : (
                  <>
                    <Mic size={11} /> Tap to speak <i />{" "}
                    <CornerDownLeft size={11} /> Enter to send
                  </>
                )}
              </span>
              <span className="keyboard-hint">Ctrl K</span>
            </div>
          </div>
          {!a.messages.length && (
            <div className="suggestions" aria-label="Suggested commands">
              <button onClick={() => prompt("Help me plan my day")}>
                <Sparkles size={13} /> Plan my day
                <ArrowUpRight size={12} />
              </button>
              <button onClick={() => prompt("Create a note: ")}>
                <FileText size={13} /> Capture a thought
                <ArrowUpRight size={12} />
              </button>
              <button onClick={() => prompt("Show my tasks")}>
                <ListTodo size={13} /> What’s on my list?
                <ArrowUpRight size={12} />
              </button>
            </div>
          )}
          {busy && a.state !== "LISTENING" && (
            <div className="playback-controls">
              {(a.state === "SPEAKING" || a.paused) && (
                <button className="text-button" onClick={a.togglePause}>
                  {a.paused ? <Play size={12} /> : <Pause size={12} />}{" "}
                  {a.paused ? "Resume" : "Pause"}
                </button>
              )}
              <button className="text-button" onClick={a.interrupt}>
                <Square size={10} /> Stop <kbd>esc</kbd>
              </button>
            </div>
          )}
        </div>
        <div className="stage-caption">
          <span />
          <p>
            A little less friction.
            <br />
            <strong>A little more possibility.</strong>
          </p>
          <span />
        </div>
      </main>
      <footer className="bottom-bar">
        <div className="footer-left">
          <button
            className={"footer-button " + (historyOpen ? "selected" : "")}
            onClick={() => setHistoryOpen((v) => !v)}
          >
            <History size={15} />
            <span>Conversation</span>
            {!!a.messages.length && (
              <span className="count">{Math.ceil(a.messages.length / 2)}</span>
            )}
          </button>
          <span className="footer-separator" />
          <button
            className="footer-button"
            onClick={() => {
              a.interrupt();
              setHistoryOpen(false);
              setText("");
              input.current?.focus();
            }}
            title="Focus a new command"
          >
            <Plus size={15} />
            <span>New thought</span>
          </button>
        </div>
        <div className="footer-center">
          <span className="privacy-dot" />
          LOCAL FIRST <i /> PRIVATE BY DESIGN
        </div>
        <div className="footer-right">
          <button
            className="footer-button voice-toggle"
            aria-label={
              a.settings.voiceEnabled
                ? "Mute voice responses"
                : "Enable voice responses"
            }
            onClick={() =>
              void a
                .saveSettings({
                  ...a.settings,
                  voiceEnabled: !a.settings.voiceEnabled,
                })
                .catch((e) => a.setError(e.message))
            }
          >
            {a.settings.voiceEnabled ? (
              <Volume2 size={15} />
            ) : (
              <VolumeX size={15} />
            )}
            <span>Voice {a.settings.voiceEnabled ? "on" : "off"}</span>
          </button>
          <span className="version">V 1.0</span>
        </div>
      </footer>
      {!a.health?.grok.configured && a.health && (
        <button className="setup-chip" onClick={() => setSettingsOpen(true)}>
          <span /> Connect your intelligence <ArrowUpRight size={12} />
        </button>
      )}
      <AnimatePresence>
        {historyOpen && (
          <motion.div
            className="history-container"
            initial={{ x: 340, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 340, opacity: 0 }}
            transition={{ duration: reduce ? 0 : 0.25 }}
          >
            <ConversationHistory
              messages={a.messages}
              onClose={() => setHistoryOpen(false)}
              onSpeak={a.retrySpeech}
            />
          </motion.div>
        )}
      </AnimatePresence>
      {settingsOpen && (
        <SettingsPanel
          settings={a.settings}
          save={a.saveSettings}
          health={a.health}
          onClose={() => setSettingsOpen(false)}
          onClear={a.clearHistory}
          onPreview={() =>
            a.retrySpeech(
              `Hello ${a.settings.name}. All set. What shall we work on?`,
            )
          }
          metrics={a.metrics}
          refreshHealth={a.refreshHealth}
        />
      )}
    </div>
  );
}
