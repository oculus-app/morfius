import { ArrowUpIcon, CircleNotch, ListPlus, Play, Stop } from "@phosphor-icons/react";
import type { MouseEvent } from "react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { SendControl, StopControl } from "@/lib/harness";

/**
 * The composer's Stop and main button, as `runControls` decides them (Chat,
 * Studio and the lecture dock share it). While a turn runs with an empty box,
 * Stop is the one filled round button, in the main button's place; with words
 * in the box it is a plain icon beside it. It says "Stopping", inert, once
 * pressed. The main
 * button sends or steers as an arrow, queues as a list-plus, or resumes a
 * held queue as a pill that says so. While a turn runs its tooltip names
 * the action (and a restart says so), and the icon follows ⌘ as it is held,
 * so the button shows what a press will do before it happens. Every kind
 * shares the readiness gate, attachments included. `large` is the compact
 * composer's 32px row.
 */
export function SendControls({ stop, send, onStop, onSend, onResume, large = false }: {
  stop: StopControl | null;
  send: SendControl | null;
  onStop: () => void;
  /** `e` says whether ⌘ was held for the click. */
  onSend: (e?: MouseEvent) => void;
  onResume: () => void;
  large?: boolean;
}) {
  // A send the box's state offers for itself (answering a question with an
  // option picked) keeps its button; a queue or a steer of nothing does not.
  if (stop?.alone && (!send || send.kind === "queue" || send.kind === "steer")) {
    return <StopAlone label={stop.label} onStop={onStop} large={large} />;
  }
  return (
    <>
      {stop &&
        (stop.stopping ? (
          <Button size={large ? "sm" : "xs"} variant="ghost" disabled className="shrink-0 text-muted-foreground">
            <CircleNotch weight="bold" className="animate-spin text-brand" aria-hidden />
            {stop.label}
          </Button>
        ) : (
          <Button size={large ? "icon-sm" : "icon-xs"} variant="ghost" className="shrink-0" aria-label={stop.label} onClick={onStop}>
            <Stop weight="fill" />
          </Button>
        ))}
      {send?.kind === "resume" && (
        <Button size={large ? "sm" : "xs"} disabled={send.disabled} onClick={onResume} className="shrink-0 will-change-[opacity]">
          <Play weight="fill" aria-hidden />
          {send.label}
        </Button>
      )}
      {send && send.kind !== "resume" && <SendButton send={send} onSend={onSend} large={large} />}
    </>
  );
}

/** A double click on Send lands its second press here, where Send was: only
 *  a first press (or a key, which counts none) stops. */
function StopAlone({ label, onStop, large }: { label: string; onStop: () => void; large: boolean }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          key="stop"
          size={large ? "icon-sm" : "icon-xs"}
          className="shrink-0 will-change-[opacity]"
          aria-label={label}
          onClick={(e) => {
            if (e.detail <= 1) onStop();
          }}
        >
          <Stop weight="fill" />
        </Button>
      </TooltipTrigger>
      <TooltipContent>Stop</TooltipContent>
    </Tooltip>
  );
}

function SendButton({ send, onSend, large }: { send: SendControl; onSend: (e?: MouseEvent) => void; large: boolean }) {
  const button = (
    <Button
      size={large ? "icon-sm" : "icon-xs"}
      disabled={send.disabled}
      onClick={(e) => onSend(e)}
      className="shrink-0 will-change-[opacity]"
      aria-label={send.label}
      aria-description={send.hint}
    >
      {send.kind === "queue" ? <ListPlus weight="bold" /> : large ? <ArrowUpIcon weight="bold" className="size-3.5" /> : <ArrowUpIcon />}
    </Button>
  );
  // Idle sends need no explanation; into a running turn the two actions
  // look alike, so the tooltip says which this is.
  if (send.kind === "send") return button;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      <TooltipContent>
        <span className="block">{send.label}</span>
        {send.hint && <span className="block opacity-70">{send.hint}</span>}
      </TooltipContent>
    </Tooltip>
  );
}
