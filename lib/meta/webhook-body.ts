const MAX_WEBHOOK_BODY_BYTES = 1024 * 1024;

export async function readWebhookBody(request: Request): Promise<Buffer | null> {
  if (Number(request.headers.get("content-length")) > MAX_WEBHOOK_BODY_BYTES) {
    return null;
  }

  const reader = request.body?.getReader();
  if (!reader) return Buffer.alloc(0);

  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return Buffer.concat(chunks, size);

      size += value.byteLength;
      if (size > MAX_WEBHOOK_BODY_BYTES) {
        void reader.cancel().catch(() => {});
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
}
