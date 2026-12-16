import { randomBytes } from "node:crypto";

export function generateFlowCode() {
  return "OR-" + randomBytes(16).toString("hex");
}

// Reserve this exact format so a revoked code cannot hit an any-word trigger.
export function isFlowCode(text: string) {
  return /^OR-[a-f0-9]{32}$/.test(text);
}
