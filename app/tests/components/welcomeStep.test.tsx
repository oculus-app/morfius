import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { clientMarkup } from "./clientMarkup";
import { restoreGlobals } from "./restoreGlobals";

const dom = clientMarkup();
const styles = { getComputedStyle: () => ({}) };
const before = Object.getOwnPropertyDescriptors(globalThis);
let WelcomeStep: typeof import("@/components/onboarding/WelcomeStep").WelcomeStep;
let store: typeof import("@/stores/shell/onboardingStore");

beforeAll(async () => {
  dom.install();
  // Radix's checkbox reads it as it mounts.
  Object.assign(globalThis, styles);
  ({ WelcomeStep } = await import("@/components/onboarding/WelcomeStep"));
  store = await import("@/stores/shell/onboardingStore");
});
afterAll(async () => {
  store.useOnboardingStore.setState({ acknowledgedAt: null });
  await dom.restore();
  await restoreGlobals(styles, before);
});

const render = () => dom.render(<WelcomeStep onNext={() => {}} onSkip={() => {}} />);
const getStarted = (html: string) => html.slice(0, html.indexOf(">Get started<")).split("<button").at(-1)!;

describe("Welcome's acknowledgment", () => {
  test("starts unticked, and Get started waits for it", async () => {
    store.useOnboardingStore.setState({ acknowledgedAt: null });
    const html = await render();
    expect(html).toContain('aria-checked="false"');
    expect(html).toContain("I am 18 or older. I understand where my data goes");
    expect(getStarted(html)).toContain("disabled");
  });

  test("ticked, Get started is on", async () => {
    store.acknowledgeDataFlows(true);
    const html = await render();
    expect(getStarted(html)).not.toContain('disabled=""');
  });
});
