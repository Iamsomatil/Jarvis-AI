import type { AssistantState } from "./types";
export type Machine = {
  ready: boolean;
  online: boolean;
  listening: boolean;
  transcribing: boolean;
  generating: boolean;
  playing: boolean;
  executing: boolean;
  error: boolean;
};
export const initialMachine: Machine = {
  ready: false,
  online: true,
  listening: false,
  transcribing: false,
  generating: false,
  playing: false,
  executing: false,
  error: false,
};
export function stateOf(m: Machine): AssistantState {
  if (!m.online) return "OFFLINE";
  if (!m.ready) return "INITIALIZING";
  if (m.listening) return "LISTENING";
  if (m.transcribing) return "TRANSCRIBING";
  if (m.playing) return "SPEAKING";
  if (m.executing) return "EXECUTING";
  if (m.generating) return "THINKING";
  if (m.error) return "ERROR";
  return "STANDBY";
}
export function machineReducer(
  m: Machine,
  e: Partial<Machine> | "reset",
): Machine {
  return e === "reset"
    ? { ...initialMachine, ready: true, online: m.online }
    : { ...m, ...e };
}
