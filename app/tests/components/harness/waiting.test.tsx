import { afterAll, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { act } from "react";
import type { Root } from "react-dom/client";
import type { HarnessItem, HarnessRun } from "@/lib/harness";
import { clientMarkup } from "../clientMarkup";
import { restoreGlobals } from "../restoreGlobals";

const dom = clientMarkup();
const before = Object.getOwnPropertyDescriptors(globalThis);
let rewinds: { mockRestore(): void };
let createRoot: typeof import("react-dom/client").createRoot;
let store: typeof import("@/stores/chat/harnessStore").useHarnessStore;
let beams: typeof import("@/stores/chat/beamStore").useBeamStore;
let ComposerBeam: typeof import("@/components/harness/composer/ComposerBeam").ComposerBeam;
let BEAM_FADE_MS: number;
let WaitingOrb: typeof import("@/components/harness/timeline/WaitingOrb").WaitingOrb;
let FailedCard: typeof import("@/components/harness/timeline/FailedCard").FailedCard;
let TooltipProvider: typeof import("@/components/ui/tooltip").TooltipProvider;

beforeAll(async () => {
  dom.install();
  const media = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  Object.assign(window, { matchMedia: media });
  Object.assign(globalThis, { matchMedia: media });
  ({ createRoot } = await import("react-dom/client"));
  ({ useHarnessStore: store } = await import("@/stores/chat/harnessStore"));
  ({ useBeamStore: beams } = await import("@/stores/chat/beamStore"));
  ({ ComposerBeam, BEAM_FADE_MS } = await import("@/components/harness/composer/ComposerBeam"));
  ({ WaitingOrb } = await import("@/components/harness/timeline/WaitingOrb"));
  ({ FailedCard } = await import("@/components/harness/timeline/FailedCard"));
  ({ TooltipProvider } = await import("@/components/ui/tooltip"));
  // Rust says whether a bridge can take a question back; this one can.
  const { capabilities } = await import("@/lib/harness");
  const answer = { ...capabilities.of("claude"), rewind: "native" as const };
  rewinds = spyOn(capabilities, "of").mockReturnValue(answer);
});
afterAll(async () => {
  rewinds.mockRestore();
  await dom.restore();
  await restoreGlobals({ matchMedia: null }, before);
});

const T = 9;
const item = (id: number, kind: HarnessItem["kind"], content: string): HarnessItem => ({
  id, thread_id: T, kind, ref_id: null, content, meta: null, created_at: "2026-01-01 00:00:00", run_id: 1,
});
const live = (running: boolean, streaming = "") => ({ [T]: { running, streaming, thinking: "", toolOutput: {}, ended: null } });
const question = item(1, "user", "Why?");

beforeEach(() => {
  store.setState({ items: { [T]: [question] }, live: live(true), runs: {}, threads: [] });
  beams.setState({ running: {} });
});

async function mount(node: React.ReactElement) {
  const host = document.body.appendChild(document.createElement("div"));
  const root: Root = createRoot(host);
  await act(async () => root.render(node));
  return { host, unmount: () => act(async () => { root.unmount(); host.remove(); }) };
}
const sleep = (ms: number) => act(() => new Promise<void>((r) => setTimeout(r, ms)));

describe("the composer's beam", () => {
  const state = (host: Element) => host.querySelector("[data-composer-beam]")?.getAttribute("data-composer-beam") ?? null;

  test("runs from send until the first content, fades, then leaves", async () => {
    const view = await mount(<ComposerBeam threadId={T} radius={16} />);
    expect(state(view.host)).toBe("running");
    expect(beams.getState().running[T]).toBe(1);
    await act(async () => store.setState({ items: { [T]: [question, item(2, "tool", "search")] } }));
    expect(state(view.host)).toBe("fading");
    expect(beams.getState().running[T]).toBe(0);
    await sleep(BEAM_FADE_MS + 50);
    expect(state(view.host)).toBeNull();
    await view.unmount();
  });

  test("streaming text ends it too, and an idle chat draws none", async () => {
    store.setState({ live: live(true, "The median") });
    const view = await mount(<ComposerBeam threadId={T} radius={16} />);
    expect(state(view.host)).toBeNull();
    await view.unmount();
    store.setState({ live: live(false) });
    const idle = await mount(<ComposerBeam threadId={T} radius={16} />);
    expect(state(idle.host)).toBeNull();
    await idle.unmount();
  });

  test("leaving counts itself out", async () => {
    const view = await mount(<ComposerBeam threadId={T} radius={16} />);
    await view.unmount();
    expect(beams.getState().running[T]).toBe(0);
  });
});

describe("the waiting orb", () => {
  const orb = (host: Element) => host.querySelector("canvas[data-waiting-orb]")?.getAttribute("data-waiting-orb") ?? null;

  test("appears only once the wait has run two seconds", async () => {
    const view = await mount(<WaitingOrb threadId={T} since={Date.now() - 1900} />);
    expect(orb(view.host)).toBeNull();
    await sleep(160);
    expect(orb(view.host)).toBe("moving");
    await view.unmount();
  });

  test("holds still while a beam runs", async () => {
    beams.setState({ running: { [T]: 1 } });
    const view = await mount(<WaitingOrb threadId={T} since={0} />);
    await sleep(10);
    expect(orb(view.host)).toBe("still");
    await view.unmount();
  });
});

describe("a failed turn's card", () => {
  const failed: Record<number, HarnessRun> = {
    1: { id: 1, status: "failed", delivery: "unknown", answer_item_id: null, started_ms: 0, ended_ms: 1, provider: "claude" },
  };
  const error = item(3, "error", "stream closed early");

  test("Try again sends the question once, however often it is pressed", async () => {
    store.setState({ items: { [T]: [question, item(2, "assistant", "The median"), error] }, live: live(false), runs: { [T]: failed } });
    const sent: [number, string][] = [];
    const actions = { followUp: async () => {}, retry: async (id: number, text: string) => void sent.push([id, text]) };
    const view = await mount(<TooltipProvider><FailedCard item={error} actions={actions} /></TooltipProvider>);
    expect(view.host.textContent).toContain("The answer was cut off");
    const button = () => [...view.host.querySelectorAll("button")].find((b) => b.textContent?.includes("Try again"))!;
    await act(async () => {
      button().click();
      button().click();
    });
    await act(async () => void button().click());
    expect(sent).toEqual([[1, "Why?"]]);
    expect(button().hasAttribute("disabled")).toBe(true);
    await view.unmount();
  });
});
