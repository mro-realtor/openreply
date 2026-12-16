import { createHmac, timingSafeEqual } from "node:crypto";

export function sign(secret: string, body: string) {
  return "sha256=" + createHmac("sha256", secret).update(body).digest("hex");
}
export function verify(secret: string, body: string, signature: string) {
  return (
    /^sha256=[a-f0-9]{64}$/.test(signature) &&
    timingSafeEqual(Buffer.from(signature), Buffer.from(sign(secret, body)))
  );
}
