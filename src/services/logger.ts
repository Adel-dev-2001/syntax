const SENSITIVE_PATTERN =
  /(AIza[0-9A-Za-z_-]{20,}|AQ\.[0-9A-Za-z._-]{20,}|([?&])key=[^&\s]+|x-goog-api-key:\s*\S+)/gi;

function redact(input: unknown): unknown {
  if (typeof input !== 'string') return input;
  return input.replace(SENSITIVE_PATTERN, '[REDACTED]');
}

function formatArgs(args: unknown[]): unknown[] {
  return args.map(redact);
}

/**
 * Lightweight logger that suppresses debug/warning chatter in production builds
 * and redacts key-shaped tokens before forwarding messages to the console.
 */
export const logger = {
  devWarn(message: string, ...args: unknown[]): void {
    if (import.meta.env.DEV) {
      console.warn(redact(message), ...formatArgs(args));
    }
  },

  warn(message: string, ...args: unknown[]): void {
    if (import.meta.env.DEV) {
      console.warn(redact(message), ...formatArgs(args));
    }
  },

  error(message: string, ...args: unknown[]): void {
    console.error(redact(message), ...formatArgs(args));
  },
};
