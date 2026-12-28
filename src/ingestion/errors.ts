export type IngestionErrorCode =
  | "IMPORT_DISABLED"
  | "INVALID_REQUEST"
  | "UNSAFE_URL"
  | "FETCH_FAILED"
  | "FETCH_TIMEOUT"
  | "TOO_MANY_REDIRECTS"
  | "UNSUPPORTED_CONTENT"
  | "RESPONSE_TOO_LARGE"
  | "RECIPE_NOT_FOUND";

const PUBLIC_MESSAGES: Record<IngestionErrorCode, string> = {
  IMPORT_DISABLED:
    "URL importing is not enabled on this deployment. You can still enter the ingredient list manually.",
  INVALID_REQUEST: "Enter a complete public recipe URL and try again.",
  UNSAFE_URL: "That URL cannot be fetched safely. Try another public recipe page.",
  FETCH_FAILED:
    "The recipe page could not be fetched. The site may be unavailable or may block automated requests.",
  FETCH_TIMEOUT: "The recipe page took too long to respond. Try again or enter it manually.",
  TOO_MANY_REDIRECTS: "The recipe page redirected too many times.",
  UNSUPPORTED_CONTENT: "That URL did not return a supported HTML recipe page.",
  RESPONSE_TOO_LARGE: "That recipe page is too large to import safely.",
  RECIPE_NOT_FOUND:
    "No structured recipe was found on that page. You can copy its ingredient list manually.",
};

export class IngestionError extends Error {
  constructor(
    readonly code: IngestionErrorCode,
    options?: { cause?: unknown },
  ) {
    super(PUBLIC_MESSAGES[code], options);
    this.name = "IngestionError";
  }
}

export function toIngestionError(error: unknown): IngestionError {
  return error instanceof IngestionError
    ? error
    : new IngestionError("FETCH_FAILED", { cause: error });
}

