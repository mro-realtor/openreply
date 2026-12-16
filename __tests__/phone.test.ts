import { it, expect } from "vitest";
import { phone, step, sign, verify, csvCell } from "@/lib/phone";
import { matchKeywords } from "@/lib/utils/keyword-matcher";

it.each([
  "(619) 665-0511",
  "619.665.0511",
  "+1 619 665 0511",
  "call me at 6196650511 please",
  "16196650511",
])("normalizes %s", (text) => expect(phone(text)).toBe("+16196650511"));
it.each([
  "555-1234",
  "5555555555",
  "619-555-0123",
  "123",
  "619 123 4567",
  "+44 20 7946 0958",
  "26196650511",
  "+1 416 234 5678",
])("rejects %s", (text) => expect(phone(text)).toBeNull());
it.each([
  ["guía", "guia"],
  ["guia", "guía"],
  ["INFORMACIÓN 🎁", "informacion"],
  ["東京", "東京"],
])("matches %s", (text, key) =>
  expect(matchKeywords(text, [key]).matched).toBe(true),
);
it("preserves boundaries", () => {
  expect(matchKeywords("guiado", ["guía"]).matched).toBe(false);
  expect(matchKeywords("guiado", ["guía"], false).matched).toBe(true);
});
it("allows only one retry and hands off on success", () => {
  const now = Date.now();
  expect(step("waiting", "no", now)).toMatchObject({
    state: "retry",
    send: "ask",
  });
  expect(step("retry", "no", now)).toMatchObject({
    state: "stopped",
    send: null,
  });
  expect(step("stopped", "6196650511", now)).toBeNull();
  for (const state of ["waiting", "retry"])
    expect(step(state, "6196650511", now)).toMatchObject({
      handoff: true,
      send: "confirm",
      phone: "+16196650511",
    });
});
it("never sends outside the window", () => {
  for (const t of [undefined, Date.now() - 86400001, Date.now() + 60000])
    expect(step("waiting", "6196650511", t)?.send).toBeNull();
});
it("signs exact bytes", () => {
  const signature = sign("key", "The quick brown fox jumps over the lazy dog");
  expect(signature).toBe(
    "sha256=f7bc83f430538424b13298e6aa6fb143ef4d59a14946175997479dbc2d1a3cd8",
  );
  expect(
    verify("key", "The quick brown fox jumps over the lazy dog", signature),
  ).toBe(true);
  expect(verify("key", "changed", signature)).toBe(false);
  expect(verify("key", "changed", "short")).toBe(false);
});
it("quotes CSV and neutralizes formulas", () =>
  expect(csvCell(' =SUM("x")')).toBe('"\' =SUM(""x"")"'));
