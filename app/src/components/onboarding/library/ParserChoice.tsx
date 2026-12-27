import { useState } from "react";
import { ArrowSquareOut, Cloud, HardDrives } from "@phosphor-icons/react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ProbeLine } from "@/components/settings/library/parser/ProbeLine";
import { chooseParser } from "@/components/settings/library/parser/chooseParser";
import { useLocalProbe } from "@/components/settings/library/parser/useLocalProbe";
import { useParseSettings } from "@/components/settings/library/parser/useParseSettings";
import { useMineruKey } from "@/hooks/keys/useMineruKey";
import { FullNote } from "@/components/privacy/FullNote";
import {
  CLOUD_PARSER_LINE,
  CLOUD_PARSER_WARNING,
  LOCAL_PARSER_LINE,
  LOCAL_PARSER_NOTE,
} from "@/lib/privacy/parserCopy";
import { OptionCard } from "../OptionCard";
import { KeyField } from "./KeyField";

/** MinerU's API-token page; it asks for a sign-in first. */
const MINERU_TOKENS = "https://mineru.net/apiManage/token";

/** What the student runs to start MinerU's own server (docs/parsing.md). */
const LOCAL_SETUP = `uv tool install -U "mineru[core]>=3.4,<4"
MINERU_API_OUTPUT_ROOT="$HOME/.cache/mineru-api" \\
  mineru-api --host 127.0.0.1 --port 8000`;

/**
 * Which MinerU reads the library's PDFs, an explicit choice between two equal
 * cards (docs/onboarding.md). Nothing parses, and nothing is uploaded, until
 * one is picked, so neither starts selected and neither is recommended. The
 * choice is saved through `chooseParser`, the path Settings → Parsing uses;
 * cloud's token and the local server's check appear only under the one chosen.
 */
export function ParserChoice() {
  const { settings, applySettings, error } = useParseSettings();
  const [choosing, setChoosing] = useState(false);
  const [choiceError, setChoiceError] = useState<string | null>(null);
  const engine = settings?.engine ?? "";
  const { probe, probing, probeError, runProbe } = useLocalProbe(engine);
  const token = useMineruKey();
  const tokenSaved = token.hasKey === true;

  const choose = async (next: string) => {
    if (choosing || next === engine) return;
    setChoosing(true);
    setChoiceError(null);
    try {
      applySettings(await chooseParser(next));
    } catch (cause) {
      console.error("parser choice failed", cause);
      setChoiceError(String(cause));
    } finally {
      setChoosing(false);
    }
  };

  const cloud = engine === "cloud";
  const local = engine === "local";
  return (
    <div>
      <div role="radiogroup" aria-label="How your PDFs are read" className="flex flex-col gap-3">
        <OptionCard
          icon={<Cloud weight="duotone" />}
          title="MinerU cloud"
          chip={cloud && tokenSaved ? <Badge variant="success">Connected</Badge> : undefined}
          selected={cloud}
          onSelect={() => void choose("cloud")}
          detail="Quick to set up. Free: up to 5,000 files a day, with a token that lasts 90 days."
          actions={
            cloud && !tokenSaved ? (
              <Button variant="outline" size="xs" onClick={() => void openUrl(MINERU_TOKENS)}>
                Get a key
                <ArrowSquareOut />
              </Button>
            ) : undefined
          }
        >
          <FullNote line={CLOUD_PARSER_LINE}>
            <p data-selectable className="text-xs/relaxed text-muted-foreground">
              {CLOUD_PARSER_WARNING}
            </p>
          </FullNote>
          {cloud && (
            <div className="mt-3" onClick={(event) => event.stopPropagation()}>
              <KeyField
                label="MinerU API token"
                field={token}
                connected={tokenSaved}
                placeholder="Paste your MinerU token"
              />
              {token.hasKey === null && token.checkError && (
                <p data-selectable className="mt-2 text-xs/relaxed text-muted-foreground">
                  Couldn't check for a saved token: {token.checkError}
                </p>
              )}
              {token.hasKey === false && (
                <p className="mt-2 text-xs/relaxed text-muted-foreground">
                  Until a token is saved your PDFs stay unparsed and nothing is uploaded.
                </p>
              )}
            </div>
          )}
        </OptionCard>

        <OptionCard
          icon={<HardDrives weight="duotone" />}
          title="MinerU on this computer"
          selected={local}
          onSelect={() => void choose("local")}
          detail="One-time setup in a terminal. No token and no upload."
        >
          <FullNote line={LOCAL_PARSER_LINE}>
            <p data-selectable className="text-xs/relaxed text-muted-foreground">
              {LOCAL_PARSER_NOTE}
            </p>
          </FullNote>
          {local && (
            <div className="mt-3 space-y-2" onClick={(event) => event.stopPropagation()}>
              <p className="text-xs/relaxed text-muted-foreground">
                Run these in a terminal, and leave the server running while Morfius reads PDFs:
              </p>
              <pre
                data-selectable
                className="overflow-x-auto rounded-md border border-border-subtle bg-surface px-3 py-2 font-mono text-[11px]/relaxed text-foreground"
              >
                {LOCAL_SETUP}
              </pre>
              <div className="flex items-center justify-between gap-3">
                <ProbeLine probe={probe} probing={probing} probeError={probeError} />
                <Button
                  variant="outline"
                  size="xs"
                  disabled={probing}
                  onClick={() => void runProbe()}
                >
                  {probing ? "Checking…" : "Check"}
                </Button>
              </div>
            </div>
          )}
        </OptionCard>
      </div>

      <p className="mt-2 px-1 text-xs/relaxed text-muted-foreground">
        {settings && engine === ""
          ? "No parser is chosen, so nothing is parsed or uploaded and your PDFs stay unparsed. You can choose later in Settings → Parsing."
          : "You can change this later in Settings → Parsing."}
      </p>
      {(choiceError ?? error) && (
        <p data-selectable className="mt-1 px-1 text-xs/relaxed text-destructive">
          {choiceError ?? error}
        </p>
      )}
    </div>
  );
}
