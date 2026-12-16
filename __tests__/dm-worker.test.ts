import { describe, it, expect, vi, beforeEach } from "vitest";

const {
  mockPrisma,
  mockSendPrivateReply,
  mockSendPrivateReplyWithLinkButton,
  mockSendPrivateReplyWithButton,
  mockGetUserFollowStatus,
  mockSendDirectMessageWithButton,
  mockSendDirectMessage,
  mockSendDirectMessageWithLinkButton,
  mockDecryptToken,
  mockMatchKeywords,
  mockReserveDMSlot,
  mockQueueAdd,
  mockReserveWorkspaceDMSend,
  mockReleaseWorkspaceDMReservation,
} = vi.hoisted(() => ({
  mockPrisma: {
    flowCode: {findUnique:vi.fn()},
    sequenceEnrollment: {updateMany:vi.fn()},
    phoneLead: {update:vi.fn(),findFirst:vi.fn(),createMany:vi.fn(),updateMany:vi.fn()},
    contact: {findUnique:vi.fn(),upsert:vi.fn(),updateMany:vi.fn()},
    automation: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
    },
    dmLog: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      upsert: vi.fn(),
      update: vi.fn(),
      create: vi.fn(),
    },
    instagramAccount: {
      findUnique: vi.fn(),
    },
    operationalEvent: {
      create: vi.fn(),
    },
  },
  mockSendPrivateReply: vi.fn(),
  mockSendPrivateReplyWithLinkButton: vi.fn(),
  mockSendPrivateReplyWithButton: vi.fn(),
  mockGetUserFollowStatus: vi.fn(),
  mockSendDirectMessageWithButton: vi.fn(),
  mockSendDirectMessage: vi.fn(),
  mockSendDirectMessageWithLinkButton: vi.fn(),
  mockDecryptToken: vi.fn(),
  mockMatchKeywords: vi.fn(),
  mockReserveDMSlot: vi.fn(),
  mockQueueAdd: vi.fn(),
  mockReserveWorkspaceDMSend: vi.fn(),
  mockReleaseWorkspaceDMReservation: vi.fn(),
}));

vi.mock("@/lib/db/client", () => ({
  prisma: mockPrisma,
}));

vi.mock("@/lib/meta/client", () => ({
  sendDirectMessageWithQuickReplies:vi.fn(),
  sendPrivateReply: mockSendPrivateReply,
  sendPrivateReplyWithLinkButton: mockSendPrivateReplyWithLinkButton,
  sendPrivateReplyWithButton: mockSendPrivateReplyWithButton,
  getUserFollowStatus: mockGetUserFollowStatus,
  sendDirectMessageWithButton: mockSendDirectMessageWithButton,
  sendDirectMessage: mockSendDirectMessage,
  sendDirectMessageWithLinkButton: mockSendDirectMessageWithLinkButton,
  sendCommentReply: vi.fn(),
  MetaApiError: class MetaApiError extends Error {
    code: number;
    constructor(
      code: number,
      _subcode: number | undefined,
      _fbTraceId: string | undefined,
      message: string
    ) {
      super(message);
      this.code = code;
      this.name = "MetaApiError";
    }
  },
  TokenExpiredError: class TokenExpiredError extends Error {
    name = "TokenExpiredError";
  },
  RateLimitError: class RateLimitError extends Error {
    name = "RateLimitError";
  },
}));

vi.mock("@/lib/meta/oauth", () => ({
  decryptToken: mockDecryptToken,
}));

vi.mock("@/lib/utils/keyword-matcher", () => ({
  matchKeywords: mockMatchKeywords,
  stripSpecialCharacters: (text:string) => text,
}));

vi.mock("@/lib/utils/rate-limiter", () => ({
  reserveDMSlot: mockReserveDMSlot,
}));

vi.mock("@/lib/billing/usage", () => ({
  reserveWorkspaceDMSend: mockReserveWorkspaceDMSend,
  releaseWorkspaceDMReservation: mockReleaseWorkspaceDMReservation,
}));

vi.mock("@/lib/ops/worker-health", () => ({
  recordWorkerAlert: vi.fn(),
}));

vi.mock("@/lib/queue/client", () => ({
  getDMQueue: () => ({
    add: mockQueueAdd,
  }),
  getRedisConnection: vi.fn(),
  POSTBACK_JOB_NAME: "process-postback",
  FOLLOWUP_JOB_NAME: "process-followup",
  MESSAGE_JOB_NAME: "process-message",
}));

vi.mock("bullmq", () => {
  function MockWorker(_name: string, processor: unknown) {
    (global as Record<string, unknown>).__dmWorkerProcessor = processor;
    return {
      on: vi.fn(),
      close: vi.fn(),
    };
  }
  return {
    Worker: MockWorker,
  };
});

import { createDMWorker } from "../lib/queue/dm-worker";

const usagePeriodStart = new Date("2026-05-01T00:00:00.000Z");

const mockAutomation = {
  id: "auto_789",
  workspaceId: "workspace_123",
  instagramAccountId: "ig_account_row_1",
  postId: "media_101",
  keywords: ["LINK", "PRICE"],
  dmMessage: "Hey {username}! Here is the link: https://example.com",
  isActive: true,
  wholeWordMatch: true,
  matchAnyPost: false,
  matchAnyWord: false,
  openingDmEnabled: false,
  openingDmMessage: null,
  openingDmButtonLabel: null,
  linkButtonLabel: null,
  publicReplyEnabled: false,
  publicReplyMessage: null,
  publicReplyMessages: [],
  instagramAccount: {
    id: "ig_account_row_1",
    instagramId: "ig_456",
    accessToken: "encrypted_token_abc",
  },
  workspace: {
    id: "workspace_123",
  },
  trackedLinks: [],
};

