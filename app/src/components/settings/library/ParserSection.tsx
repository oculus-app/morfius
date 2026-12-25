import { useCallback } from "react";
import { Button } from "@/components/ui/button";
import { CredentialField } from "../shared/CredentialField";
import { EngineSelect } from "../shared/EngineSelect";
import { EngineUrlRow } from "../shared/EngineUrlRow";
import { useEngineUrl } from "../shared/useEngineUrl";
import { tokenish } from "@/lib/pipeline/parseState";
import { CLOUD_PARSER_WARNING, LOCAL_PARSER_NOTE } from "@/lib/privacy/parserCopy";
import { useMineruKey } from "@/hooks/keys/useMineruKey";
import { useParseStore } from "@/stores/sync/parseStore";
import { Section, StatRow } from "@/components/settings/shared/section";
import { OfficeRow } from "./parser/OfficeRow";
import { ProbeLine } from "./parser/ProbeLine";
import type { ParseSettings } from "./parser/types";
import { useLocalProbe } from "./parser/useLocalProbe";
import { useParseActions } from "./parser/useParseActions";
import { useParseSettings } from "./parser/useParseSettings";

/**
 * Which MinerU reads the library's PDFs. Engine list and unavailable reasons
 * come from Rust. Switching destroys nothing (nothing is re-parsed), so unlike
 * the embedding engine there is no confirmation. No fallback between engines —
 * see docs/parsing.md: nothing catches a failed parse. Until the student
 * picks one nothing parses, and the row says so.
 */
export function ParserSection() {
  const {
    settings,
    setSettings,
    applySettings,
    error,
    setError,
  } = useParseSettings();
  const { probe, probing, probeError, runProbe } = useLocalProbe(settings?.engine);
  const { switching, choose } = useParseActions({
    settings,
    applySettings,
    setError,
  });
  const url = useEngineUrl({
    scope: "parse",
    settings,
    onSaved: useCallback(
      (next: ParseSettings) => {
        applySettings(next);
        void runProbe();
      },
      [applySettings, runProbe],
    ),
  });
  const tokenField = useMineruKey({
    onSaved: () =>
      setSettings((prev) => (prev ? { ...prev, credentials_ready: true, credentials_error: null } : prev)),
    onRemoved: () =>
      setSettings((prev) => (prev ? { ...prev, credentials_ready: false, credentials_error: null } : prev)),
  });
  const { hasKey: hasToken, checkError: tokenCheckError } = tokenField;

  // The only live signal about the token: the app-wide latch parse events
  // raise. "Expired" is session-scoped because each parse re-reads the keychain.
  const latch = useParseStore((state) => state.latch);

  const unavailable = settings?.engines.filter((engine) => !engine.available) ?? [];

  const tokenExpired = hasToken === true && Boolean(latch && tokenish(latch.kind, latch.message));
  const isLocal = settings?.engine === "local";
  const isCloud = settings?.engine === "cloud";
  const noneChosen = settings?.engine === "";

  return (
    <Section
      title="PDF processing"
      description="Process PDFs with cloud or local MinerU."
    >
      <div className="space-y-1">
        <div className="settings-row flex items-center justify-between gap-4 py-2">
          <div>
            <p className="text-xs text-foreground">Parser</p>
            <p className="text-[11px] text-muted-foreground">
              {noneChosen ? "Not chosen: nothing is parsed or uploaded." : "Cloud or local processing."}
            </p>
          </div>
          <EngineSelect
            label="Parser"
            value={settings?.engine ?? ""}
            disabled={!settings || switching}
            engines={settings?.engines ?? []}
            onChange={(engine) => void choose(engine)}
          />
        </div>

        {noneChosen ? (
          <div className="rounded-lg border border-warning/40 bg-warning/5 px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
            <p className="font-medium text-foreground">Choose how PDFs are read</p>
            <p className="mt-1">{CLOUD_PARSER_WARNING}</p>
            <p className="mt-1">{LOCAL_PARSER_NOTE}</p>
          </div>
        ) : null}

        {unavailable.map((engine) => (
          <p key={engine.id} className="text-[11px] leading-relaxed text-muted-foreground">
            {engine.label}: {engine.unavailable_reason}
          </p>
        ))}

        {isCloud && settings?.credentials_error ? (
          <p className="text-[11px] leading-relaxed text-destructive" data-selectable>
            {settings.credentials_error}
          </p>
        ) : null}

        {/* Cloud only: a local server needs no credential. */}
        {isCloud ? (
          <CredentialField
            label="MinerU API token"
            value={tokenField.key}
            connected={hasToken === true && !tokenExpired}
            busy={tokenField.busy}
            placeholder={tokenExpired ? "Paste new token" : "Paste token"}
            onChange={tokenField.setKey}
            onSave={() => void tokenField.save()}
            onRemove={() => void tokenField.remove()}
            status={tokenExpired ? <span className="text-xs text-warning">Expired</span> : null}
            note={tokenField.note}
          >
            {tokenExpired ? (
              <p className="mt-2 text-[11px] leading-relaxed text-warning">
                Token refused. Add a new token to resume parsing.
              </p>
            ) : null}
            {hasToken === false && !tokenExpired ? (
              <p className="mt-2 text-[11px] text-warning">
                Add a token to process and search PDFs.
              </p>
            ) : null}
            {/* The refusal itself is shown above, from the settings answer. */}
            {hasToken === null && !settings?.credentials_error ? (
              <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
                {tokenCheckError
                  ? `Could not check whether a token is saved: ${tokenCheckError}`
                  : "Checking for a saved token…"}
              </p>
            ) : null}
          </CredentialField>
        ) : null}

        {isLocal || isCloud ? (
          <EngineUrlRow
            url={url}
            settings={settings}
            label={isLocal ? "Server address" : "API address"}
            ariaLabel={isLocal ? "MinerU server address" : "MinerU API address"}
            sends={isLocal ? "every PDF" : "your MinerU token and every PDF"}
          />
        ) : null}

        {isLocal ? (
          <div className="py-2">
            <div className="settings-row flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-xs text-foreground">Server status</p>
                <ProbeLine probe={probe} probing={probing} probeError={probeError} />
              </div>
              <Button
                variant="outline"
                size="xs"
                disabled={probing}
                onClick={() => void runProbe(url.draft)}
              >
                {probing ? "Checking…" : "Check"}
              </Button>
            </div>
          </div>
        ) : null}

        {isLocal && probe?.state === "reachable" ? (
          <StatRow
            label="Server"
            value={
              probe.parser_version == null
                ? (probe.backend ?? "—")
                : `${probe.backend ?? "MinerU"} · parser ${probe.parser_version}`
            }
          />
        ) : null}

        <OfficeRow />

        {isCloud ? (
          <p className="pt-1 text-[11px] leading-relaxed text-muted-foreground">
            {CLOUD_PARSER_WARNING} {LOCAL_PARSER_NOTE}
          </p>
        ) : null}
        {isLocal ? (
          <p className="pt-1 text-[11px] leading-relaxed text-muted-foreground">
            PDFs stay on this computer.
          </p>
        ) : null}

        {error ? (
          <p className="pt-1 text-[11px] leading-relaxed text-destructive">{error}</p>
        ) : null}
      </div>
    </Section>
  );
}
