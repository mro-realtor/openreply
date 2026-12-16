"use client";

import { LogicEditor, type Targets } from "./sequence-logic";
import { outputs, type Logic } from "@/lib/sequences/logic";
import { sequenceSteps } from "@/lib/sequences/rules";
import SequenceTriggerForm, { type SavedSequenceTrigger } from "@/components/sequence-trigger-form";
import SequenceRouteCanvas from "@/components/sequence-route-canvas";
import { normalizeSequenceGraph, traceSequencePath } from "@/lib/sequences/graph";
import { useEffect, useState } from "react";

type ContentBlock = { type: "image" | "pdf" | "data" | "audio" | "video" | "card" | "gallery" | "dynamic"; url?: string; title?: string };
type Step = { logic?: Logic; id?: string; routes?: Record<string, string | null>; quickReplies?: { id: string; title: string }[]; buttons?: { title: string; url: string }[]; contentBlocks?: ContentBlock[]; position?: { x: number; y: number }; message: string; delayMinutes: number };

type Campaign = {
  id: string;
  name: string;
  dmTriggerEnabled: boolean;
  isActive: boolean;
  keywords: string[];
  matchAnyWord: boolean;
};

const control = "rounded-md border border-[#dce0e5] bg-white px-3 py-2 text-sm font-medium hover:bg-[#f7f9fb]";
const blue = "rounded-md bg-[#0069dc] px-4 py-2 text-sm font-semibold text-white hover:bg-[#005cbe] disabled:opacity-50";
const card = "w-full rounded-2xl border border-[#e6e8eb] bg-white p-5 text-left shadow-sm";

const triggerTypes = [
  { id: "comment", name: "Post or Reel Comments", description: "User comments on your Post or Reel" },
  { id: "dm", name: "Instagram Message", description: "User sends a message" },
  { id: "messenger", name: "Facebook Messenger", description: "User sends a message to a connected Facebook Page" },
  { id: "story", name: "Story Reply via DM keyword", description: "User replies to your Story with a matching message" },
] as const;
type Trigger = typeof triggerTypes[number]["id"];

