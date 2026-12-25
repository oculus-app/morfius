import { ArrowSquareOut, MagnifyingGlass } from "@phosphor-icons/react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useKeyPresence } from "@/hooks/keys/useKeyPresence";
import { useVoyageKey } from "@/hooks/keys/useVoyageKey";
import { useVoyageOptOut } from "@/hooks/keys/useVoyageOptOut";
import { VoyageOptOut } from "@/components/privacy/VoyageOptOut";
import { OptionCard } from "../OptionCard";
import { KeyField } from "./KeyField";

/** Where Voyage keys are made; the same link Settings → Search index uses. */
const VOYAGE_DASHBOARD = "https://dashboard.voyageai.com/";

/** The optional key: page-image search through Voyage. Without it the agent
 *  still searches the library by text. Voyage's terms and the opt-out tick come
 *  first, and the key can't be saved before the tick: nothing is embedded
 *  without it (docs/retrieval.md). */
export function VoyageRow() {
  const { hasKey, setHasKey } = useKeyPresence("voyage_has_api_key");
  const field = useVoyageKey({
    onSaved: () => setHasKey(true),
    onRemoved: () => setHasKey(false),
  });
  const connected = hasKey === true;
  const optOut = useVoyageOptOut();
  return (
    <OptionCard
      className="border-dashed bg-transparent p-3.5"
      icon={<MagnifyingGlass />}
      title="Also add page search (Voyage)"
      chip={connected ? <Badge variant="success">Connected</Badge> : undefined}
      detail="Lets the agent search page images, by sending them to Voyage. Optional — without it the agent still searches your library by text."
      actions={
        connected ? undefined : (
          <Button
            variant="ghost"
            size="xs"
            className="text-muted-foreground"
            onClick={() => void openUrl(VOYAGE_DASHBOARD)}
          >
            Get a key
            <ArrowSquareOut />
          </Button>
        )
      }
    >
      <VoyageOptOut
        folded
        confirmed={optOut.confirmed}
        busy={optOut.busy}
        error={optOut.error}
        onChange={(next) => void optOut.change(next)}
      />
      <div className="mt-3">
        <KeyField
          label="Voyage API key"
          field={field}
          connected={connected}
          placeholder="Paste your Voyage key"
          saveDisabled={optOut.confirmed !== true}
        />
      </div>
    </OptionCard>
  );
}
