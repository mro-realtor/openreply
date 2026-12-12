import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import {
  createOAuthState,
  decryptToken,
  encryptToken,
  verifyOAuthState,
} from "../lib/meta/oauth";

beforeEach(() => {
  vi.stubEnv("NEXTAUTH_SECRET", "test-secret-with-enough-length");
  vi.stubEnv(
    "ENCRYPTION_KEY",
    "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
  );
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("OAuth state and token encryption", () => {
  it("round-trips encrypted tokens", () => {
    const encrypted = encryptToken("long-lived-token");
    expect(encrypted).not.toBe("long-lived-token");
    expect(decryptToken(encrypted)).toBe("long-lived-token");
  });

  it("signs and verifies Instagram OAuth state", () => {
    const state = createOAuthState("workspace_123", "browser-nonce");
    expect(verifyOAuthState(state, "browser-nonce")?.workspaceId).toBe("workspace_123");
  });

  it("rejects tampered OAuth state", () => {
    const state = createOAuthState("workspace_123", "browser-nonce");
    expect(verifyOAuthState(`${state}tampered`, "browser-nonce")).toBeNull();
  });
  it("rejects missing or mismatched browser nonces", () => {
    const state = createOAuthState("workspace_123", "browser-nonce");
    expect(verifyOAuthState(state, undefined)).toBeNull();
    expect(verifyOAuthState(state, "another-nonce")).toBeNull();
  });

  it("rejects expired state even with a matching nonce", () => {
    vi.useFakeTimers();
    const state = createOAuthState("workspace_123", "browser-nonce");
    vi.setSystemTime(Date.now() + 10 * 60 * 1000 + 1);
    expect(verifyOAuthState(state, "browser-nonce")).toBeNull();
  });
});
