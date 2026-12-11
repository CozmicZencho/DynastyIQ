import { Channel, invoke as tauriInvoke, isTauri, type InvokeArgs } from "@tauri-apps/api/core";

/** True when running inside the desktop app; false in a plain browser or in tests. */
export function inDesktopApp(): boolean {
  return isTauri();
}

/** What kind of problem the backend reported. Matches `AppError::kind` in Rust. */
export type CommandErrorKind =
  | "path"
  | "validation"
  | "not_found"
  | "duplicate"
  | "conflict"
  | "database"
  | "backup"
  | "io"
  | "unavailable"
  | "unknown";

/** An error from a backend command, with a message that can be shown to the user as-is. */
export class CommandError extends Error {
  readonly kind: CommandErrorKind;
  /** For validation errors: the input field that needs fixing. */
  readonly field?: string;

  constructor(message: string, kind: CommandErrorKind, field?: string) {
    super(message);
    this.name = "CommandError";
    this.kind = kind;
    this.field = field;
  }
}

/** Turns whatever a Rust command rejected with into a `CommandError`. */
export function toCommandError(command: string, error: unknown): CommandError {
  if (typeof error === "string") return new CommandError(error, "unknown");
  if (error && typeof error === "object" && typeof (error as { message?: unknown }).message === "string") {
    const { message, kind, field } = error as { message: string; kind?: unknown; field?: unknown };
    return new CommandError(
      message,
      typeof kind === "string" ? (kind as CommandErrorKind) : "unknown",
      typeof field === "string" ? field : undefined,
    );
  }
  return new CommandError(`Command "${command}" failed.`, "unknown");
}

/**
 * Calls a Rust command. All frontend-to-backend calls go through this one
 * function so errors are reported the same way everywhere. `args` is named
 * arguments, or raw bytes for a command that reads its request body.
 */
export async function invoke<T>(command: string, args?: InvokeArgs): Promise<T> {
  if (!inDesktopApp()) {
    throw new CommandError(`"${command}" is only available in the DynastyIQ desktop app.`, "unavailable");
  }
  try {
    return await tauriInvoke<T>(command, args);
  } catch (error) {
    throw toCommandError(command, error);
  }
}

/**
 * A channel a command can send several messages through, such as download progress.
 * Outside the desktop app it is a plain placeholder, and `invoke` refuses the call anyway.
 */
export function channel<T>(onMessage: (message: T) => void): Channel<T> | null {
  if (!inDesktopApp()) return null;
  const result = new Channel<T>();
  result.onmessage = onMessage;
  return result;
}
