import { beforeEach, expect, mock, test } from "bun:test";
import type { InstallProgress, UpdateCheck } from "@/lib/updates/updates";

// The store on a stubbed `@/lib/updates/updates`: what a check leaves, what a
// quiet one hides, and how an install reports and fails.
let check: () => Promise<UpdateCheck> = async () => ({ state: "upToDate" });
let install: (on: (p: InstallProgress) => void) => Promise<void> = async () => {};
mock.module("@/lib/updates/updates", () => ({
  checkForUpdate: () => check(),
  installUpdate: (on: (p: InstallProgress) => void) => install(on),
}));

const { updateOf, useUpdateStore } = await import("@/stores/shell/updateStore");

const found: UpdateCheck = {
  state: "available",
  version: "0.2.0",
  currentVersion: "0.1.0",
  notes: "Terms updated.",
  published: "2026-12-23T00:00:00Z",
};
const info = { version: "0.2.0", currentVersion: "0.1.0", notes: "Terms updated.", published: "2026-12-23T00:00:00Z" };

beforeEach(() => {
  useUpdateStore.setState({ status: { kind: "idle" } });
  check = async () => ({ state: "upToDate" });
  install = async () => {};
});

test("a check that finds a release keeps its version and notes, without the wire's state tag", async () => {
  check = async () => found;
  await useUpdateStore.getState().check();
  expect(useUpdateStore.getState().status).toEqual({ kind: "available", update: info });
  expect(updateOf(useUpdateStore.getState().status)).toEqual(info);
});

test("a check answers up to date, or that this build has no key", async () => {
  await useUpdateStore.getState().check();
  expect(useUpdateStore.getState().status.kind).toBe("upToDate");
  check = async () => ({ state: "unconfigured" });
  await useUpdateStore.getState().check();
  expect(useUpdateStore.getState().status.kind).toBe("unconfigured");
  check = async () => ({ state: "managed" });
  await useUpdateStore.getState().check();
  expect(useUpdateStore.getState().status.kind).toBe("managed");
});

test("a failed manual check says so; a failed quiet one leaves things as they were", async () => {
  check = async () => {
    throw "offline";
  };
  await useUpdateStore.getState().check({ quiet: true });
  expect(useUpdateStore.getState().status).toEqual({ kind: "idle" });
  await useUpdateStore.getState().check();
  expect(useUpdateStore.getState().status).toEqual({ kind: "failed", message: "offline", update: null });
});

test("a quiet check that fails does not hide an update already found", async () => {
  useUpdateStore.setState({ status: { kind: "available", update: info } });
  check = async () => {
    throw new Error("offline");
  };
  await useUpdateStore.getState().check({ quiet: true });
  expect(useUpdateStore.getState().status).toEqual({ kind: "available", update: info });
});

test("a second check while one runs does nothing", async () => {
  let calls = 0;
  let release!: () => void;
  check = () =>
    new Promise<UpdateCheck>((resolve) => {
      calls += 1;
      release = () => resolve({ state: "upToDate" });
    });
  const first = useUpdateStore.getState().check();
  await useUpdateStore.getState().check();
  release();
  await first;
  expect(calls).toBe(1);
});

test("an install reports its download, then installing", async () => {
  useUpdateStore.setState({ status: { kind: "available", update: info } });
  const seen: string[] = [];
  install = async (on) => {
    on({ event: "downloading", downloaded: 50, total: 200 });
    seen.push(JSON.stringify(useUpdateStore.getState().status));
    on({ event: "installing" });
    seen.push(useUpdateStore.getState().status.kind);
    await new Promise(() => {}); // the app restarts: it never returns
  };
  void useUpdateStore.getState().install();
  await Promise.resolve();
  expect(JSON.parse(seen[0])).toEqual({ kind: "downloading", update: info, downloaded: 50, total: 200 });
  expect(seen[1]).toBe("installing");
});

test("a failed install keeps the update, so Try again installs it", async () => {
  useUpdateStore.setState({ status: { kind: "available", update: info } });
  install = async () => {
    throw new Error("signature mismatch");
  };
  await useUpdateStore.getState().install();
  expect(useUpdateStore.getState().status).toEqual({ kind: "failed", message: "signature mismatch", update: info });
  let tried = false;
  install = async () => {
    tried = true;
  };
  await useUpdateStore.getState().install();
  expect(tried).toBe(true);
});

test("there is nothing to install before a check has found something", async () => {
  let tried = false;
  install = async () => {
    tried = true;
  };
  await useUpdateStore.getState().install();
  expect(tried).toBe(false);
  expect(useUpdateStore.getState().status.kind).toBe("idle");
});
