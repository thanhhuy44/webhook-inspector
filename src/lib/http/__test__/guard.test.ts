// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

import {
  assertSafeForwardUrl,
  ForwardUrlError,
  type LookupHost,
} from "@/lib/http/guard";

const publicLookup: LookupHost = async (): Promise<
  Array<{ address: string; family?: number }>
> => [{ address: "93.184.216.34", family: 4 }];

const expectCode = async (
  promise: Promise<unknown>,
  code: "invalid_url" | "blocked_url",
): Promise<void> => {
  await expect(promise).rejects.toBeInstanceOf(ForwardUrlError);
  await expect(promise).rejects.toMatchObject({ code });
};

describe("SSRF guard IPv4 classification", () => {
  it.each(["127.0.0.1", "127.255.255.254", "10.0.0.1", "10.255.255.255"])(
    "blocks loopback/private range %s",
    async (address: string) => {
      await expectCode(
        assertSafeForwardUrl(`http://${address}/`, { lookup: publicLookup }),
        "blocked_url",
      );
    },
  );

  it.each([
    "0.0.0.0",
    "0.10.20.30",
    "100.64.0.1",
    "100.127.255.254",
    "169.254.169.254",
    "172.16.0.1",
    "172.31.255.255",
    "192.0.0.1",
    "192.0.2.1",
    "192.88.99.1",
    "192.168.1.1",
    "198.18.0.1",
    "198.19.255.255",
    "198.51.100.1",
    "203.0.113.1",
    "224.0.0.1",
    "239.255.255.255",
    "240.0.0.1",
    "255.255.255.255",
  ])(
    "blocks reserved/link-local/CGNAT/multicast %s",
    async (address: string) => {
      await expectCode(
        assertSafeForwardUrl(`http://${address}/`, { lookup: publicLookup }),
        "blocked_url",
      );
    },
  );

  it.each([
    "1.1.1.1",
    "8.8.8.8",
    "93.184.216.34",
    "100.63.255.255",
    "100.128.0.0",
    "172.15.255.255",
    "172.32.0.0",
    "192.167.255.255",
    "192.169.0.0",
    "223.255.255.255",
  ])("allows public unicast %s without DNS", async (address: string) => {
    const lookup = vi.fn<LookupHost>();
    const url = await assertSafeForwardUrl(`https://${address}:8443/hook`, {
      lookup,
    });
    expect(url.hostname).toBe(address);
    expect(lookup).not.toHaveBeenCalled();
  });

  it.each(["999.1.1.1", "127.0.0.256"])(
    "rejects malformed IPv4 literal %s as invalid",
    async (address: string) => {
      await expectCode(
        assertSafeForwardUrl(`http://${address}/`, { lookup: publicLookup }),
        "invalid_url",
      );
    },
  );
});

describe("SSRF guard IPv6 classification", () => {
  it.each([
    "::",
    "::1",
    "::ffff:127.0.0.1",
    "::ffff:7f00:1",
    "::ffff:8.8.8.8",
    "fc00::1",
    "fd12:3456::1",
    "fe80::1",
    "febf::1",
    "fec0::1",
    "ff02::1",
    "100::1",
    "2001::1",
    "2001:db8::1",
    "2002:c0a8:101::1",
    "64:ff9b::7f00:1",
  ])("blocks non-public IPv6 %s", async (address: string) => {
    await expectCode(
      assertSafeForwardUrl(`http://[${address}]/`, { lookup: publicLookup }),
      "blocked_url",
    );
  });

  it.each([
    "2606:4700:4700::1111",
    "2001:4860:4860::8888",
    "2a00:1450:4001:82a::200e",
  ])("allows public IPv6 %s", async (address: string) => {
    const lookup = vi.fn<LookupHost>();
    const url = await assertSafeForwardUrl(`https://[${address}]/hook`, {
      lookup,
    });
    expect(url.hostname).toContain(address.split(":")[0] ?? "");
    expect(lookup).not.toHaveBeenCalled();
  });
});

