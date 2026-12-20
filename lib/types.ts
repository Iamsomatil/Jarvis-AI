export type AssistantState =
  | "INITIALIZING"
  | "STANDBY"
  | "LISTENING"
  | "TRANSCRIBING"
  | "THINKING"
  | "SPEAKING"
  | "EXECUTING"
  | "ERROR"
  | "OFFLINE";
export interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  status: "complete" | "interrupted" | "error";
  createdAt: string;
}
export interface Memory {
  id: string;
  category: "preference" | "project" | "personal" | "note";
  content: string;
  createdAt: string;
}
export interface Task {
  id: string;
  title: string;
  completed: number;
  createdAt: string;
}
export interface Confirmation {
  id: string;
  name: string;
  args: Record<string, unknown>;
  expiresAt: number;
}
export interface ServiceHealth {
  configured: boolean;
  verifiedAt: string | null;
  lastError: string | null;
}
export interface Health {
  desktop?: boolean;
  grok: ServiceHealth;
  fish: ServiceHealth;
  missing: string[];
  models: string[];
  version: string;
}
