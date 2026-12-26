import { afterAll, beforeAll, beforeEach, expect, mock, test } from "bun:test";
import { parseHTML } from "linkedom";
import { act } from "react";
import type { InstallProgress, UpdateCheck } from "@/lib/updates/updates";

// Settings → About's Updates row over the real store and a stubbed command
// wrapper: each state's words and buttons, and what pressing them asks for.
const calls: string[] = [];
let check: () => Promise<UpdateCheck> = async () => ({ state: "upToDate" });
mock.module("@/lib/updates/updates", () => ({
  checkForUpdate: () => {
    calls.push("check");
    return check();
  },
  installUpdate: async (_on: (p: InstallProgress) => void) => {
    calls.push("install");
  },
}));

const dom = parseHTML("<!doctype html><html><body></body></html>");
const globals = {
  window: dom.window,
  document: dom.document,
  navigator: { platform: "MacIntel", userAgent: "test" },
  HTMLElement: dom.window.HTMLElement,
  Element: dom.window.Element,
  Node: dom.window.Node,
  Text: dom.window.Text,
  Event: dom.window.Event,
  MouseEvent: dom.window.MouseEvent ?? dom.window.Event,
  CustomEvent: dom.window.CustomEvent,
  IS_REACT_ACT_ENVIRONMENT: true,
};
const previous = Object.getOwnPropertyDescriptors(globalThis);

let createRoot: typeof import("react-dom/client").createRoot;
let UpdateRow: typeof import("@/components/settings/about/UpdateRow").UpdateRow;
let useUpdateStore: typeof import("@/stores/shell/updateStore").useUpdateStore;

beforeAll(async () => {
  for (const [key, value] of Object.entries(globals)) {
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }
  ({ createRoot } = await import("react-dom/client"));
  ({ UpdateRow } = await import("@/components/settings/about/UpdateRow"));
  ({ useUpdateStore } = await import("@/stores/shell/updateStore"));
});

afterAll(() => {
  for (const key of Object.keys(globals)) {
    const descriptor = previous[key as keyof typeof globalThis];
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});

beforeEach(() => {
  calls.length = 0;
  check = async () => ({ state: "upToDate" });
  document.body.innerHTML = "";
});

const update = { version: "0.2.0", currentVersion: "0.1.0", notes: "Terms updated.", published: "2026-12-23T00:00:00Z" };

async function mount(status: ReturnType<typeof useUpdateStore.getState>["status"]) {
  useUpdateStore.setState({ status });
  const el = document.body.appendChild(document.createElement("div"));
  const root = createRoot(el);
  await act(async () => {
    root.render(<UpdateRow />);
  });
  const buttons = () => [...el.querySelectorAll("button")];
  const press = async (label: string) => {
    const button = buttons().find((b) => b.textContent?.includes(label));
    expect(button, label).toBeDefined();
    await act(async () => {
      button!.dispatchEvent(new dom.window.Event("click", { bubbles: true }));
      for (let i = 0; i < 3; i++) await new Promise((resolve) => setTimeout(resolve, 0));
    });
  };
  return { el, buttons, press, unmount: () => act(() => root.unmount()) };
}

test("before any answer it offers Check for updates, which asks once", async () => {
  const { el, buttons, press, unmount } = await mount({ kind: "idle" });
  expect(el.textContent).toContain("looks for a newer version when it opens");
  expect(buttons().map((b) => b.textContent?.trim())).toEqual(["Check for updates"]);
  await press("Check for updates");
  expect(calls).toEqual(["check"]);
  expect(el.textContent).toContain("Morfius is up to date.");
  await unmount();
});

test("a newer release shows its version, date and notes, and installs on request", async () => {
  const { el, buttons, press, unmount } = await mount({ kind: "available", update });
  expect(el.textContent).toContain("Version 0.2.0 is available, released");
  const notes = el.querySelector("pre");
  expect(notes?.textContent).toBe("Terms updated.");
  expect(notes?.hasAttribute("data-selectable")).toBe(true);
  expect(notes?.getAttribute("tabindex")).toBe("0");
  expect(el.textContent).toContain("Installing restarts Morfius");
  expect(buttons().map((b) => b.textContent?.trim())).toEqual(["Install and restart", "Check for updates"]);
  await press("Install and restart");
  expect(calls).toEqual(["install"]);
  await unmount();
});

test("a release with no notes shows no notes box", async () => {
  const { el, unmount } = await mount({ kind: "available", update: { ...update, notes: null } });
  expect(el.querySelector("pre")).toBeNull();
  await unmount();
});

test("a download shows its percent and a bar, and offers nothing else", async () => {
  const { el, buttons, unmount } = await mount({ kind: "downloading", update, downloaded: 50, total: 200 });
  expect(el.textContent).toContain("Downloading version 0.2.0… 25%");
  expect(el.querySelector("[data-slot=progress]")).not.toBeNull();
  expect(buttons()).toHaveLength(0);
  await unmount();
});

test("a failure is said in the row, with Try again for an update that was found", async () => {
  const { el, buttons, press, unmount } = await mount({ kind: "failed", message: "signature mismatch", update });
  expect(el.textContent).toContain("Couldn't install version 0.2.0.");
  expect(el.querySelector("p[data-selectable]")?.textContent).toBe("signature mismatch");
  expect(buttons().map((b) => b.textContent?.trim())).toEqual(["Try again", "Check for updates"]);
  await press("Try again");
  expect(calls).toEqual(["install"]);
  await unmount();
});

test("a failed check offers only another check", async () => {
  const { el, buttons, unmount } = await mount({ kind: "failed", message: "offline", update: null });
  expect(el.textContent).toContain("Couldn't check for updates.");
  expect(buttons().map((b) => b.textContent?.trim())).toEqual(["Check for updates"]);
  await unmount();
});

test("a build with no update key says so and has no button", async () => {
  const { el, buttons, unmount } = await mount({ kind: "unconfigured" });
  expect(el.textContent).toContain("no update key");
  expect(buttons()).toHaveLength(0);
  await unmount();
});

test("a Store copy says the Store updates it and has no button", async () => {
  const { el, buttons, unmount } = await mount({ kind: "managed" });
  expect(el.textContent).toContain("Microsoft Store updates this copy");
  expect(buttons()).toHaveLength(0);
  await unmount();
});