export default function SequenceFlowBuilder({
  targets, steps, initialIndex, campaigns, assignedIds, editable, onBack, onSave, sequenceId, onTriggerAdded,
}: {
  targets: Targets;
  sequenceId: string;
  onTriggerAdded: (trigger: SavedSequenceTrigger) => void;
  steps: Step[];
  initialIndex: number;
  campaigns: Campaign[];
  assignedIds: string[];
  editable: boolean;
  onBack: () => void;
  onSave: (steps: Step[], campaignIds: string[]) => void;
}) {
  const [index, setIndex] = useState(initialIndex);
  const [messages, setMessages] = useState<Step[]>(() => steps.map(step => ({...step, id: step.id ?? globalThis.crypto.randomUUID()})));
  const [past, setPast] = useState<Step[][]>([]);
  const [future, setFuture] = useState<Step[][]>([]);

  function changeMessages(update: Step[] | ((current: Step[]) => Step[])) {
    const next = typeof update === "function" ? update(messages) : update;
    setPast((items) => [...items, messages].slice(-50));
    setFuture([]);
    setMessages(next);
  }

  function undo() {
    if (!past.length) return;
    setFuture((items) => [messages, ...items].slice(0, 50));
    setIndex(current => Math.min(current, past[past.length - 1].length - 1));
    setMessages(past[past.length - 1]);
    setPast((items) => items.slice(0, -1));
  }

  function redo() {
    if (!future.length) return;
    setPast((items) => [...items, messages].slice(-50));
    setIndex(current => Math.min(current, future[0].length - 1));
    setMessages(future[0]);
    setFuture((items) => items.slice(1));
  }

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (!editable || !(event.ctrlKey || event.metaKey)) return;
      if (event.key.toLowerCase() === "z" && !event.shiftKey) {
        event.preventDefault();
        undo();
      } else if (event.key.toLowerCase() === "y" || (event.key.toLowerCase() === "z" && event.shiftKey)) {
        event.preventDefault();
        redo();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });


  const [moreBlocks, setMoreBlocks] = useState(false);
  const [panelCollapsed, setPanelCollapsed] = useState(false);
  const message = messages[index].message;
  const setMessage = (value: string) => changeMessages((current) =>
    current.map((step, position) => position === index ? { ...step, message: value } : step)
  );
  function addMessage() {
    const newId = globalThis.crypto.randomUUID();
    changeMessages((current) => {
      const identified = current.map((step) => ({ ...step, id: step.id ?? globalThis.crypto.randomUUID() }));
      return [
        ...identified.map((step, position) => position === index
          ? step.quickReplies?.length || step.logic ? step : { ...step, routes: { ...step.routes, next: newId } }
          : step),
        { id: newId, routes: { next: null }, message: "", delayMinutes: 0 },
      ];
    });
    setIndex(messages.length);
    setPanel("message");
  }
  const [ids, setIds] = useState(assignedIds);
  const [panel, setPanel] = useState<"triggers" | "message" | "preview" | undefined>("message");
  const [basic, setBasic] = useState(false);
  const [search, setSearch] = useState("");
  const [trigger, setTrigger] = useState<Trigger>();
  const [uploading, setUploading] = useState<number | null>(null);
  const choices = campaigns.filter((campaign) => trigger === "comment" || campaign.dmTriggerEnabled);

  const openTriggers = () => {
    setSearch("");
    setTrigger(undefined);
    setPanel("triggers");
  };

  const buttons = messages[index].buttons ?? [];
  const quickReplies = messages[index].quickReplies ?? [];
  function setQuickReplies(next: NonNullable<Step["quickReplies"]>) {
    changeMessages((current) => current.map((step, position) => position === index ? {
      ...step,
      quickReplies: next,
      routes: Object.fromEntries([
        ...(next.length ? [] : [["next", null]]),
        ...next.map((reply) => [`quickReply:${reply.id}`, step.routes?.[`quickReply:${reply.id}`] ?? null]),
      ]),
    } : step));
  }
  function updateQuickReply(replyIndex: number, value: Partial<NonNullable<Step["quickReplies"]>[number]>) {
    const updated = quickReplies.map((reply, position) => position === replyIndex ? { ...reply, ...value } : reply);
    if (value.id && value.id !== quickReplies[replyIndex]?.id) {
      const oldKey = `quickReply:${quickReplies[replyIndex]?.id}`;
      const newKey = `quickReply:${value.id}`;
      changeMessages((current) => current.map((step, position) => position === index ? {
        ...step,
        quickReplies: updated,
        routes: Object.fromEntries(Object.entries(step.routes ?? {}).map(([key, target]) => [key === oldKey ? newKey : key, target])),
      } : step));
    } else setQuickReplies(updated);
  }
  function setButtons(buttons: NonNullable<Step["buttons"]>) {
    changeMessages(current => current.map((step, position) => position === index ? { ...step, buttons } : step));
  }
  const contentBlocks = messages[index].contentBlocks ?? [];
  const blockNames: Array<[ContentBlock["type"], string]> = [["image", "Image"], ["pdf", "PDF"], ["data", "Data Collection"], ["audio", "Audio"], ["video", "Video"], ["card", "Card"], ["gallery", "Gallery"], ["dynamic", "Dynamic Content"]];
  function addBlock(type: ContentBlock["type"]) { changeMessages(current => current.map((step, position) => position === index ? { ...step, contentBlocks: [...(step.contentBlocks ?? []), { type, url: "", title: "" }] } : step)); }
  function updateBlock(blockIndex: number, value: Partial<ContentBlock>) { changeMessages(current => current.map((step, position) => position === index ? { ...step, contentBlocks: (step.contentBlocks ?? []).map((block, item) => item === blockIndex ? { ...block, ...value } : block) } : step)); }
  async function uploadBlock(blockIndex: number, file: File) {
    setUploading(blockIndex);
    try {
      const form = new FormData();
      form.set("file", file);
      const response = await fetch("/api/media/upload", { method: "POST", body: form });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Upload failed");
      updateBlock(blockIndex, { url: result.url, title: result.filename });
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "Upload failed");
    } finally { setUploading(null); }
  }
  function updateButton(index: number, value: Partial<NonNullable<Step["buttons"]>[number]>) {
    setButtons(buttons.map((button, position) => position === index ? { ...button, ...value } : button));
  }
  const invalidMessage = messages.some(step => (!step.logic && !step.message.trim()) || Boolean(step.quickReplies?.some((reply) => !reply.id.trim() || !reply.title.trim())) || Boolean(step.buttons?.length && (
    step.message.trim().length > 640 || step.buttons.some(button => {
      try { return !button.title.trim() || !["http:", "https:"].includes(new URL(button.url).protocol); }
      catch { return true; }
    })
  )));

  const result = sequenceSteps.safeParse(messages);
  const composer = (
    <div className="space-y-3">
      <fieldset disabled={!editable}>
        <LogicEditor step={messages[index]} steps={messages} targets={targets} update={(logic, routes) => {
          changeMessages(current => current.map((step, i) => {
            if (i !== index) return step;
            const next = step.routes === undefined ? current[i+1]?.id ?? null : step.routes.next ?? null;
            return { id:step.id, position:step.position, message:logic ? "" : step.message, delayMinutes:step.delayMinutes, logic,
              routes:routes ?? Object.fromEntries(outputs(logic).map(key=>[key,
                logic?.type==="action" && logic.action==="handoff" ? null : key==="next" ? next : step.routes?.[key] ?? null])) };
          }));
        }}/>
      </fieldset>
      {!result.success && !invalidMessage && <p role="alert" className="text-sm text-red-700">{result.error.issues[0].message}</p>}
      {!messages[index].logic && <>
      <p className="border-b border-[#e5e7eb] pb-4 text-sm">Send <span className="font-medium text-[#0069dc]">within 24 hour window</span></p>
      <label className="sr-only" htmlFor="sequence-message-text">Send Message</label>
      <textarea id="sequence-message-text" placeholder="Enter your text…" rows={6}
        className="w-full rounded-lg border border-[#dce0e5] bg-[#f7f7f8] p-3 text-sm outline-offset-2"
        maxLength={1000} readOnly={!editable} value={message} onChange={(event) => setMessage(event.target.value)} />
      <div className="flex justify-between text-xs text-[#535d6c]">
        <button type="button" disabled={!editable || message.length > 990}
          className="font-medium text-[#0069dc] disabled:opacity-50" onClick={() => setMessage(message + "{username}")}>Insert username</button>
        <span>{message.length}/1000</span>
      </div>
      {quickReplies.map((reply, position) => <div key={reply.id} className="grid gap-2 rounded border border-[#dce0e5] p-3 text-sm">
        <label>Quick reply title<input aria-label={`Quick reply ${position + 1} title`} className={control + " w-full"} value={reply.title} maxLength={20} readOnly={!editable}
          onChange={event => updateQuickReply(position, { title: event.target.value })} /></label>
        <label>Route<select aria-label={`Quick reply ${position + 1} route`} className={control + " w-full"} disabled={!editable}
          value={messages.findIndex((candidate) => candidate.id === messages[index].routes?.[`quickReply:${reply.id}`])}
          onChange={event => {
            const targetIndex = event.target.value === "" ? -1 : Number(event.target.value);
            const targetId = targetIndex < 0 ? null : messages[targetIndex]?.id ?? null;
            changeMessages(current => current.map((step, position) => position === index ? {
              ...step, routes: { ...step.routes, [`quickReply:${reply.id}`]: targetId },
            } : step));
          }}>
          <option value="-1">End flow</option>
          {messages.map((candidate, targetIndex) => targetIndex === index ? null : <option key={candidate.id ?? targetIndex} value={targetIndex}>Send Message{targetIndex ? ` #${targetIndex + 1}` : ""}</option>)}
        </select></label>
        {editable && <button type="button" className={control} onClick={() => setQuickReplies(quickReplies.filter((_, item) => item !== position))}>Remove quick reply</button>}
      </div>)}
      {editable && quickReplies.length < 13 && !buttons.length && <button type="button" className={control + " w-full"}
        onClick={() => setQuickReplies([...quickReplies, { id: globalThis.crypto.randomUUID(), title: "" }])}>+ Add Quick Reply</button>}
      {quickReplies.length > 0 && <p className="text-xs text-[#535d6c]">Quick replies route a contact to the selected message. Instagram allows up to 13 choices.</p>}
      {buttons.map((button, position) => <div key={position} className="grid gap-2 rounded border border-[#dce0e5] p-3 text-sm">
        <label>Button title<input className={control + " w-full"} value={button.title} maxLength={20} readOnly={!editable}
          onChange={event => updateButton(position, { title: event.target.value })} /></label>
        <label>Website URL<input className={control + " w-full"} type="url" value={button.url} readOnly={!editable}
          onChange={event => updateButton(position, { url: event.target.value })} /></label>
        {editable && <button type="button" className={control} onClick={() => setButtons(buttons.filter((_, item) => item !== position))}>Remove button</button>}
      </div>)}
      {editable && buttons.length < 3 && !quickReplies.length && <button type="button" className={control + " w-full"}
        onClick={() => setButtons([...buttons, { title: "", url: "" }])}>+ Add Button</button>}
      {buttons.length > 0 && <p className="text-xs text-[#535d6c]">Website buttons require a title, an HTTP or HTTPS URL, and a message of up to 640 characters.</p>}
      <div className="space-y-2 border-t border-[#e5e7eb] pt-4">
        <p className="text-xs text-[#535d6c]">Content blocks</p>
        <button type="button" className="w-full rounded-lg border border-dashed border-[#cbd1d8] p-3 text-left text-sm"
          onClick={() => document.getElementById("sequence-message-text")?.focus()}>Text</button>
        <div className="grid gap-2 sm:grid-cols-2">{blockNames.filter(([type]) => moreBlocks || ["image", "pdf", "data"].includes(type)).map(([type, name]) => <button key={type} type="button" disabled={!editable} className="rounded-lg border border-dashed border-[#cbd1d8] p-3 text-left text-sm hover:border-[#0069dc] disabled:opacity-50" onClick={() => addBlock(type)}><span>{name}</span><span className="mt-1 block text-xs text-[#697586]">Add block</span></button>)}</div>
        {contentBlocks.map((block, blockIndex) => <div key={`${block.type}-${blockIndex}`} className="space-y-2 rounded-lg border border-[#cbd1d8] bg-[#f8fafc] p-3"><div className="flex items-center justify-between text-sm font-medium"><span>{blockNames.find(([type]) => type === block.type)?.[1]}</span>{editable && <button type="button" className="text-xs text-red-600" onClick={() => changeMessages(current => current.map((step, position) => position === index ? { ...step, contentBlocks: (step.contentBlocks ?? []).filter((_, item) => item !== blockIndex) } : step))}>Remove</button>}</div>{block.type === "data" ? <input className={control + " w-full"} placeholder="What should we ask?" value={block.title ?? ""} readOnly={!editable} onChange={event => updateBlock(blockIndex, { title: event.target.value })} /> : <>{["image", "pdf", "audio", "video"].includes(block.type) && <label className="block cursor-pointer rounded-md border border-dashed border-[#9bbbe0] bg-white p-3 text-center text-xs text-[#0069dc]">{uploading === blockIndex ? "Uploading…" : block.url ? `Attached: ${block.title || "file"}` : `Upload ${block.type}`}<input className="sr-only" type="file" accept={block.type === "image" ? "image/*" : block.type === "pdf" ? "application/pdf" : block.type === "audio" ? "audio/*" : "video/*"} disabled={!editable || uploading !== null} onChange={event => { const file = event.target.files?.[0]; if (file) void uploadBlock(blockIndex, file); event.currentTarget.value = ""; }} /></label>}{block.type === "card" || block.type === "gallery" || block.type === "dynamic" ? <><input className={control + " w-full"} placeholder="Media URL" type="url" value={block.url ?? ""} readOnly={!editable} onChange={event => updateBlock(blockIndex, { url: event.target.value })} /><input className={control + " w-full"} placeholder="Title or dynamic key" value={block.title ?? ""} readOnly={!editable} onChange={event => updateBlock(blockIndex, { title: event.target.value })} /></> : null}</>}</div>)}
        <div className="rounded-lg border border-[#cbd1d8] p-3">
          <label className="flex items-center justify-between gap-3 text-sm font-medium" htmlFor="sequence-delay-minutes">
            Delay
            <span className="flex items-center gap-2 font-normal">
              <input id="sequence-delay-minutes" aria-label="Delay minutes" type="number" min={0} max={1439}
                className="w-20 rounded-md border border-[#dce0e5] px-2 py-1 text-right" value={messages[index].delayMinutes}
                disabled={!editable} onChange={(event) => changeMessages((current) => current.map((step, position) => position === index
                  ? { ...step, delayMinutes: Math.max(0, Math.min(1439, Number(event.target.value) || 0)) }
                  : step))} />
              minutes
            </span>
          </label>
          <p className="mt-1 text-xs text-[#535d6c]">Wait before sending this message. Instagram sequences must stay within 24 hours.</p>
        </div>
        <button type="button" className={control + " w-full text-left"} aria-expanded={moreBlocks}
          onClick={() => setMoreBlocks(!moreBlocks)}>{moreBlocks ? "Show less" : "More"}</button>
      </div>
      </>}
    </div>
  );

  const preview = (
    <div className="space-y-3">
      <div className="mx-auto max-w-[280px] rounded-3xl border-4 border-[#30343a] bg-white p-4">
        <div className="border-b border-[#e5e7eb] pb-3 text-center text-sm font-semibold">Instagram preview</div>
        {traceSequencePath(messages).map((stepIndex, pathIndex) => (
          <div key={messages[stepIndex].id ?? stepIndex} className="mt-3">
            {pathIndex > 0 && <p className="mb-1 text-center text-xs text-[#697586]">Next Step</p>}
            <p className="whitespace-pre-wrap break-words rounded-2xl bg-[#f0f1f3] p-3 text-sm">
              {messages[stepIndex].logic?.type || messages[stepIndex].message.trim() || "Your message appears here."}
            </p>
            {messages[stepIndex].quickReplies?.map((reply) => (
              <p key={reply.id} className="mt-1 rounded-lg border border-[#dce0e5] p-2 text-center text-sm text-[#0069dc]">{reply.title || "Quick reply"}</p>
            ))}
            {messages[stepIndex].buttons?.map((button, buttonIndex) => (
              <p key={buttonIndex} className="mt-1 rounded-lg border border-[#dce0e5] p-2 text-center text-sm text-[#0069dc]">
                {button.title || "Website button"}
              </p>
            ))}
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <section className="overflow-hidden rounded-lg border border-[#dfe1e5] bg-[#f3f3f4]">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#dfe1e5] bg-white px-5 py-3">
        <div className="flex items-center gap-3">
          <button className={control} onClick={onBack} aria-label="Back to sequence">←</button>
          <h1 className="text-lg font-semibold">Edit</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className={control} aria-label="Undo" disabled={!editable || past.length === 0} onClick={undo}>Undo</button>
          <button className={control} aria-label="Redo" disabled={!editable || future.length === 0} onClick={redo}>Redo</button>
          <button className={control} onClick={() => { setBasic(!basic); setPanel(undefined); }}>
            Go to {basic ? "Flow" : "Basic"} Builder
          </button>
          <button className={control} onClick={() => setPanel(panel === "preview" ? undefined : "preview")}>Preview</button>
          {editable && <button className={blue} disabled={invalidMessage || !result.success} onClick={() => onSave(normalizeSequenceGraph(messages.map((step) => ({ ...step, message: step.message.trim() }))), ids)}>Save Flow</button>}
        </div>
      </header>

      <div className="relative flex min-h-[calc(100dvh-12rem)] flex-col lg:flex-row">
        {panel && (
          <aside className={`${panelCollapsed ? "lg:w-12" : "lg:w-[340px]"} z-10 max-h-[calc(100dvh-10rem)] w-full shrink-0 overflow-y-auto border-r border-[#dfe1e5] bg-white transition-[width]`}>
            <div className={`flex items-center justify-between gap-2 px-4 py-4 font-semibold ${panel === "triggers" ? "bg-[#ddf6e8]" : panel === "message" ? "bg-[#f1dbf4]" : "bg-[#e5f1ff]"}`}>
              {!panelCollapsed && (panel === "triggers" ? "Start automation when…" : panel === "message" ? `Send Message${index ? ` #${index + 1}` : ""}` : "Preview")}
              <div className="flex items-center gap-1"><button className="px-2" aria-label={panelCollapsed ? "Expand panel" : "Collapse panel"} onClick={() => setPanelCollapsed(value => !value)}>{panelCollapsed ? "→" : "←"}</button>{!panelCollapsed && <button className="px-2" aria-label="Close panel" onClick={() => setPanel(undefined)}>×</button>}</div>
            </div>
            {!panelCollapsed && <div className="space-y-3 p-4">
              {panel === "message" && composer}
              {panel === "preview" && preview}
              {panel === "triggers" && (
                <>
                  {trigger ? (
                    <>
                      <button className="text-sm text-[#0069dc]" onClick={() => setTrigger(undefined)}>← Instagram triggers</button>
                      {editable && <SequenceTriggerForm key={trigger} sequenceId={sequenceId}
                        type={trigger === "comment" ? "comment" : trigger === "messenger" ? "messenger" : "dm"} onAdd={(saved) => {
                          setIds((current) => [...current, saved.id]);
                          onTriggerAdded(saved);
                          setTrigger(undefined);
                          setPanel(undefined);
                        }} />}
                      {choices.length > 0 && <p className="text-sm font-medium">Use an existing campaign</p>}
                      {choices.map((campaign) => (
                        <label key={campaign.id} className="flex items-start gap-2 rounded-lg border border-[#e0e4e8] p-3 text-sm">
                          <input type="checkbox" disabled={!editable} checked={ids.includes(campaign.id)}
                            onChange={(event) => setIds((value) => event.target.checked
                              ? [...value, campaign.id] : value.filter((id) => id !== campaign.id))} />
                          <span>{campaign.name}{!campaign.isActive && " (paused)"}
                            <small className="block text-[#535d6c]">
                              {campaign.matchAnyWord ? "Any word" : campaign.keywords.join(", ")}
                            </small>
                          </span>
                        </label>
                      ))}

                    </>
                  ) : (
                    <>
                      <input type="search" aria-label="Search in Instagram" placeholder="Search in Instagram"
                        className="w-full rounded-md border border-[#dce0e5] p-2 text-sm"
                        value={search} onChange={(event) => setSearch(event.target.value)} />
                      <h2 className="text-sm font-semibold text-[#0069dc]">Channels</h2>
                      {triggerTypes.filter((item) => `${item.name} ${item.description}`.toLowerCase().includes(search.toLowerCase())).map((item) => (
                        <button key={item.id} className="block w-full rounded-lg border border-[#e0e4e8] p-3 text-left hover:bg-[#f4f9ff]"
                          onClick={() => setTrigger(item.id)}>
                          <span className="block text-sm font-semibold">{item.name}</span>
                          <span className="text-xs text-[#535d6c]">{item.description}</span>
                        </button>
                      ))}
                    </>
                  )}
                </>
              )}
            </div>}
          </aside>
        )}
        {basic ? (
          <div className="grid flex-1 gap-5 p-5 md:grid-cols-2">
            <div className={card}>
              <h2 className="mb-4 text-sm font-semibold">Starting Step</h2>
              <select aria-label="Message step" className={control + " mb-4"} value={index}
                onChange={(event) => setIndex(Number(event.target.value))}>
                {messages.map((_, position) => <option key={position} value={position}>Send Message {position + 1}</option>)}
              </select>
              {composer}
              <button className={control + " mt-4"} onClick={openTriggers}>+ New Trigger</button>
            </div>
            {preview}
          </div>
        ) : (
          <SequenceRouteCanvas
            steps={messages}
            selectedIndex={index}
            editable={editable}
            onSelectStep={(selectedIndex) => { setIndex(selectedIndex); setPanel("message"); }}
            onMessagesChange={changeMessages}
            onAddMessage={addMessage}
            onOpenTriggers={openTriggers}
          />
        )}
      </div>
    </section>
  );
}
