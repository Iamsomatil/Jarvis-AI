"use client";
import { useEffect, useReducer, useRef, useState, useCallback } from "react";
import {
  initialMachine,
  machineReducer,
  stateOf,
} from "@/lib/assistant-machine";
import { defaultSettings, type Settings } from "@/lib/config/settings";
import type { Message, Health, Confirmation } from "@/lib/types";
import { AudioQueue } from "@/lib/voice/audio-queue";
import { splitSpeech } from "@/lib/voice/sentences";
import { readEvents } from "@/lib/sse";
import { useMicrophone } from "./useMicrophone";
export async function api<T>(
  path: string,
  method = "GET",
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const r = await fetch("/api/" + path, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    signal,
  });
  const data = await r.json();
  if (!r.ok) throw Error(data.error ?? "Request failed.");
  return data;
}
export function useAssistant() {
  const [machine, dispatch] = useReducer(machineReducer, initialMachine);
  const state = stateOf(machine);
  const [settings, setSettings] = useState<Settings>(defaultSettings);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const [health, setHealth] = useState<Health | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const [error, setError] = useState("");
  const [speechError, setSpeechError] = useState<{
    text: string;
    error: string;
  } | null>(null);
  const [level, setLevel] = useState(0);
  const [confirmations, setConfirmations] = useState<Confirmation[]>([]);
  const [paused, setPaused] = useState(false);
  const [metrics, setMetrics] = useState<Record<string, number>>({});
  const [recognized, setRecognized] = useState("");
  const queue = useRef<AudioQueue | null>(null);
  const controller = useRef<AbortController | null>(null);
  const turn = useRef(0);
  const busy = useRef(false);
  const recording = useRef(false);
  const mounted = useRef(false);
  const conversation = useRef(false);
  const nextListen = useRef<() => void>(() => {});
  const voicePending = useRef(false);
  const speechFailed = useRef(false);
  const turnStarted = useRef(0);
  const heardAudio = useRef(false);
  const mic = useMicrophone(useCallback((v: number) => setLevel(v), []));
  const micRef = useRef(mic);
  micRef.current = mic;
  const refreshHealth = useCallback(
    () =>
      api<Health>("health")
        .then(setHealth)
        .catch(() => {}),
    [],
  );
  useEffect(() => {
    mounted.current = true;
    const q = new AudioQueue();
    queue.current = q;
    q.onPlaying = (playing) => {
      dispatch({ playing });
      if (playing && !heardAudio.current && turnStarted.current) {
        heardAudio.current = true;
        setMetrics((m) => ({
          ...m,
          firstAudio: performance.now() - turnStarted.current,
        }));
      }
    };
    q.onLevel = setLevel;
    q.onError = (text, error) => {
      speechFailed.current = true;
      voicePending.current = false;
      setSpeechError({ text, error });
    };
    q.onIdle = () => {
      if (!busy.current && voicePending.current && conversation.current) {
        voicePending.current = false;
        setTimeout(() => {
          if (conversation.current && !busy.current && !recording.current)
            nextListen.current();
        }, 250);
      }
    };
    const online = () => dispatch({ online: navigator.onLine });
    online();
    window.addEventListener("online", online);
    window.addEventListener("offline", online);
    Promise.all([
      api<Settings>("settings"),
      api<Message[]>("history"),
      api<Health>("health"),
    ])
      .then(([s, m, h]) => {
        if (!mounted.current) return;
        setSettings(s);
        setMessages(m);
        setHealth(h);
        dispatch({ ready: true });
      })
      .catch(() => {
        setError("Could not load local storage. Reload JARVIS to reconnect.");
        dispatch({ ready: true, error: true });
      });
    return () => {
      mounted.current = false;
      controller.current?.abort();
      q.dispose();
      window.removeEventListener("online", online);
      window.removeEventListener("offline", online);
    };
  }, []);
  useEffect(() => {
    queue.current?.setVolume(settings.volume);
    if (!settings.voiceEnabled) {
      queue.current?.stop();
      voicePending.current = false;
    }
    if (!settings.conversationMode) conversation.current = false;
  }, [settings.volume, settings.voiceEnabled, settings.conversationMode]);
  function interrupt() {
    turn.current++;
    controller.current?.abort();
    controller.current = null;
    busy.current = false;
    recording.current = false;
    voicePending.current = false;
    conversation.current = false;
    mic.stop(true);
    queue.current?.stop();
    setPaused(false);
    dispatch("reset");
  }
  function silence() {
    setSpeechError(null);
    queue.current?.stop();
    voicePending.current = false;
    conversation.current = false;
    setPaused(false);
  }
  async function submit(text: string) {
    text = text.trim();
    if (!text || busy.current) return;
    const continueConversation = conversation.current;
    interrupt();
    conversation.current = continueConversation;
    const current = ++turn.current;
    const abort = new AbortController();
    controller.current = abort;
    busy.current = true;
    setError("");
    setSpeechError(null);
    speechFailed.current = false;
    setRecognized("");
    dispatch({ generating: true, error: false });
    const id = crypto.randomUUID();
    const start = performance.now();
    turnStarted.current = start;
    heardAudio.current = false;
    let speechBuffer = "";
    let reply = "";
    let first = true;
    let failed = false;
    let done = false;
    setMessages((ms) => [
      ...ms,
      {
        id,
        role: "user",
        content: text,
        status: "complete",
        createdAt: new Date().toISOString(),
      },
      {
        id: id + "-reply",
        role: "assistant",
        content: "",
        status: "interrupted",
        createdAt: new Date().toISOString(),
      },
    ]);
    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, text }),
        signal: abort.signal,
      });
      if (!response.ok) throw Error((await response.json()).error);
      if (!response.body) throw Error("No response stream.");
      voicePending.current = settingsRef.current.voiceEnabled;
      await readEvents(
        response.body,
        (event, data) => {
          if (current !== turn.current) return;
          const d = data as {
            text?: string;
            state?: string;
            error?: string;
            result?: { confirmation?: Confirmation };
          };
          if (event === "delta" && d.text) {
            if (first) {
              first = false;
              setMetrics((m) => ({
                ...m,
                firstToken: performance.now() - start,
              }));
            }
            reply += d.text;
            setMessages((ms) =>
              ms.map((m) =>
                m.id === id + "-reply" ? { ...m, content: reply } : m,
              ),
            );
            if (settingsRef.current.voiceEnabled && !speechFailed.current) {
              speechBuffer += d.text;
              const { segments, rest } = splitSpeech(speechBuffer);
              speechBuffer = rest;
              for (const s of segments)
                queue.current?.enqueue(s, settingsRef.current.speed);
            }
          }
          if (event === "state")
            dispatch({ executing: d.state === "EXECUTING" });
          if (event === "tool" && d.result?.confirmation) {
            setConfirmations((cs) => [...cs, d.result!.confirmation!]);
          }
          if (event === "error") {
            failed = true;
            throw Error(d.error);
          }
          if (event === "done") done = true;
        },
        abort.signal,
      );
      if (!done) throw Error("Connection ended before the response completed.");
      if (current !== turn.current) return;
      if (settingsRef.current.voiceEnabled && !speechFailed.current) {
        const { segments } = splitSpeech(speechBuffer, true);
        for (const s of segments)
          queue.current?.enqueue(s, settingsRef.current.speed);
      }
      setMessages((ms) =>
        ms.map((m) =>
          m.id === id + "-reply" ? { ...m, status: "complete" } : m,
        ),
      );
      setMetrics((m) => ({ ...m, total: performance.now() - start }));
    } catch (err) {
      failed = true;
      if (current === turn.current && !abort.signal.aborted) {
        setError(err instanceof Error ? err.message : "Request failed.");
        dispatch({ error: true });
        setMessages((ms) =>
          ms.map((m) =>
            m.id === id + "-reply" ? { ...m, status: "error" } : m,
          ),
        );
      }
    } finally {
      if (current === turn.current) {
        busy.current = false;
        dispatch({ generating: false, executing: false });
        void refreshHealth();
        if (failed) {
          voicePending.current = false;
          conversation.current = false;
        } else if (!queue.current?.busy && conversation.current) {
          voicePending.current = false;
          setTimeout(() => {
            if (conversation.current && !busy.current && !recording.current)
              nextListen.current();
          }, 250);
        }
      }
    }
  }
  async function startListening() {
    if (recording.current) {
      mic.stop();
      recording.current = false;
      dispatch({ listening: false, transcribing: true });
      return;
    }
    if (
      (busy.current || queue.current?.busy) &&
      !settingsRef.current.interruptOnMic
    ) {
      setError("Stop the current response before using the microphone.");
      return;
    }
    interrupt();
    const current = ++turn.current;
    recording.current = true;
    conversation.current = settingsRef.current.conversationMode;
    setError("");
    setRecognized("");
    dispatch({ listening: true, error: false });
    queue.current?.unlock();
    try {
      if (
        !navigator.mediaDevices?.getUserMedia ||
        typeof MediaRecorder === "undefined"
      )
        throw Error(
          "Microphone recording is unavailable. Use a secure browser context or type a command.",
        );
      await mic.start(settingsRef.current.microphoneId, async (blob) => {
        if (current !== turn.current) return;
        recording.current = false;
        if (!blob.size) {
          dispatch("reset");
          setError("No speech detected. Tap the microphone to try again.");
          conversation.current = false;
          return;
        }
        dispatch({ listening: false, transcribing: true });
        const ac = new AbortController();
        controller.current = ac;
        try {
          const form = new FormData();
          form.set(
            "audio",
            blob,
            "command." + (blob.type.includes("mp4") ? "m4a" : "webm"),
          );
          form.set("language", settingsRef.current.language);
          const started = performance.now();
          const r = await fetch("/api/transcribe", {
            method: "POST",
            body: form,
            signal: ac.signal,
          });
          const d = await r.json();
          if (current !== turn.current) return;
          if (!r.ok) throw Error(d.error);
          setMetrics((m) => ({
            ...m,
            transcription: performance.now() - started,
          }));
          setRecognized(d.text);
          dispatch({ transcribing: false });
          if (d.text?.trim()) await submit(d.text);
          else {
            conversation.current = false;
            setError("No speech was recognized. Please try again.");
          }
        } catch (e) {
          if (current === turn.current && !ac.signal.aborted) {
            conversation.current = false;
            setError(e instanceof Error ? e.message : "Transcription failed.");
            dispatch({ transcribing: false, error: true });
          }
        }
      });
    } catch (e) {
      recording.current = false;
      conversation.current = false;
      mic.stop(true);
      setError(e instanceof Error ? e.message : "Microphone access failed.");
      dispatch({ listening: false, error: true });
    }
  }
  nextListen.current = () => void startListening();
  async function saveSettings(value: Settings) {
    const saved = await api<Settings>("settings", "PUT", value);
    setSettings(saved);
    return saved;
  }
  async function confirm(c: Confirmation, approve: boolean) {
    const result = await api<{ result: unknown }>("confirmations", "POST", {
      id: c.id,
      approve,
    });
    setConfirmations((cs) => cs.filter((x) => x.id !== c.id));
    setMessages((ms) => [
      ...ms,
      {
        id: crypto.randomUUID(),
        role: "assistant",
        content: `${approve ? "Action result" : "Action cancelled"}: ${JSON.stringify(result.result)}`,
        status: "complete",
        createdAt: new Date().toISOString(),
      },
    ]);
    setSettings(await api<Settings>("settings"));
  }
  function retrySpeech(text?: string) {
    const value = text || speechError?.text;
    if (!value) return;
    queue.current?.unlock();
    speechFailed.current = false;
    setSpeechError(null);
    for (const segment of splitSpeech(value, true).segments)
      queue.current?.enqueue(segment, settingsRef.current.speed);
  }
  function togglePause() {
    setPaused(queue.current?.pause() ?? false);
  }
  async function clearHistory() {
    interrupt();
    await api("history", "DELETE");
    setMessages([]);
    setConfirmations([]);
  }
  return {
    state,
    generating: machine.generating,
    settings,
    saveSettings,
    health,
    refreshHealth,
    messages,
    error,
    setError,
    speechError,
    level,
    confirmations,
    confirm,
    paused,
    togglePause,
    metrics,
    recognized,
    submit,
    startListening,
    interrupt,
    silence,
    retrySpeech,
    clearHistory,
    unlock: () => queue.current?.unlock(),
  };
}
