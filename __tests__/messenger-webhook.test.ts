import { afterEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/messenger/webhook/route";
import { sign } from "@/lib/webhook-signature";

const { lead, insert, route, add } = vi.hoisted(() => ({
  lead: vi.fn(),
  insert: vi.fn(),
  route: vi.fn(),
  add: vi.fn(),
}));
vi.mock("@/lib/db/client", () => ({
  prisma: {
    messengerPage: {
      findMany: async () => [
        { id: "page", captureSettings: { enabled: true } },
      ],
    },
    messengerEvent: { createMany: insert },
    phoneLead: { findUnique: lead },
  },
}));
vi.mock("@/lib/messenger/router", () => ({ routeMessengerEvent: route }));
vi.mock("@/lib/queue/client", () => ({ getDMQueue: () => ({ add }) }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

async function receive() {
  vi.stubEnv("MESSENGER_APP_SECRET", "test");
  const body = JSON.stringify({
    object: "page",
    entry: [
      {
        id: "page",
        messaging: [
          {
            sender: { id: "user" },
            recipient: { id: "page" },
            timestamp: Date.now(),
            message: { mid: "inbound", text: "link" },
          },
        ],
      },
    ],
  });
  const response = await POST(
    new NextRequest("http://localhost/api/messenger/webhook", {
      method: "POST",
      body,
      headers: { "x-hub-signature-256": sign("test", body) },
    }),
  );
  expect(response.status).toBe(200);
}

it("lets the keyword router insert ordinary messages on capture-enabled pages", async () => {
  lead.mockResolvedValueOnce(null);
  await receive();
  expect(route).toHaveBeenCalledWith(
    expect.objectContaining({ eventId: "inbound" }),
  );
  expect(insert).not.toHaveBeenCalled();
  expect(add).not.toHaveBeenCalled();
});

it("queues an armed capture without also triggering a keyword reply", async () => {
  lead.mockResolvedValueOnce({ state: "waiting", handoff: false });
  await receive();
  expect(insert).toHaveBeenCalledOnce();
  expect(add).toHaveBeenCalledWith(
    "facebook-reply",
    { pageId: "page", eventId: "inbound" },
    expect.anything(),
  );
  expect(route).not.toHaveBeenCalled();
});

it("keeps history without automated replies after handoff", async () => {
  lead.mockResolvedValueOnce({ state: "captured", handoff: true });
  await receive();
  expect(insert).toHaveBeenCalledOnce();
  expect(route).not.toHaveBeenCalled();
  expect(add).not.toHaveBeenCalled();
});