const mockJobData = {
  instagramAccountId: "ig_456",
  commentId: "comment_555",
  commentText: "I want the LINK!",
  commenterId: "commenter_999",
  commenterName: "commenter_user",
  mediaId: "media_101",
};

function getProcessor(): (job: {
  name?: string;
  data: typeof mockJobData | Record<string, unknown>;
  id: string;
  attemptsMade: number;
}) => Promise<void> {
  createDMWorker();
  return (global as Record<string, unknown>).__dmWorkerProcessor as (job: {
    name?: string;
    data: typeof mockJobData | Record<string, unknown>;
    id: string;
    attemptsMade: number;
  }) => Promise<void>;
}

function createMockJob(data = mockJobData) {
  return {
    data,
    id: "job_001",
    attemptsMade: 0,
  };
}

function createMockPostbackJob(
  data: Record<string, unknown> = {
    instagramAccountId: "ig_456",
    userId: "commenter_999",
    payload: "reveal:auto_789",
  }
) {
  return {
    name: "process-postback",
    data: {interactionAt:Date.now(),...data},
    id: "postback_job_001",
    attemptsMade: 0,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockPrisma.contact.findUnique.mockResolvedValue({lastInteractionAt:new Date()});
  mockPrisma.contact.upsert.mockResolvedValue({id:"contact"});

  mockPrisma.automation.findMany.mockResolvedValue([mockAutomation]);
  mockPrisma.automation.findFirst.mockResolvedValue(null);
  mockPrisma.dmLog.findUnique.mockResolvedValue(null);
  mockPrisma.dmLog.create.mockResolvedValue({});
  // Two different lookups share findFirst: the cross-campaign private-reply
  // check (keyed on status SENT) and the postback's name lookup. Only the
  // latter should resolve by default, or every comment would look like a
  // duplicate of an already-answered one.
  mockPrisma.dmLog.findFirst.mockImplementation(
    async (args: { where?: { status?: string } } = {}) =>
      args.where?.status === "SENT" ? null : { commenterName: "commenter_user" }
  );
  mockPrisma.dmLog.upsert.mockResolvedValue({});
  mockPrisma.dmLog.update.mockResolvedValue({});
  mockPrisma.instagramAccount.findUnique.mockResolvedValue({
    workspaceId: "workspace_123",
  });
  mockPrisma.operationalEvent.create.mockResolvedValue({});
  mockDecryptToken.mockReturnValue("decrypted_token");
  mockMatchKeywords.mockReturnValue({ matched: true, matchedKeyword: "LINK" });
  mockReserveWorkspaceDMSend.mockResolvedValue({
    allowed: true,
    reserved: true,
    remaining: 100,
    limit: 2000,
    periodStart: usagePeriodStart,
  });
  mockReserveDMSlot.mockResolvedValue({
    allowed: true,
    currentCount: 11,
    remainingDMs: 179,
    shouldRequeue: false,
    requeueDelayMs: 0,
    shouldSkip: false,
    reserved: true,
  });
  mockReleaseWorkspaceDMReservation.mockResolvedValue({ count: 1 });
  mockSendPrivateReply.mockResolvedValue({
    recipient_id: "commenter_999",
    message_id: "msg_001",
  });
  mockSendPrivateReplyWithLinkButton.mockResolvedValue({
    recipient_id: "commenter_999",
    message_id: "msg_002",
  });
  mockSendPrivateReplyWithButton.mockResolvedValue({
    recipient_id: "commenter_999",
    message_id: "msg_003",
  });
  mockSendDirectMessageWithButton.mockResolvedValue({
    recipient_id: "commenter_999",
    message_id: "msg_004",
  });
  mockSendDirectMessage.mockResolvedValue({
    recipient_id: "commenter_999",
    message_id: "msg_005",
  });
  mockSendDirectMessageWithLinkButton.mockResolvedValue({
    recipient_id: "commenter_999",
    message_id: "msg_006",
  });
  mockGetUserFollowStatus.mockResolvedValue(true);
});

