import { useId } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import {
  VOYAGE_OPT_OUT_LABEL,
  VOYAGE_OPT_OUT_REQUIRED,
  VOYAGE_TRAINING_DISCLOSURE,
} from "@/lib/privacy/voyageCopy";

/**
 * Voyage's training terms and the tick that Morfius will not send a page
 * without (docs/retrieval.md). Shared by onboarding's Voyage row and Settings
 * → Search index; the caller owns the saved value.
 */
export function VoyageOptOut({
  confirmed,
  busy,
  error,
  onChange,
}: {
  /** Null until the saved value is known. */
  confirmed: boolean | null;
  busy: boolean;
  error: string | null;
  onChange: (confirmed: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="space-y-2">
      <p data-selectable className="text-xs/relaxed text-muted-foreground">
        {VOYAGE_TRAINING_DISCLOSURE}
      </p>
      <div className="flex items-start gap-2.5">
        <Checkbox
          id={id}
          checked={confirmed === true}
          disabled={confirmed === null || busy}
          onCheckedChange={(value) => onChange(value === true)}
          className="mt-0.5"
        />
        <label htmlFor={id} className="text-xs/relaxed text-foreground">
          {VOYAGE_OPT_OUT_LABEL}
        </label>
      </div>
      {confirmed === false && (
        <p className="text-[11px] leading-relaxed text-warning">{VOYAGE_OPT_OUT_REQUIRED}</p>
      )}
      {error && <p data-selectable className="text-[11px] leading-relaxed text-destructive">{error}</p>}
    </div>
  );
}
