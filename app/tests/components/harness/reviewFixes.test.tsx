import { afterAll, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { act } from "react";
import type { Root } from "react-dom/client";
import type { HarnessItem, HarnessRun } from "@/lib/harness";
import type { DbProject, DbProjectTask } from "@/lib/planning/projects";
import { clientMarkup } from "../clientMarkup";
import { restoreGlobals } from "../restoreGlobals";

const dom = clientMarkup();
const before = Object.getOwnPropertyDescriptors(globalThis);
let rewinds: { mockRestore(): void };
let createRoot: typeof import("react-dom/client").createRoot;
let store: typeof import("@/stores/chat/harnessStore").useHarnessStore;
let dismissals: typeof import("@/stores/chat/bannerDismissals").useBannerDismissals;
let WaitingOrb: typeof import("@/components/harness/timeline/WaitingOrb").WaitingOrb;
let FailedCard: typeof import("@/components/harness/timeline/FailedCard").FailedCard;
let banners: typeof import("@/components/harness/composer/ThreadBanners");
let rows: typeof import("@/components/harness/timeline/rows");
let runs: typeof import("@/lib/harness/runs");
let actionsHook: typeof import("@/components/harness/threads/useThreadActions").useThreadActions;
let Detail: typeof import("@/components/sync/pipeline/Detail").Detail;
let ProjectTimeline: typeof import("@/components/projects/timeline/ProjectTimeline").ProjectTimeline;
const resent: unknown[] = [];
let resend: { mockRestore(): void };

beforeAll(async () => {
  dom.install();
  const media = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  Object.assign(window, { matchMedia: media });
  Object.assign(globalThis, { matchMedia: media });
  ({ createRoot } = await import("react-dom/client"));
  ({ useHarnessStore: store } = await import("@/stores/chat/harnessStore"));
  ({ useBannerDismissals: dismissals } = await import("@/stores/chat/bannerDismissals"));
  ({ WaitingOrb } = await import("@/components/harness/timeline/WaitingOrb"));
  ({ FailedCard } = await import("@/components/harness/timeline/FailedCard"));
  banners = await import("@/components/harness/composer/ThreadBanners");
  rows = await import("@/components/harness/timeline/rows");
  runs = await import("@/lib/harness/runs");
  ({ useThreadActions: actionsHook } = await import("@/components/harness/threads/useThreadActions"));
  ({ Detail } = await import("@/components/sync/pipeline/Detail"));
  ({ ProjectTimeline } = await import("@/components/projects/timeline/ProjectTimeline"));
  const harness = await import("@/lib/harness");
  const { capabilities } = harness;
  resend = spyOn(harness, "harnessEditResend").mockImplementation(async (...[, , , options]) => void resent.push(options.again));
  rewinds = spyOn(capabilities, "of").mockReturnValue({ ...capabilities.of("claude"), rewind: "native" });
});
afterAll(async () => {
  rewinds.mockRestore();
  resend.mockRestore();
  await dom.restore();
  await restoreGlobals({ matchMedia: null }, before);
});

const T = 31;
const item = (id: number, kind: HarnessItem["kind"], content: string, meta: object | null = null): HarnessItem => ({
  id, thread_id: T, kind, ref_id: null, content, meta: meta && JSON.stringify(meta), created_at: "2026-01-01 00:00:00", run_id: 1,
});
const RAW = "You've hit your limit · resets 5pm";
const limited = [item(1, "user", "Why?"), item(2, "error", RAW, { limit: true })];
const failed = (extra: Partial<HarnessRun> = {}): Record<number, HarnessRun> => ({
  1: { id: 1, status: "failed", provider: "claude", delivery: "sent", answer_item_id: null, started_ms: null, ended_ms: 1, ...extra },
});

async function mount(node: React.ReactElement) {
  const host = document.body.appendChild(document.createElement("div"));
  const root: Root = createRoot(host);
  await act(async () => root.render(node));
  return {
    host,
    render: (next: React.ReactElement) => act(async () => root.render(next)),
    unmount: () => act(async () => { root.unmount(); host.remove(); }),
  };
}

beforeEach(() => {
  resent.length = 0;
  store.setState({ items: { [T]: limited }, runs: { [T]: failed() }, live: {}, threads: [], queued: {}, requests: {} });
  dismissals.setState({ dismissed: {} });
});

describe("a usage limit is said once, and never not at all", () => {
  const errors = (noticed?: string[]) =>
    rows.buildRows(limited, false, { noticed }).filter((r) => r.kind === "item" && r.item.kind === "error").length;

  test("the failure row goes only while that run's notice is showing", () => {
    expect(errors()).toBe(1);
    expect(errors(["limit:run:99"])).toBe(1);
    expect(errors(["limit:run:1"])).toBe(0);
  });

  test("the notice says it is showing until dismissed or gone", async () => {
    const view = await mount(<banners.ThreadBanners threadId={T} provider="claude" rateLimits={[]} />);
    expect(dismissals.getState().showing[T]).toEqual(["limit:run:1"]);
    await act(async () => dismissals.getState().dismiss(T, "limit:run:1"));
    expect(dismissals.getState().showing[T]).toEqual([]);
    await view.unmount();
  });

  test("with no reset of its own the notice keeps the CLI's words and claims nothing", () => {
    const [b] = banners.threadBannerItems({ items: limited, windows: [], dismissed: [], onDismiss: () => {} });
    expect(b.details).toBe(RAW);
    expect(b.description).toBeUndefined();
  });
});

describe("asking again", () => {
  test("Try again asks Rust to carry what the first send carried", async () => {
    let retry!: (id: number, text: string) => Promise<void>;
    let edit!: (id: number, text: string) => void;
    function Probe() {
      const { questions } = actionsHook({ threadId: () => T, selection: { provider: "claude", model: null, effort: null }, onRestore: () => {}, onCreated: () => {} });
      retry = questions.retry;
      edit = questions.edit;
      return null;
    }
    const view = await mount(<Probe />);
    await act(async () => retry(1, "Why?"));
    await act(async () => { edit(1, "Why not?"); });
    expect(resent).toEqual([true, undefined]);
    await view.unmount();
  });

  test("no Try again where the question's lecture moment was not kept", async () => {
    store.setState({ items: { [T]: [item(1, "user", "Why?", { at: 42 }), item(2, "error", "boom")] } });
    const card = <FailedCard item={item(2, "error", "boom")} actions={{ retry: async () => {} } as never} />;
    const view = await mount(card);
    expect(view.host.textContent).toContain("Try again");
    await act(async () => store.setState({ runs: { [T]: failed({ moment_lost: true }) } }));
    expect(view.host.textContent).not.toContain("Try again");
    await view.unmount();
  });

  test("a loaded run keeps that mark", () => {
    const row = { id: 1, execution_status: "failed", delivery_state: "sent", answer_item_id: null, started_at: null, ended_at: null };
    expect(runs.runFromRow({ ...row, moment_lost: true } as never).moment_lost).toBe(true);
  });
});

test("the sync row's detail uses the shared reading words", async () => {
  const words = async (parse: string) => {
    const view = await mount(
      <Detail item={{ filename: "a.pdf", download: "done", parse, embed: "pending", relativePath: "a.pdf" } as never} embedStage={false} actions={{} as never} />,
    );
    const text = view.host.textContent ?? "";
    await view.unmount();
    return text;
  };
  expect(await words("done")).toContain("Ready for chat");
  expect(await words("active")).toContain("Reading text…");
  expect(await words("error")).toContain("Couldn't read this file");
  expect(await words("done")).not.toContain("Parsed");
});

test("a timeline whose only dates are in Planning says so", async () => {
  const project = { id: 1, columns: [{ id: "backlog", name: "Planning", kind: "backlog" }, { id: "todo", name: "Todo", kind: "active" }] } as DbProject;
  const task = (column_id: string, due_at: string | null) => ({ id: 1, column_id, starts_at: null, due_at, title: "t", parent_id: null }) as DbProjectTask;
  const text = async (t: DbProjectTask) => {
    const view = await mount(<ProjectTimeline project={project} nodes={[{ task: t, children: [] }]} zoom="week" />);
    const out = view.host.textContent ?? "";
    await view.unmount();
    return out;
  };
  expect(await text(task("backlog", "2026-01-05 00:00:00"))).toContain("Only Planning tasks have dates.");
  expect(await text(task("backlog", null))).toContain("No dated tasks yet.");
});

test("the orb's two second wait starts over on another thread", async () => {
  const view = await mount(<WaitingOrb threadId={T} since={Date.now() - 5000} />);
  await act(() => new Promise<void>((r) => setTimeout(r, 30)));
  expect(view.host.querySelector("[data-waiting-orb]")).not.toBeNull();
  await view.render(<WaitingOrb threadId={T + 1} since={Date.now()} />);
  expect(view.host.querySelector("[data-waiting-orb]")).toBeNull();
  await view.unmount();
});
