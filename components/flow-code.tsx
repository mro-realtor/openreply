"use client";

import { useEffect, useState } from "react";

export default function FlowCode({ kind, flowId }: { kind: "automation" | "sequence"; flowId: string }) {
  const [code, setCode] = useState<string | null>();
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  async function change(action: string) {
    setBusy(true);
    setError(false);
    try {
      const response = await fetch("/api/flow-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, flowId, action }),
      });
      if (response.status === 403) return;
      if (!response.ok) throw new Error();
      setCode((await response.json()).code);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/flow-code", {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind, flowId, action: "read" }),
    })
      .then(async (response) => {
        if (response.status === 403) return;
        if (!response.ok) throw new Error();
        setCode((await response.json()).code);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [kind, flowId]);
  if (error)
    return (
      <p role="alert">
        Could not load test mode.{" "}
        <button type="button" onClick={() => change("read")}>
          Retry
        </button>
      </p>
    );
  if (code === undefined) return null;
  return (
    <fieldset disabled={busy} className="space-y-2 rounded-lg border border-gray-200 p-3 text-sm">
      <legend className="px-1 font-medium">Test mode</legend>
      {code && (
        <>
          <p>
            DM this exact code to test the saved flow, even when paused. Anyone with the code can run it for
            themselves.
          </p>
          <code className="block select-all break-all">{code}</code>
        </>
      )}
      <button type="button" className="mr-4 text-blue-700" onClick={() => change("generate")}>
        {code ? "Regenerate code" : "Enable test code"}
      </button>
      {code && (
        <button type="button" onClick={() => change("disable")}>
          Disable
        </button>
      )}
    </fieldset>
  );
}
