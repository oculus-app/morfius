import { Component, useState, type ReactNode } from "react";
import { useNavigate, useRouteError } from "react-router-dom";
import { CaretRight, Check, Copy } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { cn, copyText } from "@/lib/utils";

function text(error: unknown): string {
  const e = error as { message?: string } | null;
  return e?.message ?? String(error);
}

/** What both boundaries render: a way out, then the error under Details. */
export function Fallback({ error, actions }: { error: unknown; actions: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const message = text(error);
  return (
    <div data-select-scope className="flex h-full w-full items-center justify-center p-8">
      <div className="w-full max-w-md">
        <h2 className="text-sm font-medium">This page stopped working.</h2>
        <div className="mt-4 flex flex-wrap gap-2">{actions}</div>
        <Collapsible open={open} onOpenChange={setOpen} className="mt-4 border-t border-border-subtle pt-3">
          <div className="flex items-center justify-between gap-2">
            <CollapsibleTrigger className="flex cursor-pointer items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-foreground">
              <CaretRight size={11} className={cn("transition-transform will-change-transform", open && "rotate-90")} aria-hidden />
              Details
            </CollapsibleTrigger>
            <Button
              size="xs"
              variant="ghost"
              onClick={() => void copyText(message).then(setCopied)}
            >
              {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
              {copied ? "Copied" : "Copy"}
            </Button>
          </div>
          <CollapsibleContent className="pt-2">
            <p data-selectable className="max-h-48 overflow-y-auto rounded-lg bg-surface px-3 py-2 text-xs whitespace-pre-wrap text-muted-foreground">
              {message}
            </p>
          </CollapsibleContent>
        </Collapsible>
      </div>
    </div>
  );
}

/**
 * The root route's `errorElement`: a throwing page takes only its own pane and
 * the router stays mounted (else react-router paints an unstyled trace).
 */
export function RouteError() {
  const error = useRouteError();
  const navigate = useNavigate();
  return (
    <Fallback
      error={error}
      actions={
        <>
          <Button size="sm" onClick={() => navigate("/")}>
            Go home
          </Button>
          <Button size="sm" variant="outline" onClick={() => navigate(-1)}>
            Back
          </Button>
          <Button size="sm" variant="outline" onClick={() => window.location.reload()}>
            Reload
          </Button>
        </>
      }
    />
  );
}

/** Around the shell, above every router, where a throw would blank the window. */
export class ErrorBoundary extends Component<
  { children: ReactNode },
  { error: unknown }
> {
  state = { error: null as unknown };

  static getDerivedStateFromError(error: unknown) {
    return { error };
  }

  componentDidCatch(error: unknown) {
    console.error("shell crashed", error);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <Fallback
        error={this.state.error}
        actions={
          <Button size="sm" onClick={() => window.location.reload()}>
            Reload
          </Button>
        }
      />
    );
  }
}