describe("SSRF guard URL and DNS checks", () => {
  it.each([
    "not a url",
    "ftp://8.8.8.8/file",
    "file:///etc/passwd",
    "javascript:alert(1)",
    "http://user:pass@8.8.8.8/",
    "http://user@8.8.8.8/",
    "http://",
  ])("rejects invalid or credential-bearing URL %s", async (raw: string) => {
    await expectCode(
      assertSafeForwardUrl(raw, { lookup: publicLookup }),
      "invalid_url",
    );
  });

  it("accepts a domain only when every resolved address is public", async () => {
    const lookup = vi.fn<LookupHost>(async () => [
      { address: "93.184.216.34", family: 4 },
      { address: "2606:4700:4700::1111", family: 6 },
    ]);

    const url = await assertSafeForwardUrl("https://hooks.example.com/v1", {
      lookup,
    });
    expect(url.toString()).toBe("https://hooks.example.com/v1");
    expect(lookup).toHaveBeenCalledWith("hooks.example.com");
  });

  it("blocks a hostname if any resolved address is private or reserved", async () => {
    const lookup: LookupHost = async () => [
      { address: "93.184.216.34", family: 4 },
      { address: "10.0.0.5", family: 4 },
    ];

    await expectCode(
      assertSafeForwardUrl("https://rebind.example.com/hook", { lookup }),
      "blocked_url",
    );
  });

  it("blocks a hostname resolving to IPv4-mapped loopback", async () => {
    const lookup: LookupHost = async () => [
      { address: "::ffff:127.0.0.1", family: 6 },
    ];

    await expectCode(
      assertSafeForwardUrl("https://mapped.example.com/", { lookup }),
      "blocked_url",
    );
  });

  it("blocks localhost-style names through DNS", async () => {
    const lookup: LookupHost = async () => [
      { address: "127.0.0.1", family: 4 },
    ];

    await expectCode(
      assertSafeForwardUrl("http://localhost:3001/hook", { lookup }),
      "blocked_url",
    );
  });

  it("rejects unresolvable or empty DNS results as invalid", async () => {
    const failing: LookupHost = async () => {
      throw new Error("ENOTFOUND");
    };
    const empty: LookupHost = async () => [];

    await expectCode(
      assertSafeForwardUrl("https://missing.example.com/", {
        lookup: failing,
      }),
      "invalid_url",
    );
    await expectCode(
      assertSafeForwardUrl("https://empty.example.com/", { lookup: empty }),
      "invalid_url",
    );
  });

  it("bypasses IP checks and DNS in local dev only when explicitly enabled", async () => {
    const lookup = vi.fn<LookupHost>();
    const privateUrl = await assertSafeForwardUrl(
      "http://127.0.0.1:3001/demo/receiver",
      { allowPrivateForward: true, lookup },
    );
    const localhostUrl = await assertSafeForwardUrl(
      "http://localhost:3001/demo/receiver",
      { allowPrivateForward: true, lookup },
    );

    expect(privateUrl.hostname).toBe("127.0.0.1");
    expect(localhostUrl.hostname).toBe("localhost");
    expect(lookup).not.toHaveBeenCalled();

    await expectCode(
      assertSafeForwardUrl("ftp://127.0.0.1/", {
        allowPrivateForward: true,
        lookup,
      }),
      "invalid_url",
    );
    await expectCode(
      assertSafeForwardUrl("http://user:pass@127.0.0.1/", {
        allowPrivateForward: true,
        lookup,
      }),
      "invalid_url",
    );
  });

  it("blocks private targets by default when allowPrivateForward is omitted", async () => {
    await expectCode(assertSafeForwardUrl("http://127.0.0.1/"), "blocked_url");
    await expectCode(assertSafeForwardUrl("http://[::1]/"), "blocked_url");
  });
});
