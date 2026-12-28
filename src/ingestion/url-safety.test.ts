import { describe, expect, it } from "vitest";
import {
  isPublicIp,
  resolvePublicUrl,
  type LookupHost,
} from "./url-safety";

const publicLookup: LookupHost = async () => [
  { address: "93.184.216.34", family: 4 },
];

async function expectCode(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toMatchObject({ code });
}

describe("public IP classification", () => {
  it.each([
    "0.0.0.0",
    "10.1.2.3",
    "100.64.1.2",
    "127.0.0.1",
    "169.254.169.254",
    "172.16.0.1",
    "192.168.1.1",
    "198.18.0.1",
    "203.0.113.10",
    "224.0.0.1",
    "::",
    "::1",
    "::ffff:127.0.0.1",
    "fc00::1",
    "fe80::1",
    "2001:db8::1",
  ])("rejects non-public address %s", (address) => {
    expect(isPublicIp(address)).toBe(false);
  });

  it.each(["93.184.216.34", "8.8.8.8", "2606:4700:4700::1111"])(
    "accepts public address %s",
    (address) => {
      expect(isPublicIp(address)).toBe(true);
    },
  );
});

describe("resolvePublicUrl", () => {
  it("accepts HTTP and HTTPS public destinations", async () => {
    const result = await resolvePublicUrl("https://example.com/recipe", publicLookup);
    expect(result.url.toString()).toBe("https://example.com/recipe");
    expect(result.address).toBe("93.184.216.34");
  });

  it.each([
    "file:///etc/passwd",
    "ftp://example.com/recipe",
    "https://user:secret@example.com/recipe",
    "https://example.com:8443/recipe",
    "http://localhost/recipe",
    "http://printer.local/recipe",
    "http://127.0.0.1/recipe",
    "http://[::1]/recipe",
  ])("rejects unsafe URL %s", async (url) => {
    await expectCode(resolvePublicUrl(url, publicLookup), "UNSAFE_URL");
  });

  it("fails closed when any DNS result is non-public", async () => {
    const mixedLookup: LookupHost = async () => [
      { address: "93.184.216.34", family: 4 },
      { address: "10.0.0.8", family: 4 },
    ];
    await expectCode(
      resolvePublicUrl("https://example.com/recipe", mixedLookup),
      "UNSAFE_URL",
    );
  });

  it("rejects destinations that do not resolve", async () => {
    await expectCode(
      resolvePublicUrl("https://example.com/recipe", async () => []),
      "UNSAFE_URL",
    );
  });
});