describe("DM Worker — Full Pipeline", () => {
  it("should send a private reply for a matching comment", async () => {
    const processor = getProcessor();

    await processor(createMockJob());

    expect(mockPrisma.automation.findMany).toHaveBeenCalledWith({
      where: {
        OR: [{ postId: "media_101" }, { matchAnyPost: true }],
        isActive: true,
        instagramAccount: { instagramId: "ig_456" },
      },
      include: {
        captureSettings: {select:{enabled:true}},
        instagramAccount: true,
        workspace: true,
        trackedLinks: {
          select: {
            slug: true,
            label: true,
            destinationUrl: true,
          },
          orderBy: { createdAt: "asc" },
        },
      },
      orderBy: { createdAt: "asc" },
    });
    expect(mockMatchKeywords).toHaveBeenCalledWith(
      "I want the LINK!",
      ["LINK", "PRICE"],
      true
    );
    expect(mockReserveWorkspaceDMSend).toHaveBeenCalledWith("workspace_123");
    expect(mockReserveDMSlot).toHaveBeenCalledWith("ig_456", 0);
    expect(mockDecryptToken).toHaveBeenCalledWith("encrypted_token_abc");
    expect(mockSendPrivateReply).toHaveBeenCalledWith(
      "decrypted_token",
      "ig_456",
      "comment_555",
      "Hey commenter_user! Here is the link: https://example.com"
    );
    expect(mockReleaseWorkspaceDMReservation).not.toHaveBeenCalled();
    expect(mockPrisma.dmLog.update).toHaveBeenCalledWith({
      where: {
        automationId_commentId: {
          automationId: "auto_789",
          commentId: "comment_555",
        },
      },
      data: expect.objectContaining({ status: "SENT" }),
    });
  });

  it("should skip when no automations match the media", async () => {
    mockPrisma.automation.findMany.mockResolvedValue([]);
    const processor = getProcessor();

    await processor(createMockJob());

    expect(mockSendPrivateReply).not.toHaveBeenCalled();
    expect(mockPrisma.dmLog.upsert).not.toHaveBeenCalled();
  });

  it("should skip when keywords do not match", async () => {
    mockMatchKeywords.mockReturnValue({ matched: false, matchedKeyword: null });
    const processor = getProcessor();

    await processor(createMockJob());

    expect(mockSendPrivateReply).not.toHaveBeenCalled();
    expect(mockReserveWorkspaceDMSend).not.toHaveBeenCalled();
  });

  it("should skip duplicate comments already sent", async () => {
    mockPrisma.dmLog.findUnique.mockResolvedValue({
      id: "existing_log",
      status: "SENT",
    });
    const processor = getProcessor();

    await processor(createMockJob());

    expect(mockSendPrivateReply).not.toHaveBeenCalled();
    expect(mockReserveWorkspaceDMSend).not.toHaveBeenCalled();
  });

  it("should skip when monthly plan limit is reached", async () => {
    mockReserveWorkspaceDMSend.mockResolvedValue({
      allowed: false,
      reserved: false,
      remaining: 0,
      limit: 100,
      periodStart: usagePeriodStart,
    });

    const processor = getProcessor();
    await processor(createMockJob());

    expect(mockReserveDMSlot).not.toHaveBeenCalled();
    expect(mockSendPrivateReply).not.toHaveBeenCalled();
    expect(mockPrisma.dmLog.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: "SKIPPED_PLAN_LIMIT" }),
      })
    );
  });

  it("should requeue and release monthly usage when rate limited", async () => {
    mockReserveDMSlot.mockResolvedValue({
      allowed: false,
      currentCount: 190,
      remainingDMs: 0,
      shouldRequeue: true,
      requeueDelayMs: 1800000,
      shouldSkip: false,
      reserved: false,
    });

    const processor = getProcessor();
    await processor(createMockJob());

    expect(mockReleaseWorkspaceDMReservation).toHaveBeenCalledWith(
      "workspace_123",
      usagePeriodStart
    );
    expect(mockSendPrivateReply).not.toHaveBeenCalled();
    expect(mockQueueAdd).toHaveBeenCalledWith(
      "process-comment",
      expect.objectContaining({
        commentId: "comment_555",
        requeueAttempt: 1,
      }),
      expect.objectContaining({
        delay: 1800000,
        jobId: "comment_ig_456_comment_555_retry_1",
      })
    );
  });

  it("should skip with SKIPPED_RATE_LIMIT after max requeue attempts", async () => {
    mockReserveDMSlot.mockResolvedValue({
      allowed: false,
      currentCount: 190,
      remainingDMs: 0,
      shouldRequeue: false,
      requeueDelayMs: 0,
      shouldSkip: true,
      reserved: false,
    });

    const processor = getProcessor();
    await processor(createMockJob());

    expect(mockReleaseWorkspaceDMReservation).toHaveBeenCalledWith(
      "workspace_123",
      usagePeriodStart
    );
    expect(mockPrisma.dmLog.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: "SKIPPED_RATE_LIMIT" }),
      })
    );
    expect(mockSendPrivateReply).not.toHaveBeenCalled();
  });

  it("should log FAILED, release usage, and re-throw when private reply sending fails", async () => {
    const error = new Error("API Error");
    mockSendPrivateReply.mockRejectedValue(error);

    const processor = getProcessor();

    await expect(processor(createMockJob())).rejects.toThrow("API Error");
    expect(mockReleaseWorkspaceDMReservation).toHaveBeenCalledWith(
      "workspace_123",
      usagePeriodStart
    );
    expect(mockPrisma.dmLog.update).toHaveBeenCalledWith({
      where: {
        automationId_commentId: {
          automationId: "auto_789",
          commentId: "comment_555",
        },
      },
      data: expect.objectContaining({
        status: "FAILED",
        errorMessage: "API Error",
      }),
    });
  });

  it("should handle missing access token", async () => {
    mockPrisma.automation.findMany.mockResolvedValue([
      {
        ...mockAutomation,
        instagramAccount: {
          ...mockAutomation.instagramAccount,
          accessToken: null,
        },
      },
    ]);

    const processor = getProcessor();
    await processor(createMockJob());

    expect(mockPrisma.dmLog.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          status: "FAILED",
          errorMessage: "No Instagram access token available",
        }),
      })
    );
    expect(mockReserveWorkspaceDMSend).not.toHaveBeenCalled();
    expect(mockSendPrivateReply).not.toHaveBeenCalled();
  });

  it("should use 'there' when commenter name is not available", async () => {
    const processor = getProcessor();
    const jobDataWithoutName = {
      instagramAccountId: mockJobData.instagramAccountId,
      commentId: mockJobData.commentId,
      commentText: mockJobData.commentText,
      commenterId: mockJobData.commenterId,
      mediaId: mockJobData.mediaId,
    };

    await processor(createMockJob(jobDataWithoutName as typeof mockJobData));

    expect(mockSendPrivateReply).toHaveBeenCalledWith(
      "decrypted_token",
      "ig_456",
      "comment_555",
      "Hey there! Here is the link: https://example.com"
    );
  });

  it("should deliver tracked links as web_url buttons (one or two)", async () => {
    mockPrisma.automation.findMany.mockResolvedValue([
      {
        ...mockAutomation,
        dmMessage: "Hey {username}! Here is the offer: {link}",
        linkButtonLabel: "Get offer",
        trackedLinks: [
          {
            slug: "abc123",
            label: "Primary campaign link",
            destinationUrl: "https://example.com",
          },
          {
            slug: "def456",
            label: "Book a call",
            destinationUrl: "https://example.com/book",
          },
        ],
      },
    ]);

    const processor = getProcessor();
    await processor(createMockJob());

    // Primary button title comes from linkButtonLabel; the second from its
    // own stored label. Both point at their tracked /r/<slug> URLs.
    expect(mockSendPrivateReplyWithLinkButton).toHaveBeenCalledWith(
      "decrypted_token",
      "ig_456",
      "comment_555",
      "Hey commenter_user! Here is the offer:",
      [
        { title: "Get offer", url: "http://localhost:3000/r/abc123" },
        { title: "Book a call", url: "http://localhost:3000/r/def456" },
      ]
    );
  });

  it("should send a follow-gate prompt when a non-follower comments", async () => {
    mockGetUserFollowStatus.mockResolvedValue(false); // not following yet
    mockPrisma.automation.findMany.mockResolvedValue([
      {
        ...mockAutomation,
        requireFollow: true,
        followPromptMessage: "Follow me first {username}, then tap 👇",
        followPromptButtonLabel: "I'm following ✅",
        trackedLinks: [
          {
            slug: "abc123",
            label: "Primary campaign link",
            destinationUrl: "https://example.com",
          },
        ],
      },
    ]);

    const processor = getProcessor();
    await processor(createMockJob());

    // The follow prompt goes out with a `followcheck:` postback button; the
    // link is NOT delivered yet.
    expect(mockSendPrivateReplyWithButton).toHaveBeenCalledWith(
      "decrypted_token",
      "ig_456",
      "comment_555",
      "Follow me first commenter_user, then tap 👇",
      "I'm following ✅",
      "followcheck:auto_789"
    );
    expect(mockSendPrivateReplyWithLinkButton).not.toHaveBeenCalled();
    expect(mockSendPrivateReply).not.toHaveBeenCalled();
  });

  it("should skip the prompt and send the link when the commenter already follows", async () => {
    mockGetUserFollowStatus.mockResolvedValue(true); // already following
    mockPrisma.automation.findMany.mockResolvedValue([
      {
        ...mockAutomation,
        requireFollow: true,
        followPromptMessage: "Follow me first, then tap 👇",
        followPromptButtonLabel: "I'm following ✅",
        dmMessage: "Hey {username}! Here is the offer: {link}",
        linkButtonLabel: "Get offer",
        trackedLinks: [
          {
            slug: "abc123",
            label: "Primary campaign link",
            destinationUrl: "https://example.com",
          },
        ],
      },
    ]);

    const processor = getProcessor();
    await processor(createMockJob());

    // Confirmed follower: no prompt, link delivered right away.
    expect(mockSendPrivateReplyWithButton).not.toHaveBeenCalled();
    expect(mockSendPrivateReplyWithLinkButton).toHaveBeenCalledWith(
      "decrypted_token",
      "ig_456",
      "comment_555",
      "Hey commenter_user! Here is the offer:",
      [{ title: "Get offer", url: "http://localhost:3000/r/abc123" }]
    );
  });

  it("should send the opening DM first (routing to the follow check) when both opening DM and follow-gate are on", async () => {
    mockPrisma.automation.findMany.mockResolvedValue([
      {
        ...mockAutomation,
        openingDmEnabled: true,
        openingDmMessage: "Hey {username}, welcome!",
        openingDmButtonLabel: "Get the link",
        requireFollow: true,
        followPromptButtonLabel: "I'm following ✅",
        trackedLinks: [
          {
            slug: "abc123",
            label: "Primary campaign link",
            destinationUrl: "https://example.com",
          },
        ],
      },
    ]);

    const processor = getProcessor();
    await processor(createMockJob());

    // Opening DM goes out first; its button routes into the follow check.
    expect(mockSendPrivateReplyWithButton).toHaveBeenCalledWith(
      "decrypted_token",
      "ig_456",
      "comment_555",
      "Hey commenter_user, welcome!",
      "Get the link",
      "followcheck:auto_789"
    );
    // Follow status is verified on the tap, not at comment time.
    expect(mockGetUserFollowStatus).not.toHaveBeenCalled();
    expect(mockSendPrivateReplyWithLinkButton).not.toHaveBeenCalled();
  });

  it("should deliver the next DM from a read fallback when no button tap has sent it yet", async () => {
    mockPrisma.automation.findMany.mockResolvedValue([]);
    mockPrisma.automation.findFirst.mockResolvedValue({
      ...mockAutomation,
      trackedLinks: [],
    });

    const processor = getProcessor();
    await processor(
      createMockPostbackJob({
        instagramAccountId: "ig_456",
        userId: "commenter_999",
        payload: "reveal:auto_789",
        fallback: true,
      })
    );

    expect(mockPrisma.dmLog.findUnique).toHaveBeenCalledWith({
      where: {
        automationId_commentId: {
          automationId: "auto_789",
          commentId: "reveal:commenter_999",
        },
      },
    });
    expect(mockSendDirectMessage).toHaveBeenCalledWith(
      "decrypted_token",
      "ig_456",
      "commenter_999",
      "Hey commenter_user! Here is the link: https://example.com"
    );
  });

  it("should not deliver a read fallback when the button tap already sent the reveal", async () => {
    mockPrisma.automation.findMany.mockResolvedValue([]);
    mockPrisma.automation.findFirst.mockResolvedValue({
      ...mockAutomation,
      trackedLinks: [],
    });
    mockPrisma.dmLog.findUnique.mockResolvedValue({
      id: "existing_reveal",
      status: "SENT",
    });

    const processor = getProcessor();
    await processor(
      createMockPostbackJob({
        instagramAccountId: "ig_456",
        userId: "commenter_999",
        payload: "reveal:auto_789",
        fallback: true,
      })
    );

    expect(mockSendDirectMessage).not.toHaveBeenCalled();
    expect(mockReserveWorkspaceDMSend).not.toHaveBeenCalled();
  });

  it("should not let a read fallback bypass the follow gate", async () => {
    mockPrisma.automation.findMany.mockResolvedValue([]);
    mockPrisma.automation.findFirst.mockResolvedValue({
      ...mockAutomation,
      requireFollow: true,
      trackedLinks: [],
    });
    mockGetUserFollowStatus.mockResolvedValue(false); // still not following

    const processor = getProcessor();
    await processor(
      createMockPostbackJob({
        instagramAccountId: "ig_456",
        userId: "commenter_999",
        payload: "reveal:auto_789",
        fallback: true,
      })
    );

    // Non-follower on a read fallback: no link, and no re-prompt spam either.
    expect(mockSendDirectMessage).not.toHaveBeenCalled();
    expect(mockSendDirectMessageWithButton).not.toHaveBeenCalled();
    expect(mockReserveWorkspaceDMSend).not.toHaveBeenCalled();
  });

  it("should deliver a follow-gated read fallback once the user follows", async () => {
    mockPrisma.automation.findMany.mockResolvedValue([]);
    mockPrisma.automation.findFirst.mockResolvedValue({
      ...mockAutomation,
      requireFollow: true,
      trackedLinks: [],
    });
    mockGetUserFollowStatus.mockResolvedValue(true);

    const processor = getProcessor();
    await processor(
      createMockPostbackJob({
        instagramAccountId: "ig_456",
        userId: "commenter_999",
        payload: "reveal:auto_789",
        fallback: true,
      })
    );

    expect(mockSendDirectMessage).toHaveBeenCalledWith(
      "decrypted_token",
      "ig_456",
      "commenter_999",
      "Hey commenter_user! Here is the link: https://example.com"
    );
  });

  it("should not log a failure when a read fallback hits a closed messaging window", async () => {
    mockPrisma.automation.findMany.mockResolvedValue([]);
    mockPrisma.automation.findFirst.mockResolvedValue({
      ...mockAutomation,
      trackedLinks: [],
    });
    mockSendDirectMessage.mockRejectedValue(
      new Error("This message is sent outside of allowed window.")
    );

    const processor = getProcessor();
    // The window cannot reopen on its own, so this must not throw (no retries)
    // and must not leave a FAILED row the user can do nothing about.
    await expect(
      processor(
        createMockPostbackJob({
          instagramAccountId: "ig_456",
          userId: "commenter_999",
          payload: "reveal:auto_789",
          fallback: true,
        })
      )
    ).resolves.toBeUndefined();

    expect(mockPrisma.dmLog.upsert).not.toHaveBeenCalled();
    expect(mockReleaseWorkspaceDMReservation).toHaveBeenCalled();
  });

  it("should still log a failure for a real button tap that fails", async () => {
    mockPrisma.automation.findMany.mockResolvedValue([]);
    mockPrisma.automation.findFirst.mockResolvedValue({
      ...mockAutomation,
      trackedLinks: [],
    });
    mockSendDirectMessage.mockRejectedValue(new Error("boom"));

    const processor = getProcessor();
    await expect(
      processor(
        createMockPostbackJob({
          instagramAccountId: "ig_456",
          userId: "commenter_999",
          payload: "reveal:auto_789",
        })
      )
    ).rejects.toThrow("boom");

    expect(mockPrisma.dmLog.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({ status: "FAILED" }),
      })
    );
  });
});

