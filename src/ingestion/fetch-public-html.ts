import * as http from "node:http";
import * as https from "node:https";
import type { LookupFunction } from "node:net";
import type { Readable, Transform } from "node:stream";
import * as zlib from "node:zlib";
import { IngestionError, toIngestionError } from "./errors";
import {
  resolvePublicUrl,
  type ResolvedTarget,
} from "./url-safety";

export type FetchLimits = {
  timeoutMs: number;
  maxRedirects: number;
  maxResponseBytes: number;
};

export const DEFAULT_FETCH_LIMITS: FetchLimits = {
  timeoutMs: 7_500,
  maxRedirects: 3,
  maxResponseBytes: 2_500_000,
};

export type PageResponse = {
  status: number;
  location?: string;
  contentType?: string;
  body: string;
};

export type RequestPage = (
  target: ResolvedTarget,
  limits: FetchLimits,
) => Promise<PageResponse>;

export type ResolveTarget = (url: string) => Promise<ResolvedTarget>;

export type FetchPublicHtmlOptions = {
  limits?: FetchLimits;
  resolveTarget?: ResolveTarget;
  requestPage?: RequestPage;
};

export type FetchedHtml = {
  html: string;
  finalUrl: string;
};

function firstHeader(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export function isSupportedHtmlContentType(contentType: string | undefined): boolean {
  const mediaType = contentType?.split(";", 1)[0].trim().toLowerCase();
  return mediaType === "text/html" || mediaType === "application/xhtml+xml";
}

function createDecompressor(
  contentEncoding: string | undefined,
): Transform | null | "unsupported" {
  const normalized = contentEncoding?.trim().toLowerCase();
  if (!normalized || normalized === "identity") return null;
  if (normalized === "gzip" || normalized === "x-gzip") return zlib.createGunzip();
  if (normalized === "deflate") return zlib.createInflate();
  if (normalized === "br") return zlib.createBrotliDecompress();
  return "unsupported";
}

export const requestPinnedPage: RequestPage = (target, limits) =>
  new Promise((resolve, reject) => {
    const pinnedLookup: LookupFunction = (_hostname, options, callback) => {
      if (options.all) {
        callback(null, [{ address: target.address, family: target.family }]);
      } else {
        callback(null, target.address, target.family);
      }
    };

    const transport = target.url.protocol === "https:" ? https : http;
    const Agent = target.url.protocol === "https:" ? https.Agent : http.Agent;
    const agent = new Agent({ keepAlive: false, maxSockets: 1, lookup: pinnedLookup });
    let settled = false;

    const finish = (action: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(wallClockTimeout);
      agent.destroy();
      action();
    };

    const fail = (error: unknown) =>
      finish(() => reject(toIngestionError(error)));

    const request = transport.request(
      target.url,
      {
        agent,
        method: "GET",
        headers: {
          Accept: "text/html, application/xhtml+xml",
          "Accept-Encoding": "gzip, deflate, br, identity",
          "User-Agent": "MiseRecipeImporter/0.1",
        },
      },
      (response) => {
        const status = response.statusCode ?? 0;
        const location = firstHeader(response.headers.location);
        const contentType = firstHeader(response.headers["content-type"]);
        const contentEncoding = firstHeader(response.headers["content-encoding"]);
        const isRedirect = status >= 300 && status < 400;

        if (isRedirect) {
          response.resume();
          finish(() => resolve({ status, location, contentType, body: "" }));
          return;
        }

        if (!isSupportedHtmlContentType(contentType)) {
          response.destroy();
          fail(new IngestionError("UNSUPPORTED_CONTENT"));
          return;
        }

        const declaredLength = Number(firstHeader(response.headers["content-length"]));
        if (Number.isFinite(declaredLength) && declaredLength > limits.maxResponseBytes) {
          response.destroy();
          fail(new IngestionError("RESPONSE_TOO_LARGE"));
          return;
        }

        const decompressor = createDecompressor(contentEncoding);
        if (decompressor === "unsupported") {
          response.destroy();
          fail(new IngestionError("FETCH_FAILED"));
          return;
        }

        const chunks: Buffer[] = [];
        let receivedBytes = 0;
        let compressedBytes = 0;

        const abortTooLarge = () => {
          response.destroy();
          decompressor?.destroy();
          fail(new IngestionError("RESPONSE_TOO_LARGE"));
        };

        const bodyStream: Readable = decompressor ? response.pipe(decompressor) : response;

        if (decompressor) {
          response.on("data", (chunk: Buffer | string) => {
            const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
            compressedBytes += buffer.byteLength;
            if (compressedBytes > limits.maxResponseBytes) {
              abortTooLarge();
            }
          });
          response.once("error", fail);
        }

        bodyStream.on("data", (chunk: Buffer | string) => {
          const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          receivedBytes += buffer.byteLength;
          if (receivedBytes > limits.maxResponseBytes) {
            abortTooLarge();
            return;
          }
          chunks.push(buffer);
        });
        bodyStream.once("end", () => {
          finish(() =>
            resolve({
              status,
              location,
              contentType,
              body: Buffer.concat(chunks, receivedBytes).toString("utf8"),
            }),
          );
        });
        bodyStream.once("error", (error) => {
          response.destroy();
          fail(error);
        });
      },
    );

    const wallClockTimeout = setTimeout(() => {
      request.destroy();
      fail(new IngestionError("FETCH_TIMEOUT"));
    }, Math.max(1, limits.timeoutMs));

    request.once("error", (error) => {
      if (!settled) fail(error);
    });
    request.end();
  });

export async function fetchPublicHtml(
  submittedUrl: string,
  options: FetchPublicHtmlOptions = {},
): Promise<FetchedHtml> {
  const limits = options.limits ?? DEFAULT_FETCH_LIMITS;
  const resolveTarget = options.resolveTarget ?? resolvePublicUrl;
  const requestPage = options.requestPage ?? requestPinnedPage;
  const deadline = Date.now() + limits.timeoutMs;
  let currentUrl = submittedUrl;

  for (let redirectCount = 0; redirectCount <= limits.maxRedirects; redirectCount += 1) {
    if (Date.now() >= deadline) {
      throw new IngestionError("FETCH_TIMEOUT");
    }

    const target = await resolveTarget(currentUrl);
    const remainingMs = deadline - Date.now();
    if (remainingMs <= 0) {
      throw new IngestionError("FETCH_TIMEOUT");
    }

    const response = await requestPage(target, {
      ...limits,
      timeoutMs: remainingMs,
    });

    if (response.status >= 300 && response.status < 400) {
      if (!response.location || redirectCount === limits.maxRedirects) {
        throw new IngestionError("TOO_MANY_REDIRECTS");
      }

      try {
        currentUrl = new URL(response.location, target.url).toString();
      } catch {
        throw new IngestionError("FETCH_FAILED");
      }
      continue;
    }

    if (response.status < 200 || response.status >= 300) {
      throw new IngestionError("FETCH_FAILED");
    }
    if (!isSupportedHtmlContentType(response.contentType)) {
      throw new IngestionError("UNSUPPORTED_CONTENT");
    }

    return { html: response.body, finalUrl: target.url.toString() };
  }

  throw new IngestionError("TOO_MANY_REDIRECTS");
}

