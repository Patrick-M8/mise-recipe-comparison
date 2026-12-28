import { createServer, type RequestListener } from "node:http";
import type { AddressInfo } from "node:net";
import { brotliCompressSync, gzipSync } from "node:zlib";
import { afterEach, describe, expect, it } from "vitest";
import { IngestionError } from "./errors";
import {
  fetchPublicHtml,
  requestPinnedPage,
  type FetchLimits,
  type PageResponse,
  type RequestPage,
  type ResolveTarget,
} from "./fetch-public-html";
import type { ResolvedTarget } from "./url-safety";

const limits: FetchLimits = {
  timeoutMs: 250,
  maxRedirects: 2,
  maxResponseBytes: 100,
};

const openServers: ReturnType<typeof createServer>[] = [];

afterEach(async () => {
  await Promise.all(
    openServers.splice(0).map(
      (server) =>
        new Promise<void>((resolve) => server.close(() => resolve())),
    ),
  );
});

async function localTarget(listener: RequestListener): Promise<ResolvedTarget> {
  const server = createServer(listener);
  openServers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  return {
    url: new URL(`http://public-recipe.test:${port}/recipe`),
    address: "127.0.0.1",
    family: 4,
  };
}

async function expectCode(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toMatchObject({ code });
}

describe("fetchPublicHtml", () => {
  it("re-resolves and revalidates every redirect", async () => {
    const resolved: string[] = [];
    const resolveTarget: ResolveTarget = async (url) => {
      resolved.push(url);
      return {
        url: new URL(url),
        address: "93.184.216.34",
        family: 4,
      };
    };
    const responses: PageResponse[] = [
      { status: 302, location: "/final", body: "" },
      { status: 200, contentType: "text/html; charset=utf-8", body: "<html />" },
    ];
    const requestPage: RequestPage = async () => responses.shift()!;

    const result = await fetchPublicHtml("https://example.com/start", {
      limits,
      resolveTarget,
      requestPage,
    });

    expect(resolved).toEqual([
      "https://example.com/start",
      "https://example.com/final",
    ]);
    expect(result.finalUrl).toBe("https://example.com/final");
  });

  it("stops before requesting an unsafe redirect destination", async () => {
    let requests = 0;
    const resolveTarget: ResolveTarget = async (url) => {
      if (url.includes("private.example")) throw new IngestionError("UNSAFE_URL");
      return { url: new URL(url), address: "93.184.216.34", family: 4 };
    };
    const requestPage: RequestPage = async () => {
      requests += 1;
      return { status: 302, location: "http://private.example/", body: "" };
    };

    await expectCode(
      fetchPublicHtml("https://example.com/start", {
        limits,
        resolveTarget,
        requestPage,
      }),
      "UNSAFE_URL",
    );
    expect(requests).toBe(1);
  });

  it("enforces the redirect limit", async () => {
    const resolveTarget: ResolveTarget = async (url) => ({
      url: new URL(url),
      address: "93.184.216.34",
      family: 4,
    });
    const requestPage: RequestPage = async (target) => ({
      status: 302,
      location: `${target.url.pathname}/again`,
      body: "",
    });

    await expectCode(
      fetchPublicHtml("https://example.com/start", {
        limits,
        resolveTarget,
        requestPage,
      }),
      "TOO_MANY_REDIRECTS",
    );
  });

  it("shares a single wall-clock timeout budget across redirects", async () => {
    const observedTimeouts: number[] = [];
    const resolveTarget: ResolveTarget = async (url) => ({
      url: new URL(url),
      address: "93.184.216.34",
      family: 4,
    });
    const requestPage: RequestPage = async (_target, hopLimits) => {
      observedTimeouts.push(hopLimits.timeoutMs);
      await new Promise((resolve) => setTimeout(resolve, 60));
      return {
        status: 302,
        location: "/next",
        body: "",
      };
    };

    await expectCode(
      fetchPublicHtml("https://example.com/start", {
        limits: { timeoutMs: 80, maxRedirects: 3, maxResponseBytes: 100 },
        resolveTarget,
        requestPage,
      }),
      "FETCH_TIMEOUT",
    );
    expect(observedTimeouts.length).toBeGreaterThanOrEqual(1);
    expect(observedTimeouts[0]).toBeLessThanOrEqual(80);
  });
});

describe("requestPinnedPage limits", () => {
  it("rejects unsupported content before accepting the body", async () => {
    const target = await localTarget((_request, response) => {
      response.writeHead(200, { "Content-Type": "application/pdf" });
      response.end("not html");
    });
    await expectCode(requestPinnedPage(target, limits), "UNSUPPORTED_CONTENT");
  });

  it("stops a streamed response once it exceeds the byte limit", async () => {
    const target = await localTarget((_request, response) => {
      response.writeHead(200, { "Content-Type": "text/html" });
      response.end("x".repeat(limits.maxResponseBytes + 1));
    });
    await expectCode(requestPinnedPage(target, limits), "RESPONSE_TOO_LARGE");
  });

  it("decompresses bounded gzip and brotli HTML responses", async () => {
    const html = "<html><body><p>Compressed recipe</p></body></html>";
    const gzipTarget = await localTarget((_request, response) => {
      response.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Encoding": "gzip",
      });
      response.end(gzipSync(Buffer.from(html)));
    });
    const brTarget = await localTarget((_request, response) => {
      response.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Encoding": "br",
      });
      response.end(brotliCompressSync(Buffer.from(html)));
    });

    await expect(requestPinnedPage(gzipTarget, limits)).resolves.toMatchObject({
      status: 200,
      body: html,
    });
    await expect(requestPinnedPage(brTarget, limits)).resolves.toMatchObject({
      status: 200,
      body: html,
    });
  });

  it("rejects a compressed response whose decompressed body exceeds the byte limit", async () => {
    // Highly compressible payload: small compressed size, oversized expanded body.
    const compressed = gzipSync(Buffer.from("a".repeat(limits.maxResponseBytes * 50)));
    expect(compressed.byteLength).toBeLessThan(limits.maxResponseBytes);

    const target = await localTarget((_request, response) => {
      response.writeHead(200, {
        "Content-Type": "text/html",
        "Content-Encoding": "gzip",
      });
      response.end(compressed);
    });

    await expectCode(requestPinnedPage(target, limits), "RESPONSE_TOO_LARGE");
  });

  it("uses a wall-clock timeout", async () => {
    const target = await localTarget(() => {
      // Intentionally never send a response within the test limit.
    });
    await expectCode(
      requestPinnedPage(target, { ...limits, timeoutMs: 40 }),
      "FETCH_TIMEOUT",
    );
  });
});
