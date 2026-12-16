import { lookup } from "node:dns/promises";
import { request } from "node:https";
import ipaddr from "ipaddr.js";
import { sign } from "./phone";
import { decryptToken } from "./meta/oauth";
import { delivery } from "./leads";

export function endpoint(value: string) {
  try {
    const url = new URL(value);
    if (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.hash
    )
      return url;
  } catch {}
  return null;
}

export async function postContact(id: string) {
  try {
    const target = await delivery(id);
    if (!target) return;
    const url = endpoint(target.url);
    if (!url) throw new Error();
    // Pin the checked address to this request. Never follow redirects.
    const { address, family } = await lookup(
      url.hostname.replace(/^\[|\]$/g, ""),
    );
    if (ipaddr.process(address).range() !== "unicast") throw new Error();
    await new Promise<void>((resolve, reject) => {
      const req = request(
        url,
        {
          method: "POST",
          agent: false,
          family,
          lookup: (_host, _opts, cb) => cb(null, address, family),
          signal: AbortSignal.timeout(10000),
          headers: {
            "Content-Type": "application/json",
            "X-OpenReply-Timestamp": String(Math.floor(Date.now() / 1000)),
            "X-OpenReply-Signature": sign(
              decryptToken(target.secret),
              target.body,
            ),
          },
        },
        (res) => {
          res.resume();
          if (res.statusCode && res.statusCode >= 200 && res.statusCode < 300)
            resolve();
          else reject();
        },
      );
      req.on("error", reject);
      req.end(target.body);
    });
  } catch {
    throw new Error("Contact webhook delivery failed");
  }
}