describe("DM Worker — one private reply per comment", () => {
  it("should skip a campaign when another already used the comment's private reply", async () => {
    mockPrisma.dmLog.findFirst.mockImplementation(
      async (args: { where?: { status?: string } } = {}) =>
        args.where?.status === "SENT"
          ? { automation: { name: "openreply 1" } }
          : { commenterName: "commenter_user" }
    );

    const processor = getProcessor();
    await processor(createMockJob());

    expect(mockSendPrivateReply).not.toHaveBeenCalled();
    expect(mockReserveWorkspaceDMSend).not.toHaveBeenCalled();
    expect(mockPrisma.dmLog.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: "SKIPPED_DEDUP",
          errorMessage: expect.stringContaining("openreply 1"),
        }),
      })
    );
  });

  it("should not fall back to a plain-text private reply when the window is the problem", async () => {
    mockPrisma.automation.findMany.mockResolvedValue([
      {
        ...mockAutomation,
        trackedLinks: [
          { slug: "abc123", label: null, destinationUrl: "https://example.com" },
        ],
      },
    ]);
    mockSendPrivateReplyWithLinkButton.mockRejectedValue(
      new Error("The comment is invalid for a private reply")
    );

    const processor = getProcessor();
    await expect(processor(createMockJob())).rejects.toThrow(
      "The comment is invalid for a private reply"
    );

    // A text retry on the same comment would fail identically and overwrite the
    // real reason, so it must not be attempted.
    expect(mockSendPrivateReply).not.toHaveBeenCalled();
    expect(mockPrisma.dmLog.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: "FAILED",
          errorMessage: "The comment is invalid for a private reply",
        }),
      })
    );
  });

  it("should still fall back to plain text when the button template itself is rejected", async () => {
    mockPrisma.automation.findMany.mockResolvedValue([
      {
        ...mockAutomation,
        trackedLinks: [
          { slug: "abc123", label: null, destinationUrl: "https://example.com" },
        ],
      },
    ]);
    mockSendPrivateReplyWithLinkButton.mockRejectedValue(
      new Error("Unsupported message template")
    );

    const processor = getProcessor();
    await processor(createMockJob());

    expect(mockSendPrivateReply).toHaveBeenCalled();
    expect(mockPrisma.dmLog.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: "SENT" }),
      })
    );
  });
});

