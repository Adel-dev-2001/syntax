const SENSITIVE_PATTERN =
  /(AIza[0-9A-Za-z_-]{20,}|AQ\.[0-9A-Za-z._-]{20,}|([?&])key=[^&\s]+|x-goog-api-key:\s*\S+)/gi;

function redactString(value: string): string {
  return value.replace(SENSITIVE_PATTERN, '[REDACTED]');
}

function redact(input: unknown): unknown {
  if (typeof input === 'string') return redactString(input);
  if (input instanceof Error) {
    return `${input.name}: ${redactString(input.message)}`;
  }
  if (input && typeof input === 'object') {
    try {
      return redactString(JSON.stringify(input));
    } catch {
      return '[Unserializable object]';
    }
  }
  return input;
}

function formatArgs(args: unknown[]): unknown[] {
  return args.map(redact);
}

/**
 * Lightweight logger that suppresses debug/warning chatter in production builds
 * and redacts key-shaped tokens before forwarding messages to the console.
 */
export const logger = {
  warn(message: string, ...args: unknown[]): void {
    if (import.meta.env.DEV) {
      console.warn(redact(message), ...formatArgs(args));
    }
  },

  error(message: string, ...args: unknown[]): void {
    console.error(redact(message), ...formatArgs(args));
  },
};
