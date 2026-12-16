import { generateFlowCode } from "@/lib/flow-code";
import { z } from "zod";
import { getCurrentWorkspaceContext } from "@/lib/workspace-access";
import { prisma } from "@/lib/db/client";

const input = z.object({
  kind: z.enum(["automation", "sequence"]),
  flowId: z.string().min(1),
  action: z.enum(["read", "generate", "disable"]),
});

export async function POST(request: Request) {
  const context = await getCurrentWorkspaceContext();
  if (context?.role !== "OWNER") return Response.json({}, { status: 403 });
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({}, { status: 400 });
  const { kind, flowId, action } = parsed.data;
  const query = { where: { id: flowId, workspaceId: context.workspaceId }, select: { id: true } };
  const flow =
    kind === "automation" ? await prisma.automation.findFirst(query) : await prisma.sequence.findFirst(query);
  if (!flow) return Response.json({}, { status: 404 });
  const key = { kind, flowId };
  const where = { kind_flowId: key };
  if (action === "disable") {
    await prisma.flowCode.deleteMany({ where: key });
    return Response.json({ code: null });
  }
  if (action === "generate") {
    const code = generateFlowCode();
    await prisma.flowCode.upsert({ where, create: { ...key, code }, update: { code } });
    return Response.json({ code });
  }
  return Response.json({ code: (await prisma.flowCode.findUnique({ where }))?.code ?? null });
}
