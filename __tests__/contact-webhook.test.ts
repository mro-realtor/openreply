import { beforeEach, expect, it, vi } from "vitest";
import { postContact } from "@/lib/contact-webhook";
import { verify } from "@/lib/phone";

const { request, lookup, delivery } = vi.hoisted(() => ({
  request: vi.fn(),
  lookup: vi.fn(),
  delivery: vi.fn(),
}));
vi.mock("node:https", () => ({ request }));
vi.mock("node:dns/promises", () => ({ lookup }));
vi.mock("@/lib/leads", () => ({ delivery }));
vi.mock("@/lib/meta/oauth", () => ({ decryptToken: () => "test-only" }));

const body = JSON.stringify({ username: "María", phone: "+16196650511" });
beforeEach(() => {
  vi.clearAllMocks();
  delivery.mockResolvedValue({
    url: "https://example.org/event",
    secret: "encrypted",
    body,
  });
  lookup.mockResolvedValue({ address: "8.8.8.8", family: 4 });
});
it("POSTs the exact signed JSON and timestamp", async () => {
  const end = vi.fn();
  request.mockImplementation((_url, options, callback) => {
    callback({ statusCode: 204, resume: vi.fn() });
    expect(options.method).toBe("POST");
    expect(
      verify("test-only", body, options.headers["X-OpenReply-Signature"]),
    ).toBe(true);
    expect(options.headers["X-OpenReply-Timestamp"]).toMatch(/^\d{10}$/);
    return { end, on: vi.fn() };
  });
  await postContact("id");
  expect(end).toHaveBeenCalledWith(body);
});
it.each(["127.0.0.1", "169.254.169.254", "::1", "::ffff:10.0.0.1"])(
  "blocks private destination %s",
  async (address) => {
    lookup.mockResolvedValue({
      address,
      family: address.includes(":") ? 6 : 4,
    });
    await expect(postContact("id")).rejects.toThrow(
      "Contact webhook delivery failed",
    );
    expect(request).not.toHaveBeenCalled();
  },
);
it.each([302, 500])(
  "fails on HTTP %i without following redirects",
  async (statusCode) => {
    request.mockImplementation((_url, _options, callback) => {
      callback({ statusCode, resume: vi.fn() });
      return { end: vi.fn(), on: vi.fn() };
    });
    await expect(postContact("id")).rejects.toThrow(
      "Contact webhook delivery failed",
    );
    expect(request).toHaveBeenCalledTimes(1);
  },
);