describe("DM Worker — explicit trigger scope", () => {
  function createMockMessageJob(data: Record<string, unknown> = {}) {
    return {
      name: "process-message",
      data: { interactionAt:Date.now(), instagramAccountId: "ig_456", messageId: "mid_abc", messageText: "can I get the LINK?", senderId: "commenter_999", ...data },
      id: "message_job_001",
      attemptsMade: 0,
    };
  }

  const generalDmAutomation = {
    ...mockAutomation,
    postId: null,
    postUrl: null,
    matchAnyPost: false,
    pendingNextReel: false,
    dmTriggerEnabled: true,
    requireFollow: false,
    followPromptMessage: null,
    followPromptButtonLabel: null,
  };

  it("runs a paused campaign only for the exact code sender without keywords or production accounting", async () => {
    const code = "OR-" + "b".repeat(32);
    mockPrisma.flowCode.findUnique.mockResolvedValueOnce({ kind: "automation", flowId: mockAutomation.id });
    mockPrisma.automation.findMany
      .mockResolvedValueOnce([{ ...mockAutomation, isActive: false }])
      .mockResolvedValueOnce([]);
    const processor = getProcessor();
    await processor(createMockMessageJob({ messageText: code, senderId: "tester" }));
    expect(mockPrisma.automation.findMany.mock.calls[0][0].where).toEqual({
      id: mockAutomation.id,
      instagramAccount: { instagramId: "ig_456" },
    });
    expect(mockSendDirectMessage).toHaveBeenCalledExactlyOnceWith(
      expect.anything(),
      "ig_456",
      "tester",
      expect.any(String),
    );
    expect(mockPrisma.contact.upsert).not.toHaveBeenCalled();
    expect(mockMatchKeywords).not.toHaveBeenCalled();
    expect(mockReserveWorkspaceDMSend).not.toHaveBeenCalled();
    expect(mockPrisma.dmLog.upsert).not.toHaveBeenCalled();
    await processor(createMockMessageJob({ messageText: code, padded: true, senderId: "ordinary" }));
    expect(mockPrisma.flowCode.findUnique).toHaveBeenCalledTimes(1);
    expect(mockPrisma.automation.findMany.mock.calls[1][0].where.isActive).toBe(true);
    expect(mockSendDirectMessage).toHaveBeenCalledTimes(1);
  });

  it("does not pass revoked codes to any-word automations", async () => {
    mockPrisma.flowCode.findUnique.mockResolvedValueOnce(null);
    await getProcessor()(createMockMessageJob({ messageText: "OR-" + "c".repeat(32) }));
    expect(mockPrisma.automation.findMany).not.toHaveBeenCalled();
    expect(mockSendDirectMessage).not.toHaveBeenCalled();
  });

  it("uses private postbacks for comment language choice and delivers English on tap", async () => {
    const campaign = {
      ...mockAutomation,
      languageChoice: true,
      dmMessage: "English variant",
      dmMessageEs: "Spanish variant",
    };
    mockPrisma.automation.findMany.mockResolvedValue([campaign]);
    const processor = getProcessor();
    await processor(createMockJob());
    expect(mockSendPrivateReplyWithButton).toHaveBeenCalledExactlyOnceWith(
      expect.anything(),
      "ig_456",
      "comment_555",
      "English / Español",
      "English",
      "language:en",
      { title: "Español", payload: "language:es" },
    );
    const state = mockPrisma.contact.upsert.mock.calls.at(-1)![0].create;
    mockPrisma.contact.upsert.mockResolvedValueOnce({ ...state, id: "person" });
    mockPrisma.automation.findFirst.mockResolvedValueOnce({ defaultLanguage: "es" });
    mockPrisma.contact.updateMany.mockResolvedValue({ count: 1 });
    await processor(
      createMockPostbackJob({
        instagramAccountId: "ig_456",
        userId: "commenter_999",
        payload: "language:en",
        interactionAt: Date.now(),
      }),
    );
    expect(mockSendDirectMessage).toHaveBeenCalledExactlyOnceWith(
      expect.anything(),
      "ig_456",
      "commenter_999",
      "English variant",
    );
  });

  it("asks first, then delivers Spanish from a quick reply and arms capture", async () => {
    const { sendDirectMessageWithQuickReplies } = await import("@/lib/meta/client");
    const campaign = {
      ...generalDmAutomation,
      languageChoice: true,
      dmMessageEs: "Tu teléfono",
      captureSettings: { enabled: true },
    };
    mockPrisma.automation.findMany.mockResolvedValue([campaign]);
    const processor = getProcessor();
    await processor(createMockMessageJob());
    expect(sendDirectMessageWithQuickReplies).toHaveBeenCalledExactlyOnceWith(
      expect.anything(),
      "ig_456",
      "commenter_999",
      "English / Español",
      expect.any(Array),
    );
    expect(mockPrisma.phoneLead.createMany).not.toHaveBeenCalled();
    const state = mockPrisma.contact.upsert.mock.calls.at(-1)![0].create;
    mockPrisma.contact.upsert.mockResolvedValueOnce({ ...state, id: "person" });
    mockPrisma.automation.findFirst.mockResolvedValueOnce({ defaultLanguage: "en" });
    mockPrisma.contact.updateMany.mockResolvedValue({ count: 1 });

    await processor(
      createMockMessageJob({ messageId: "answer", messageText: "Español", quickReplyPayload: "language:es" }),
    );
    expect(mockPrisma.contact.updateMany).toHaveBeenLastCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ language: "es" }) }),
    );
    expect(mockSendDirectMessage).toHaveBeenCalledExactlyOnceWith(
      expect.anything(),
      "ig_456",
      "commenter_999",
      "Tu teléfono",
    );
    expect(mockPrisma.phoneLead.createMany).toHaveBeenCalledOnce();
  });

  it("replies only when the automation explicitly uses general DM scope", async () => {
    mockPrisma.automation.findMany.mockResolvedValue([generalDmAutomation]);
    const processor = getProcessor();
    await processor(createMockMessageJob());
    expect(mockPrisma.automation.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({
        dmTriggerEnabled: true, postId: null, matchAnyPost: false, pendingNextReel: false, isActive: true,
      }) })
    );
    expect(mockSendDirectMessage).toHaveBeenCalledTimes(1);
  });

  it.each(["home", "casa", "LINK"])("does not let post-scoped CTA %s escape into unrelated DMs", async (messageText) => {
    mockPrisma.automation.findMany.mockResolvedValue([{ ...mockAutomation, dmTriggerEnabled: true }]);
    const processor = getProcessor();
    await processor(createMockMessageJob({ messageText }));
    expect(mockSendDirectMessage).not.toHaveBeenCalled();
    expect(mockSendDirectMessageWithLinkButton).not.toHaveBeenCalled();
    expect(mockReserveWorkspaceDMSend).not.toHaveBeenCalled();
  });

  it("routes an overlapping general-DM keyword to one automation only", async () => {
    mockPrisma.automation.findMany.mockResolvedValue([
      { ...generalDmAutomation, id: "first" },
      { ...generalDmAutomation, id: "second" },
    ]);
    const processor = getProcessor();
    await processor(createMockMessageJob());
    expect(mockSendDirectMessage).toHaveBeenCalledTimes(1);
  });
});

