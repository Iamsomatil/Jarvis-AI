import { z } from "zod";
import { executeNative, nativeAvailable } from "@/lib/desktop/native";
import * as store from "@/lib/memory/db";
import { settingsSchema } from "@/lib/config/settings";
const memoryOutput = z.object({
  id: z.string().uuid(),
  category: z.enum(["note", "preference", "project", "personal"]),
  content: z.string(),
  createdAt: z.string(),
});
const taskOutput = z.object({
  id: z.string().uuid(),
  title: z.string(),
  completed: z.number().int(),
  createdAt: z.string(),
});
const text = z.string().trim().min(1).max(2000);
const id = z.string().uuid();
function define<T extends z.ZodType>(
  description: string,
  input: T,
  output: z.ZodType,
  permissions: string[],
  confirmation: boolean,
  execute: (args: z.infer<T>) => unknown,
) {
  return {
    description,
    input,
    output,
    permissions,
    confirmation,
    errorHandling: "Return a safe error result; never claim success.",
    execute: (args: unknown) => execute(input.parse(args)),
  };
}
export const registry = {
  open_finder: define(
    "Open Finder on the Mac. Requires user confirmation in JARVIS and macOS.",
    z.object({}).strict(),
    z.object({ success: z.boolean(), target: z.string() }).strict(),
    ["native:launch"],
    true,
    () => executeNative("open_finder", {}),
  ),
  launch_application: define(
    "Launch an installed allowlisted Mac application, after user approval.",
    z
      .object({
        bundleId: z.enum([
          "com.apple.finder",
          "com.apple.Safari",
          "com.apple.TextEdit",
          "com.apple.calculator",
          "com.apple.Notes",
        ]),
      })
      .strict(),
    z.object({ success: z.boolean(), target: z.string() }).strict(),
    ["native:launch"],
    true,
    (args) => executeNative("launch_application", args),
  ),
  open_documents: define(
    "Open the Documents folder explicitly selected by the user in macOS.",
    z.object({}).strict(),
    z.object({ success: z.boolean(), target: z.string() }).strict(),
    ["native:documents"],
    true,
    () => executeNative("open_documents", {}),
  ),
  current_datetime: define(
    "Get the current date and time.",
    z.object({}).strict(),
    z.object({ iso: z.string(), local: z.string(), timeZone: z.string() }),
    ["clock:read"],
    false,
    () => ({
      iso: new Date().toISOString(),
      local: new Date().toLocaleString("en", {
        timeZone: store.getSettings().timeZone,
      }),
      timeZone: store.getSettings().timeZone,
    }),
  ),
  create_note: define(
    "Save a note explicitly requested by the user.",
    z.object({ content: text }).strict(),
    memoryOutput,
    ["memory:write"],
    false,
    ({ content }) => store.addMemory("note", content),
  ),
  retrieve_notes: define(
    "Retrieve saved notes.",
    z.object({}).strict(),
    z.array(memoryOutput),
    ["memory:read"],
    false,
    () =>
      store.getSettings().memoryEnabled
        ? store.memories().filter((m) => m.category === "note")
        : [],
  ),
  create_task: define(
    "Create a local task requested by the user.",
    z.object({ title: text }).strict(),
    taskOutput,
    ["tasks:write"],
    false,
    ({ title }) => store.addTask(title),
  ),
  retrieve_tasks: define(
    "Retrieve local tasks.",
    z.object({}).strict(),
    z.array(taskOutput),
    ["tasks:read"],
    false,
    () => store.tasks(),
  ),
  complete_task: define(
    "Complete a task by ID.",
    z.object({ id }).strict(),
    z.object({ updated: z.boolean() }),
    ["tasks:write"],
    false,
    ({ id }) => store.completeTask(id),
  ),
  delete_task: define(
    "Request confirmation to delete a task.",
    z.object({ id }).strict(),
    z.object({ deleted: z.boolean() }),
    ["tasks:delete"],
    true,
    ({ id }) => store.deleteTask(id),
  ),
  search_memories: define(
    "Search relevant saved memories.",
    z.object({ query: text }).strict(),
    z.array(memoryOutput),
    ["memory:read"],
    false,
    ({ query }) => store.relevantMemories(query),
  ),
  remember: define(
    "Save explicitly authorized information.",
    z
      .object({
        category: z.enum(["preference", "project", "personal"]),
        content: text,
      })
      .strict(),
    memoryOutput,
    ["memory:write"],
    false,
    ({ category, content }) => store.addMemory(category, content),
  ),
  update_preferences: define(
    "Request confirmation to update name, language, timezone, or response style.",
    z
      .object({
        name: z.string().min(1).max(60).optional(),
        language: z.string().min(2).max(35).optional(),
        timeZone: z.string().optional(),
        style: z.enum(["balanced", "concise", "detailed"]).optional(),
      })
      .strict(),
    settingsSchema,
    ["settings:write"],
    true,
    (args) => store.saveSettings({ ...store.getSettings(), ...args }),
  ),
};
export type ToolName = keyof typeof registry;
export const toolDefinitions = Object.entries(registry)
  .filter(
    ([name]) =>
      !["open_finder", "launch_application", "open_documents"].includes(name) ||
      nativeAvailable(),
  )
  .map(([name, t]) => ({
    type: "function" as const,
    name,
    description: t.description,
    parameters: z.toJSONSchema(t.input),
    strict: false,
  }));
export function executeTool(name: string, args: unknown, confirmed = false) {
  if (!Object.hasOwn(registry, name)) return { error: "Tool unavailable." };
  const t = registry[name as ToolName];
  try {
    const validated = t.input.parse(args);
    if (t.confirmation && !confirmed)
      return { confirmation: store.pending(name, validated) };
    const result = t.execute(validated);
    if (result instanceof Promise)
      return result
        .then((value) => t.output.parse(value))
        .catch(() => ({ error: "Native action was declined or unavailable." }));
    return t.output.parse(result);
  } catch {
    return { error: "Tool failed: invalid input or operation unavailable." };
  }
}
