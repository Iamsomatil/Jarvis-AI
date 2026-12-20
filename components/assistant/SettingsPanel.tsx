"use client";
import { useState, useEffect, useRef } from "react";
import {
  X,
  Check,
  Trash2,
  Plus,
  ChevronRight,
  Activity,
  SlidersHorizontal,
  Brain,
  Shield,
  Headphones,
} from "lucide-react";
import type { Settings } from "@/lib/config/settings";
import type { Health, Memory, Task } from "@/lib/types";
import { api } from "@/hooks/useAssistant";
const tabs = [
  ["general", "General", SlidersHorizontal],
  ["voice", "Voice", Headphones],
  ["intelligence", "Intelligence", Brain],
  ["privacy", "Privacy", Shield],
  ["system", "System", Activity],
] as const;
export function SettingsPanel({
  settings,
  save: propsSave,
  health,
  onClose,
  onClear,
  onPreview,
  metrics,
  refreshHealth,
}: {
  settings: Settings;
  save: (s: Settings) => Promise<Settings>;
  health: Health | null;
  onClose: () => void;
  onClear: () => Promise<void>;
  onPreview: () => void;
  metrics: Record<string, number>;
  refreshHealth: () => void;
}) {
  const [tab, setTab] = useState("general");
  const [draft, setDraft] = useState(settings);
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const [memories, setMemories] = useState<Memory[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [newMemory, setNewMemory] = useState("");
  const [category, setCategory] = useState<Memory["category"]>("note");
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [permission, setPermission] = useState("Not requested");
  const [clear, setClear] = useState(false);
  const [edit, setEdit] = useState<{ id: string; content: string } | null>(
    null,
  );
  const [deleteId, setDeleteId] = useState("");
  const [taskTitle, setTaskTitle] = useState("");
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    void load();
    if (navigator.mediaDevices?.enumerateDevices)
      void navigator.mediaDevices
        .enumerateDevices()
        .then((ds) => setDevices(ds.filter((d) => d.kind === "audioinput")))
        .catch(() => {});
    void navigator.permissions
      ?.query({ name: "microphone" as PermissionName })
      .then((p) => setPermission(p.state))
      .catch(() => {});
    const previous = document.activeElement as HTMLElement;
    root.current?.focus();
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "Tab") {
        const items = root.current?.querySelectorAll<HTMLElement>(
          'button:not(:disabled), input, select, textarea, [tabindex="0"]',
        );
        if (!items?.length) return;
        const first = items[0],
          last = items[items.length - 1];
        if (
          e.shiftKey &&
          (document.activeElement === first ||
            document.activeElement === root.current)
        ) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", handler);
    return () => {
      document.removeEventListener("keydown", handler);
      previous?.focus();
    };
  }, []);
  async function load() {
    try {
      const [m, t] = await Promise.all([
        api<Memory[]>("memories"),
        api<{ result: Task[] }>("tools", "POST", {
          name: "retrieve_tasks",
          args: {},
        }),
      ]);
      setMemories(m);
      setTasks(t.result);
    } catch (e) {
      setNotice(String(e));
    }
  }
  function change<K extends keyof Settings>(k: K, v: Settings[K]) {
    setDraft((s) => ({ ...s, [k]: v }));
    setNotice("");
  }
  async function action(fn: () => Promise<unknown>) {
    try {
      await fn();
      await load();
      setNotice("Saved.");
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Operation failed.");
    }
  }
  async function save() {
    setSaving(true);
    try {
      await saveSettings();
      setNotice("Preferences saved.");
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Could not save settings.");
    } finally {
      setSaving(false);
    }
  }
  async function saveSettings() {
    return await propsSave(draft);
  }
  // Labels use native form controls for keyboard and assistive-technology support.
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="settings-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        tabIndex={-1}
        ref={root}
      >
        <div className="settings-top">
          <div>
            <span className="eyebrow">MAKE IT YOURS</span>
            <h2 id="settings-title">Settings</h2>
          </div>
          <button
            className="icon-button"
            onClick={onClose}
            aria-label="Close settings"
          >
            <X size={19} />
          </button>
        </div>
        <div className="settings-layout">
          <nav className="settings-tabs" aria-label="Settings sections">
            {tabs.map(([key, label, Icon]) => (
              <button
                key={key}
                className={tab === key ? "selected" : ""}
                onClick={() => {
                  setTab(key);
                  setNotice("");
                }}
              >
                <Icon size={16} />
                {label}
                <ChevronRight size={13} />
              </button>
            ))}
          </nav>
          <div className="settings-content">
            {tab === "general" && (
              <>
                <h3>A more personal assistant.</h3>
                <p className="section-description">
                  The details that make JARVIS feel like yours.
                </p>
                <label className="field">
                  Your name
                  <input
                    value={draft.name}
                    maxLength={60}
                    onChange={(e) => change("name", e.target.value)}
                  />
                </label>
                <label className="field">
                  Preferred language
                  <select
                    value={draft.language}
                    onChange={(e) => change("language", e.target.value)}
                  >
                    <option value="en">English</option>
                    <option value="fr">French</option>
                    <option value="es">Spanish</option>
                    <option value="de">German</option>
                    <option value="pt">Portuguese</option>
                    <option value="zh">Chinese</option>
                    <option value="ja">Japanese</option>
                  </select>
                </label>
                <label className="field">
                  Time zone
                  <input
                    value={draft.timeZone}
                    onChange={(e) => change("timeZone", e.target.value)}
                    placeholder="Africa/Lagos"
                  />
                </label>
                <Toggle
                  title="Reduce motion"
                  detail="A quieter core with minimal movement."
                  checked={draft.reducedMotion}
                  onChange={(v) => change("reducedMotion", v)}
                />
                <Toggle
                  title="Conversation mode"
                  detail="After voice replies, listen again. The microphone remains visibly active. Stops on silence or errors."
                  checked={draft.conversationMode}
                  onChange={(v) => change("conversationMode", v)}
                />
              </>
            )}
            {tab === "voice" && (
              <>
                <h3>A familiar voice.</h3>
                <p className="section-description">
                  Your authorized Fish Audio voice, configured on the server.
                </p>
                <Toggle
                  title="Spoken responses"
                  detail="Read JARVIS’s answers aloud."
                  checked={draft.voiceEnabled}
                  onChange={(v) => change("voiceEnabled", v)}
                />
                <label className="field">
                  Speech speed <span>{draft.speed.toFixed(1)}×</span>
                  <input
                    type="range"
                    min="0.7"
                    max="1.5"
                    step="0.1"
                    value={draft.speed}
                    onChange={(e) => change("speed", +e.target.value)}
                  />
                </label>
                <label className="field">
                  Volume <span>{Math.round(draft.volume * 100)}%</span>
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.05"
                    value={draft.volume}
                    onChange={(e) => change("volume", +e.target.value)}
                  />
                </label>
                <label className="field">
                  Microphone
                  <select
                    value={draft.microphoneId}
                    onChange={(e) => change("microphoneId", e.target.value)}
                  >
                    <option value="">System default</option>
                    {devices.map((d, i) => (
                      <option key={d.deviceId || i} value={d.deviceId}>
                        {d.label || `Microphone ${i + 1}`}
                      </option>
                    ))}
                  </select>
                </label>
                <p className="fine-print">
                  Device names become available after you grant microphone
                  permission.
                </p>
                <Toggle
                  title="Interrupt on microphone"
                  detail="Stop speech and generation when starting a new voice turn."
                  checked={draft.interruptOnMic}
                  onChange={(v) => change("interruptOnMic", v)}
                />
                <button className="secondary-button" onClick={onPreview}>
                  <Headphones size={15} /> Preview saved voice settings
                </button>
                <p className="fine-print">
                  Preview sends a short synthesis request to Fish Audio.
                </p>
              </>
            )}
            {tab === "intelligence" && (
              <>
                <h3>Intelligence, with context.</h3>
                <p className="section-description">
                  Choose how JARVIS thinks and responds.
                </p>
                <label className="field">
                  Grok model
                  <select
                    value={draft.model}
                    onChange={(e) => change("model", e.target.value)}
                  >
                    <option value="">
                      Server default
                      {health?.models[0]
                        ? ` · ${health.models[0]}`
                        : " · not configured"}
                    </option>
                    {health?.models.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  Response style
                  <select
                    value={draft.style}
                    onChange={(e) =>
                      change("style", e.target.value as Settings["style"])
                    }
                  >
                    <option value="balanced">Balanced</option>
                    <option value="concise">Concise</option>
                    <option value="detailed">Detailed</option>
                  </select>
                </label>
                <Toggle
                  title="Persistent memory"
                  detail="Save explicitly authorized notes and preferences. When disabled, saved memories are excluded from model context."
                  checked={draft.memoryEnabled}
                  onChange={(v) => change("memoryEnabled", v)}
                />
                <div className="settings-note">
                  <Shield size={16} />
                  <p>
                    Only tools implemented on this device are available.
                    External services are not connected.
                  </p>
                </div>
                <h4>Tasks</h4>
                <div className="inline-form">
                  <input
                    aria-label="New task"
                    placeholder="Something to do…"
                    value={taskTitle}
                    onChange={(e) => setTaskTitle(e.target.value)}
                  />
                  <button
                    aria-label="Create task"
                    onClick={() =>
                      void action(async () => {
                        await api("tools", "POST", {
                          name: "create_task",
                          args: { title: taskTitle },
                        });
                        setTaskTitle("");
                      })
                    }
                  >
                    <Plus size={16} />
                  </button>
                </div>
                {tasks.map((t) => (
                  <div className="task-row" key={t.id}>
                    <button
                      className={"task-check " + (t.completed ? "done" : "")}
                      aria-label={`Complete ${t.title}`}
                      disabled={!!t.completed}
                      onClick={() =>
                        void action(() =>
                          api("tools", "POST", {
                            name: "complete_task",
                            args: { id: t.id },
                          }),
                        )
                      }
                    >
                      {!!t.completed && <Check size={12} />}
                    </button>
                    <span className={t.completed ? "completed" : ""}>
                      {t.title}
                    </span>
                    <button
                      className="icon-button"
                      aria-label={`Delete ${t.title}`}
                      onClick={() =>
                        void action(async () => {
                          const r = await api<{
                            result: { confirmation: { id: string } };
                          }>("tools", "POST", {
                            name: "delete_task",
                            args: { id: t.id },
                          });
                          setDeleteId(r.result.confirmation.id);
                        })
                      }
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
                {deleteId && (
                  <div className="confirm-inline">
                    Delete this task permanently?
                    <button
                      onClick={() =>
                        void action(async () => {
                          await api("confirmations", "POST", {
                            id: deleteId,
                            approve: true,
                          });
                          setDeleteId("");
                        })
                      }
                    >
                      Delete
                    </button>
                    <button
                      onClick={() => {
                        void api("confirmations", "POST", {
                          id: deleteId,
                          approve: false,
                        });
                        setDeleteId("");
                      }}
                    >
                      Keep
                    </button>
                  </div>
                )}
              </>
            )}
            {tab === "privacy" && (
              <>
                <h3>Your memory. Your control.</h3>
                <p className="section-description">
                  Stored on this device. Raw recordings are never saved.
                </p>
                <label className="field">
                  Conversation retention (days)
                  <input
                    type="number"
                    min="1"
                    max="3650"
                    value={draft.retentionDays}
                    onChange={(e) => change("retentionDays", +e.target.value)}
                  />
                </label>
                <h4>
                  Saved memories <span>{memories.length}</span>
                </h4>
                <div className="memory-form">
                  <select
                    aria-label="Memory category"
                    value={category}
                    onChange={(e) =>
                      setCategory(e.target.value as Memory["category"])
                    }
                  >
                    {["note", "preference", "project", "personal"].map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                  <div className="inline-form">
                    <input
                      aria-label="New memory"
                      placeholder="Something to remember…"
                      value={newMemory}
                      maxLength={2000}
                      onChange={(e) => setNewMemory(e.target.value)}
                    />
                    <button
                      aria-label="Save memory"
                      disabled={!newMemory.trim()}
                      onClick={() =>
                        void action(async () => {
                          await api("memories", "POST", {
                            category,
                            content: newMemory,
                          });
                          setNewMemory("");
                        })
                      }
                    >
                      <Plus size={16} />
                    </button>
                  </div>
                </div>
                {!memories.length && (
                  <p className="fine-print">
                    No memories yet. Ask JARVIS to remember something, or add a
                    note here.
                  </p>
                )}
                {memories.map((m) => (
                  <div className="memory-row" key={m.id}>
                    <span className="eyebrow">{m.category}</span>
                    {edit?.id === m.id ? (
                      <>
                        <textarea
                          aria-label="Edit memory content"
                          value={edit.content}
                          onChange={(e) =>
                            setEdit({ ...edit, content: e.target.value })
                          }
                        />
                        <button
                          className="text-button"
                          onClick={() =>
                            void action(async () => {
                              await api("memories", "PUT", edit);
                              setEdit(null);
                            })
                          }
                        >
                          Save changes
                        </button>
                      </>
                    ) : (
                      <p>{m.content}</p>
                    )}
                    <div>
                      <button
                        className="text-button"
                        onClick={() =>
                          setEdit({ id: m.id, content: m.content })
                        }
                      >
                        Edit
                      </button>
                      <button
                        className="text-button danger"
                        onClick={() =>
                          void action(() =>
                            api("memories", "DELETE", { id: m.id }),
                          )
                        }
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
                <div className="danger-zone">
                  <h4>Conversation history</h4>
                  <p className="fine-print">
                    Erase stored conversations. Notes, tasks and preferences
                    stay saved.
                  </p>
                  {clear ? (
                    <div className="confirm-inline">
                      Clear all conversations?
                      <button
                        onClick={() =>
                          void action(async () => {
                            await onClear();
                            setClear(false);
                          })
                        }
                      >
                        Clear permanently
                      </button>
                      <button onClick={() => setClear(false)}>Cancel</button>
                    </div>
                  ) : (
                    <button
                      className="secondary-button danger"
                      onClick={() => setClear(true)}
                    >
                      <Trash2 size={14} /> Clear history
                    </button>
                  )}
                </div>
                <div className="service-row">
                  <span>Microphone permission</span>
                  <span>{permission}</span>
                </div>
              </>
            )}
            {tab === "system" && (
              <>
                <h3>Behind the intelligence.</h3>
                <p className="section-description">
                  Connection state reflects configuration and actual requests.
                </p>
                {[
                  ["Grok", health?.grok],
                  ["Fish Audio", health?.fish],
                ].map(([name, s]) => {
                  const service = s as Health["grok"] | undefined;
                  return (
                    <div className="service-block" key={name as string}>
                      <div className="service-row">
                        <span>{name as string}</span>
                        <span className={service?.verifiedAt ? "good" : ""}>
                          {service?.lastError
                            ? "Request failed"
                            : service?.verifiedAt
                              ? "Verified"
                              : service?.configured
                                ? "Configured · unverified"
                                : "Setup required"}
                        </span>
                      </div>
                      {service?.verifiedAt && (
                        <p className="fine-print">
                          Last successful request:{" "}
                          {new Date(service.verifiedAt).toLocaleString()}
                        </p>
                      )}
                      {service?.lastError && (
                        <p className="fine-print danger">{service.lastError}</p>
                      )}
                    </div>
                  );
                })}
                <div className="service-row">
                  <span>Microphone</span>
                  <span>
                    {typeof navigator !== "undefined" && navigator.mediaDevices
                      ? health?.desktop
                        ? "Available in JARVIS"
                        : "Available in browser"
                      : "Unavailable"}
                  </span>
                </div>
                <div className="service-row">
                  <span>Application</span>
                  <span>JARVIS {health?.version ?? "1.0.0"}</span>
                </div>
                <button className="text-button" onClick={refreshHealth}>
                  Refresh status
                </button>
                {!!health?.missing.length && (
                  <div className="setup-guide">
                    <h4>Finish your setup</h4>
                    <p>
                      {health.desktop ? (
                        <>
                          Open JARVIS → Desktop Configuration in the macOS menu
                          bar. Save these values to Keychain, or import your
                          existing project:
                        </>
                      ) : (
                        <>
                          Create <code>.env.local</code> using{" "}
                          <code>.env.example</code>. Set these server-side
                          values, then restart:
                        </>
                      )}
                    </p>
                    <ul>
                      {health.missing.map((m) => (
                        <li key={m}>
                          <code>{m}</code>
                        </li>
                      ))}
                    </ul>
                    <p>Never enter credentials in a conversation.</p>
                  </div>
                )}
                <h4>Measured this session</h4>
                {Object.keys(metrics).length ? (
                  Object.entries(metrics).map(([name, ms]) => (
                    <div className="service-row" key={name}>
                      <span>
                        {(
                          {
                            firstToken: "Time to first token",
                            total: "Text response",
                            transcription: "Transcription",
                            firstAudio: "Time to first audio",
                          } as Record<string, string>
                        )[name] ?? name}
                      </span>
                      <span>{(ms / 1000).toFixed(2)} s</span>
                    </div>
                  ))
                ) : (
                  <p className="fine-print">
                    Timings appear after real requests.
                  </p>
                )}
                <p className="fine-print">
                  This is a private, single-user application. Keep it on
                  localhost or behind an authenticated private connection.
                </p>
              </>
            )}
          </div>
        </div>
        <footer className="settings-footer">
          <span role="status">
            {notice || "Your preferences, kept locally."}
          </span>
          <button
            className="primary-button"
            disabled={saving}
            onClick={() => void save()}
          >
            {saving ? "Saving…" : "Save preferences"}
            <Check size={14} />
          </button>
        </footer>
      </div>
    </div>
  );
}
function Toggle({
  title,
  detail,
  checked,
  onChange,
}: {
  title: string;
  detail: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="toggle-row">
      <span>
        <strong>{title}</strong>
        <small>{detail}</small>
      </span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <i aria-hidden="true" />
    </label>
  );
}