describe("Phone capture worker", () => {
  const config = {
    enabled: true,
    language: "es",
    askEs: "¿Tu número?",
    confirmEs: "¡Gracias!",
    url: "https://example.org/hook",
  };
  const message = {
    id: "reply",
    attemptsMade: 0,
    name: "process-message",
    data: {
      instagramAccountId: "ig_456",
      senderId: "commenter_999",
      messageText: "619.665.0511",
      messageId: "m2",
      interactionAt: Date.now(),
    },
  };
  const lead = {
    id: "lead",
    automationId: mockAutomation.id,
    state: "waiting",
    openedAt: new Date(Date.now() - 10000),
  };
  it("uses the chosen capture language instead of the campaign default", async()=>{
    mockPrisma.contact.upsert.mockResolvedValueOnce({id:"contact",language:"en",lead});
    mockPrisma.automation.findFirst.mockResolvedValueOnce({languageChoice:true,captureSettings:{...config,confirmEn:"Thank you"}});
    mockPrisma.phoneLead.updateMany.mockResolvedValueOnce({count:1});
    await getProcessor()(message);
    expect(mockSendDirectMessage).toHaveBeenCalledExactlyOnceWith(expect.anything(),"ig_456","commenter_999","Thank you");
  });
  it("arms only after the opening button, follow gate and tracked reveal", async () => {
    const automation = {
      ...mockAutomation,
      captureSettings: config,
      openingDmEnabled: true,
      openingDmMessage: "Ready?",
      openingDmButtonLabel: "Continue",
      requireFollow: true,
      followPromptMessage: "Please follow",
      trackedLinks: [{ slug: "guide", label: "Guide", destinationUrl: "https://example.org" }],
    };
    mockPrisma.automation.findMany.mockResolvedValueOnce([automation]);
    mockPrisma.automation.findFirst.mockResolvedValue(automation);
    await getProcessor()(createMockJob());
    expect(mockSendPrivateReplyWithButton).toHaveBeenCalledWith(
      "decrypted_token", "ig_456", "comment_555", "Ready?", "Continue", "followcheck:auto_789",
    );
    const tap = createMockPostbackJob({
      instagramAccountId: "ig_456", userId: "commenter_999", payload: "followcheck:auto_789",
    });
    mockGetUserFollowStatus.mockResolvedValueOnce(false);
    await getProcessor()(tap);
    expect(mockSendDirectMessageWithButton.mock.calls[0][3]).toBe("Please follow");
    expect(mockPrisma.phoneLead.createMany).not.toHaveBeenCalled();
    mockPrisma.dmLog.findFirst.mockResolvedValueOnce({ matchedKeyword: "LINK", sourceMediaId: "media_101" });
    await getProcessor()(tap);
    expect(mockSendDirectMessageWithLinkButton).toHaveBeenCalledBefore(mockPrisma.phoneLead.createMany);
    expect(mockPrisma.phoneLead.createMany).toHaveBeenCalledWith({
      data: [
        {
          contactId: "contact",
          recipientId: "commenter_999",
          automationId: "auto_789",
          keyword: "LINK",
          mediaId: "media_101",
        },
      ],
      skipDuplicates: true,
    });
  });
  it("persists the handoff and webhook before confirmation, suppresses repeat deliveries", async () => {
    mockPrisma.contact.upsert
      .mockResolvedValueOnce({ id: "contact", lead })
      .mockResolvedValueOnce({
        id: "contact",
        lead: { ...lead, handoff: true },
      });
    mockPrisma.automation.findFirst.mockResolvedValue({
      captureSettings: config,
    });
    mockPrisma.phoneLead.updateMany.mockResolvedValue({ count: 1 });
    await getProcessor()(message);
    await getProcessor()(message);
    expect(mockPrisma.phoneLead.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          handoff: true,
          phone: "+16196650511",
          webhookPending: true,
          reply: "619.665.0511",
        }),
      }),
    );
    expect(mockSendDirectMessage).toHaveBeenCalledExactlyOnceWith(
      "decrypted_token",
      "ig_456",
      "commenter_999",
      "¡Gracias!",
    );
    expect(mockPrisma.automation.findMany).not.toHaveBeenCalled();
  });
  it.each([
    ["https://example.org/guide", 0, true],
    [null, 0, false],
    ["https://example.org/guide", 86400000, false],
    ["javascript:alert(1)", 0, false],
  ] as const)("handles capture URL %s at age %i", async (url, age, sent) => {
    mockPrisma.contact.upsert.mockResolvedValueOnce({
      id: "contact", lead: { ...lead, openedAt: new Date(0) },
    });
    mockPrisma.automation.findFirst.mockResolvedValueOnce({
      captureSettings: config, afterCaptureLinkUrl: url, afterCaptureMessageEs: "Tu guía",
    });
    mockPrisma.phoneLead.updateMany.mockResolvedValue({ count: 1 });
    await getProcessor()({ ...message, data: { ...message.data, interactionAt: Date.now() - age } });
    if (sent) {
      expect(mockSendDirectMessage).toHaveBeenCalledBefore(mockSendDirectMessageWithLinkButton);
      expect(mockSendDirectMessageWithLinkButton).toHaveBeenCalledExactlyOnceWith(
        "decrypted_token", "ig_456", "commenter_999", "Tu guía", [{ title: "Obtener el link", url }],
      );
      expect(mockPrisma.phoneLead.update).toHaveBeenCalledWith({
        where: { id: "lead" }, data: { afterCaptureLinkSent: true },
      });
    } else {
      expect(mockSendDirectMessageWithLinkButton).not.toHaveBeenCalled();
      if (age) expect(mockSendDirectMessage).not.toHaveBeenCalled();
    }
  });
  const url = "https://example.org/offer";
  it.each([
    ["en", false, false, null, "Get the link"],
    ["es", true, true, "Mi oferta", "Mi oferta"],
    ["en", true, null, "Claim offer", "Claim offer"],
    ["en", true, false, null, null],
  ] as const)("delivers the %s link with gate %s and follow status %s", async (language, gate, follows, label, title) => {
    mockPrisma.contact.upsert.mockResolvedValueOnce({ id: "contact", lead });
    mockPrisma.automation.findFirst.mockResolvedValueOnce({
      captureSettings: { ...config, language }, afterCaptureLinkUrl: url,
      afterCaptureRequireFollow: gate, followPromptMessage: "Please follow",
      [language === "es" ? "afterCaptureLinkButtonLabelEs" : "afterCaptureLinkButtonLabelEn"]: label,
    });
    mockPrisma.phoneLead.updateMany.mockResolvedValue({ count: 1 });
    mockGetUserFollowStatus.mockResolvedValue(follows);
    await getProcessor()(message);
    expect(mockSendDirectMessage).toHaveBeenCalledOnce();
    expect(mockGetUserFollowStatus).toHaveBeenCalledTimes(gate ? 1 : 0);
    if (title) {
      expect(mockSendDirectMessageWithLinkButton.mock.calls[0][4]).toEqual([{ title, url }]);
    } else {
      expect(mockSendDirectMessageWithButton).toHaveBeenCalledWith(
        "decrypted_token", "ig_456", "commenter_999", "Please follow", "i'm following", "capturefollow:auto_789",
      );
      expect(mockSendDirectMessageWithLinkButton).not.toHaveBeenCalled();
      expect(mockPrisma.phoneLead.update).not.toHaveBeenCalled();
    }
  });

  it.each([true, false])("rechecks a handed-off capture on tap (following %s)", async (follows) => {
    const captured = { ...lead, handoff: true, state: "captured", phone: "+16196650511",
      afterCaptureLinkUrl: url, afterCaptureLinkSent: null, updatedAt: new Date() };
    mockPrisma.contact.upsert.mockResolvedValueOnce({ id: "contact", lead: captured, language: "en" });
    mockPrisma.automation.findFirst.mockResolvedValueOnce({
      captureSettings: config, languageChoice: true, afterCaptureRequireFollow: true,
      afterCaptureLinkButtonLabelEn: "Download", followPromptButtonLabel: "Check again",
    });
    mockPrisma.phoneLead.updateMany.mockResolvedValue({ count: 1 });
    mockGetUserFollowStatus.mockResolvedValue(follows);
    const tap = createMockPostbackJob({
      instagramAccountId: "ig_456", userId: "commenter_999", payload: "capturefollow:auto_789",
    });
    await getProcessor()(tap);
    expect(mockPrisma.automation.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ id: "auto_789", isActive: true }),
    }));
    expect(mockSendDirectMessage).not.toHaveBeenCalled();
    if (follows) {
      expect(mockSendDirectMessageWithLinkButton.mock.calls[0][4]).toEqual([{ title: "Download", url }]);
      expect(mockPrisma.phoneLead.update).toHaveBeenCalledWith({
        where: { id: "lead" }, data: { afterCaptureLinkSent: true },
      });
      mockPrisma.contact.upsert.mockResolvedValueOnce({ id: "contact", lead: { ...captured, afterCaptureLinkSent: true } });
      await getProcessor()(tap);
      expect(mockSendDirectMessageWithLinkButton).toHaveBeenCalledOnce();
    } else {
      expect(mockSendDirectMessageWithButton).toHaveBeenCalledWith(
        "decrypted_token", "ig_456", "commenter_999", expect.any(String), "Check again", "capturefollow:auto_789",
      );
      expect(mockSendDirectMessageWithLinkButton).not.toHaveBeenCalled();
      expect(mockPrisma.phoneLead.update).not.toHaveBeenCalled();
    }
  });
  it("stops after the second invalid reply", async () => {
    mockPrisma.contact.upsert
      .mockResolvedValueOnce({ id: "contact", lead })
      .mockResolvedValueOnce({
        id: "contact",
        lead: { ...lead, state: "retry", messageId: "m1" },
      });
    mockPrisma.automation.findFirst.mockResolvedValue({
      captureSettings: config,
    });
    mockPrisma.phoneLead.updateMany.mockResolvedValue({ count: 1 });
    for (const messageId of ["m1", "m2"])
      await getProcessor()({
        ...message,
        data: { ...message.data, messageText: "no", messageId },
      });
    expect(mockSendDirectMessage).toHaveBeenCalledExactlyOnceWith(
      "decrypted_token",
      "ig_456",
      "commenter_999",
      "¿Tu número?",
    );
    expect(mockPrisma.phoneLead.updateMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ state: "stopped" }),
      }),
    );
  });
  it("skips comments after handoff", async () => {
    mockPrisma.phoneLead.findFirst.mockResolvedValueOnce({ id: "lead" });
    await getProcessor()(createMockJob());
    expect(mockSendPrivateReply).not.toHaveBeenCalled();
  });
});
