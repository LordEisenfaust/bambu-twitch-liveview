// What the server tells the pages, as a code the pages translate into the
// chosen Language (ADR 0003). Technical details travel as untranslated parameters.

export interface Message {
  /** A text key in the Language files, such as "error.printerUnreachable". */
  code: string;
  params?: Record<string, string | number>;
}

export function message(code: string, params?: Message["params"]): Message {
  return params ? { code, params } : { code };
}
