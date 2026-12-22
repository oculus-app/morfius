import { cellAt, columnOf, headerWord, readTable } from "./table";

/**
 * `supervision.md`: the supervisor's notebook for a topic — the current focus,
 * milestones, the actions agreed at check-ins, the risks it sees, the
 * decisions taken and a dated entry per check-in. The agent keeps it
 * (`morfius-research`'s `supervisor.md` holds the shape); the page reads it,
 * and ticking an action rewrites that one line.
 */

export const RISK_LEVELS = ["high", "medium", "low"] as const;
export type RiskLevel = (typeof RISK_LEVELS)[number];

/** Open risks are the ones still to act on; the rest are settled. */
export const RISK_STATES = ["open", "mitigated", "accepted", "closed"] as const;
export type RiskState = (typeof RISK_STATES)[number];

export const MILESTONE_STATES = ["open", "done", "dropped"] as const;
export type MilestoneState = (typeof MILESTONE_STATES)[number];

export interface Action {
  /** The action without its due date. */
  text: string;
  done: boolean;
  /** `YYYY-MM-DD`, or null. */
  due: string | null;
  line: number;
}

export interface Milestone {
  due: string;
  title: string;
  status: MilestoneState;
}

export interface Risk {
  risk: string;
  severity: RiskLevel;
  mitigation: string;
  status: RiskState;
}

export interface Decision {
  date: string;
  decision: string;
  why: string;
  evidence: string;
}

export interface CheckIn {
  date: string;
  /** The entry's first line. */
  summary: string;
}

export interface Supervision {
  focus: string;
  milestones: Milestone[];
  actions: Action[];
  risks: Risk[];
  decisions: Decision[];
  /** Newest first. */
  checkIns: CheckIn[];
}

const DATE = /\d{4}-\d{2}-\d{2}/;
const ACTION = /^\s*[-*+]\s+\[( |x|X)\]\s+(.*)$/;
/** ` — due 2027-01-08`, `(due 2027-01-08)`, `due: 2027-01-08`. */
const DUE = /\s*(?:[—–-]\s*|\()?\bdue:?\s*(\d{4}-\d{2}-\d{2})\)?/i;

function oneOf<T extends string>(words: readonly T[], raw: string, fallback: T): T {
  const word = raw.toLowerCase().replace(/[^a-z]/g, "");
  return words.find((w) => w === word) ?? fallback;
}

/** Each `## ` section's line range, by its heading's word. */
function sections(lines: readonly string[]): Map<string, [number, number]> {
  const found = new Map<string, [number, number]>();
  let open: { word: string; from: number } | null = null;
  const close = (to: number) => {
    if (open && !found.has(open.word)) found.set(open.word, [open.from, to]);
  };
  lines.forEach((line, i) => {
    const m = /^##\s+(.+?)\s*#*\s*$/.exec(line);
    if (!m) return;
    close(i);
    open = { word: headerWord(m[1]), from: i + 1 };
  });
  close(lines.length);
  return found;
}

