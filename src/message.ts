// What the server tells the pages, as a code the pages translate into the
// chosen Language (ADR 0003). Technical details travel as untranslated
// parameters; a parameter can itself be a message, translated in turn.

export interface Message {
  /** A text key in the Language files, such as "error.printerUnreachable". */
  code: string;
  params?: Record<string, string | number | Message>;
}

/** A message for the pages; `params` fill the `{name}` placeholders of its text. */
export function message(code: string, params?: Message["params"]): Message {
  return params ? { code, params } : { code };
}

/** An error whose reason the pages can show in the chosen Language. */
export class MessageError extends Error {
  readonly reason: Message;
  constructor(reason: Message) {
    super(reason.code);
    this.reason = reason;
  }
}

/** Why something failed: its message if it has one, else its technical (untranslated) text. */
export function reasonOf(error: unknown): string | Message {
  if (error instanceof MessageError) return error.reason;
  return (error as Error)?.message ?? String(error);
}
