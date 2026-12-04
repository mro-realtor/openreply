import { describe, expect, it } from "vitest";
import { getTokenRefreshCutoff } from "../lib/meta/token-maintenance";

describe("Instagram token refresh schedule", () => {
  it("refreshes tokens entering the ten-day expiry window", () => {
    const now = new Date("2026-12-04T00:00:00.000Z");
    expect(getTokenRefreshCutoff(now).toISOString()).toBe("2026-12-14T00:00:00.000Z");
  });
});