export function parseSupervision(text: string): Supervision {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const at = sections(lines);
  const range = (...words: string[]) => words.map((w) => at.get(w)).find(Boolean) ?? null;

  const focusAt = range("focus", "currentfocus");
  const focus = focusAt ? lines.slice(...focusAt).join("\n").trim() : "";

  const actions: Action[] = [];
  const actionsAt = range("actions", "actionitems", "nextactions");
  if (actionsAt) {
    for (let i = actionsAt[0]; i < actionsAt[1]; i++) {
      const m = ACTION.exec(lines[i]);
      if (!m) continue;
      const due = DUE.exec(m[2]);
      actions.push({ text: m[2].replace(DUE, "").trim(), done: m[1] !== " ", due: due?.[1] ?? null, line: i });
    }
  }

  const tableIn = (...words: string[]) => {
    const r = range(...words);
    return r ? readTable(lines, ...r) : null;
  };

  const milestones: Milestone[] = [];
  const mt = tableIn("milestones");
  if (mt) {
    const due = columnOf(mt, "due", "date", "when");
    const title = columnOf(mt, "milestone", "title", "what");
    const status = columnOf(mt, "status");
    for (const row of mt.rows) {
      const name = cellAt(row, title);
      if (!name) continue;
      milestones.push({
        due: DATE.exec(cellAt(row, due))?.[0] ?? "",
        title: name,
        status: oneOf(MILESTONE_STATES, cellAt(row, status), "open"),
      });
    }
  }

  const risks: Risk[] = [];
  const rt = tableIn("risks", "risksandthreats", "threats");
  if (rt) {
    const risk = columnOf(rt, "risk", "threat");
    const severity = columnOf(rt, "severity", "level", "impact");
    const mitigation = columnOf(rt, "mitigation", "plan", "response");
    const status = columnOf(rt, "status");
    for (const row of rt.rows) {
      const what = cellAt(row, risk);
      if (!what) continue;
      risks.push({
        risk: what,
        severity: oneOf(RISK_LEVELS, cellAt(row, severity), "medium"),
        mitigation: cellAt(row, mitigation),
        status: oneOf(RISK_STATES, cellAt(row, status), "open"),
      });
    }
  }

  const decisions: Decision[] = [];
  const dt = tableIn("decisions", "decisionlog");
  if (dt) {
    const date = columnOf(dt, "date", "when");
    const decision = columnOf(dt, "decision", "what");
    const why = columnOf(dt, "why", "reason", "rationale");
    const evidence = columnOf(dt, "evidence", "source", "sources");
    for (const row of dt.rows) {
      const what = cellAt(row, decision);
      if (what) decisions.push({ date: cellAt(row, date), decision: what, why: cellAt(row, why), evidence: cellAt(row, evidence) });
    }
  }

  const checkIns: CheckIn[] = [];
  const ct = range("checkins", "checkin", "log");
  if (ct) {
    for (let i = ct[0]; i < ct[1]; i++) {
      const m = /^###\s+.*?(\d{4}-\d{2}-\d{2})/.exec(lines[i]);
      if (!m) continue;
      let summary = "";
      for (let j = i + 1; j < ct[1] && !/^#{1,3}\s/.test(lines[j]); j++) {
        const words = lines[j].replace(/^\s*(?:[-*+]|\d+\.)\s+/, "").trim();
        if (words) {
          summary = words;
          break;
        }
      }
      checkIns.push({ date: m[1], summary });
    }
    checkIns.sort((a, b) => b.date.localeCompare(a.date));
  }

  return { focus, milestones, actions, risks, decisions, checkIns };
}

/** The file with one action ticked or unticked; null when the action is no
 *  longer on the line it was read from (the agent rewrote the file). */
export function withActionDone(text: string, action: Action, done: boolean): string | null {
  const lines = text.split("\n");
  const fresh = parseSupervision(text).actions.find((a) => a.line === action.line);
  if (!fresh || fresh.text !== action.text) return null;
  lines[action.line] = lines[action.line].replace(/\[( |x|X)\]/, done ? "[x]" : "[ ]");
  return lines.join("\n");
}

/** A `YYYY-MM-DD` as the last minute of that local day, the moment it turns
 *  overdue; null when it isn't one. */
export function endOfDay(date: string): number | null {
  if (!DATE.test(date)) return null;
  return new Date(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10), 23, 59).getTime();
}

/** Whole days from `from` to `to` (both `YYYY-MM-DD`); null if either isn't one. */
export function daysBetween(from: string, to: string): number | null {
  const day = (s: string) => (DATE.test(s) ? Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) : NaN);
  const d = Math.round((day(to) - day(from)) / 86_400_000);
  return Number.isNaN(d) ? null : d;
}

/** The open milestone due soonest, overdue ones included. */
export function nextMilestone(milestones: readonly Milestone[]): Milestone | null {
  return milestones.filter((m) => m.status === "open" && DATE.test(m.due)).sort((a, b) => a.due.localeCompare(b.due))[0] ?? null;
}

/** "in 3 days", "today", "2 days ago". */
export function relativeDays(days: number): string {
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  if (days === -1) return "yesterday";
  return days > 0 ? `in ${days} days` : `${-days} days ago`;
}
