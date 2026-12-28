import { IngestionError } from "@/ingestion/errors";
import { importRecipeFromUrl } from "@/ingestion/import-recipe";
import type {
  ExtractRecipeErrorResponse,
  ExtractRecipeResponse,
} from "@/ingestion/types";

const MAX_REQUEST_BYTES = 4_096;

export const maxDuration = 10;

function isImporterEnabled(): boolean {
  return (
    process.env.NODE_ENV !== "production" ||
    process.env.RECIPE_URL_IMPORT_ENABLED === "true"
  );
}

function jsonResponse<T>(body: T, status: number): Response {
  return Response.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function errorStatus(error: IngestionError): number {
  switch (error.code) {
    case "IMPORT_DISABLED":
      return 503;
    case "INVALID_REQUEST":
    case "UNSAFE_URL":
      return 400;
    case "UNSUPPORTED_CONTENT":
      return 415;
    case "RESPONSE_TOO_LARGE":
      return 413;
    case "RECIPE_NOT_FOUND":
      return 422;
    case "FETCH_TIMEOUT":
      return 504;
    default:
      return 502;
  }
}

function errorResponse(error: IngestionError): Response {
  const body: ExtractRecipeErrorResponse = {
    error: { code: error.code, message: error.message },
  };
  return jsonResponse(body, errorStatus(error));
}

export async function POST(request: Request): Promise<Response> {
  if (!isImporterEnabled()) {
    return errorResponse(new IngestionError("IMPORT_DISABLED"));
  }

  const contentType = request.headers
    .get("content-type")
    ?.split(";", 1)[0]
    .trim()
    .toLowerCase();
  const declaredLength = Number(request.headers.get("content-length"));
  if (
    contentType !== "application/json" ||
    (Number.isFinite(declaredLength) && declaredLength > MAX_REQUEST_BYTES)
  ) {
    return errorResponse(new IngestionError("INVALID_REQUEST"));
  }

  let submittedUrl: string;
  try {
    const source = await request.text();
    if (Buffer.byteLength(source, "utf8") > MAX_REQUEST_BYTES) {
      throw new IngestionError("INVALID_REQUEST");
    }
    const body = JSON.parse(source) as Record<string, unknown>;
    if (typeof body.url !== "string") throw new IngestionError("INVALID_REQUEST");
    submittedUrl = body.url.trim();
  } catch (error) {
    return errorResponse(
      error instanceof IngestionError
        ? error
        : new IngestionError("INVALID_REQUEST", { cause: error }),
    );
  }

  try {
    const recipe = await importRecipeFromUrl(submittedUrl);
    const body: ExtractRecipeResponse = { recipe };
    return jsonResponse(body, 200);
  } catch (error) {
    return errorResponse(
      error instanceof IngestionError
        ? error
        : new IngestionError("FETCH_FAILED", { cause: error }),
    );
  }
}

