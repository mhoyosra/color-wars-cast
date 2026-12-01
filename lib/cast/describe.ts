// Module 6, Step 2: what the live commentator is told. Each time it finishes
// a line, the app sums up what happened since (lib/cast/events.ts) and sends
// your text to the commentator, who answers it out loud.
//
// Plain rules, no AI. The text uses only `update` and `state` (turns 0 to
// now), so it cannot spoil the result: only the "final" and "postgame"
// updates may say who won.
import {
  ENERGY_TAGS,
  TREND_TURNS,
  type LiveState,
  type LiveUpdate,
} from "@/lib/cast/events";
import type { Side } from "@/lib/cast/types";

/** The whole update, tag included, is at most this many words. */
const MAX_WORDS = 60;

const wordCount = (text: string) =>
  text.trim().split(/\s+/).filter(Boolean).length;

/** Rotate through the options: consecutive lines get different ones. */
const rotate = <T>(options: T[], line: number): T =>
  options[((line % options.length) + options.length) % options.length];

/** "gained 12" or, when a side lost squares, "lost 3". */
const change = (n: number) => (n >= 0 ? `gained ${n}` : `lost ${-n}`);

/** Who is ahead by how much, as a short phrase. */
function gap(state: LiveState, red: number, blue: number) {
  const g = red - blue;
  if (g === 0) return "level";
  return `${g > 0 ? state.red : state.blue} by ${Math.abs(g)}`;
}

function sideNames(state: LiveState) {
  const name = (side: Side) => (side === "red" ? state.red : state.blue);
  const other = (side: Side) => (side === "red" ? state.blue : state.red);
  return { name, other };
}

/** The pre-game show: who plays, and the stakes (rank, record, points). */
function pregame(state: LiveState): string {
  const side = (color: string, who: string, s: LiveState["stakes"]["red"]) =>
    s
      ? `${who} takes ${color}: rank ${s.rank}, record ${s.w}-${s.d}-${s.l}, ${s.points} points.`
      : `${who} takes ${color}, new to the table.`;
  return [
    side("red", state.red, state.stakes.red),
    side("blue", state.blue, state.stakes.blue),
    "Both are ready for the first move.",
  ].join(" ");
}

/** What is new since the last update, best first. Each one names both players. */
function events(update: LiveUpdate, state: LiveState): string[] {
  const { name, other } = sideNames(state);
  const line = update.line;
  const out: string[] = [];

  if (update.comeback) {
    const w = name(update.comeback.side);
    const l = other(update.comeback.side);
    const n = update.comeback.behind;
    out.push(
      rotate(
        [
          `${w} was ${n} squares behind ${l} and now leads!`,
          `A comeback! ${w} trailed ${l} by ${n} squares and has taken the lead.`,
          `${w} has clawed back from ${n} squares down and now leads ${l}.`,
        ],
        line,
      ),
    );
  }

  if (update.swing) {
    const w = name(update.swing.side);
    const l = other(update.swing.side);
    const n = update.swing.amount;
    out.push(
      rotate(
        [
          `${w} moved the gap by ${n} squares against ${l} in a few turns.`,
          `Swing! ${w} shifted the gap ${n} squares against ${l}.`,
          `In a few turns, ${n} squares changed the gap as ${w} pushed past ${l}.`,
        ],
        line,
      ),
    );
  }

  const lastChange = update.leadChanges[update.leadChanges.length - 1];
  if (lastChange) {
    const w = name(lastChange.side);
    const l = other(lastChange.side);
    const times = update.leadChanges.length;
    out.push(
      times > 1
        ? `The lead changed ${times} times, and ${w} is ahead of ${l} now.`
        : rotate(
            [
              `${w} takes the lead from ${l}.`,
              `Lead change! ${w} is in front of ${l}.`,
              `${w} edges ahead of ${l}.`,
            ],
            line,
          ),
    );
  }

  if (update.flipped > 0 || update.bombs > 0) {
    const parts: string[] = [];
    if (update.flipped > 0)
      parts.push(
        `${update.flipped} square${update.flipped === 1 ? "" : "s"} flipped color`,
      );
    if (update.bombs > 0)
      parts.push(
        `${update.bombs} bomb${update.bombs === 1 ? "" : "s"} went off`,
      );
    const what = parts.join(" and ");
    out.push(
      rotate(
        [
          `${what} as ${state.red} and ${state.blue} trade blows.`,
          `Chaos between ${state.red} and ${state.blue}: ${what}.`,
          `${what} in the clash of ${state.red} and ${state.blue}.`,
        ],
        line,
      ),
    );
  }

  return out;
}

/** With nothing new, one story from the running stats, rotating with the line. */
function story(update: LiveUpdate, state: LiveState): string {
  const { name, other } = sideNames(state);
  const stories: string[] = [];

  stories.push(
    `${state.red} ${change(update.gained.red)} squares and ${state.blue} ${change(update.gained.blue)}; the gap went from ${gap(state, update.gapThen, 0)} to ${gap(state, state.score.red, state.score.blue)}.`,
  );
  stories.push(
    `${state.painted} percent of the board is painted as ${state.red} and ${state.blue} fight on.`,
  );
  stories.push(
    `${Math.max(0, state.lastTurn - state.turn)} turns to go between ${state.red} and ${state.blue}.`,
  );
  if (state.stalled)
    stories.push(
      `${name(state.stalled.side)} has not added a square in ${state.stalled.turns} turns while ${other(state.stalled.side)} keeps building.`,
    );
  if (state.momentum.red !== 0 || state.momentum.blue !== 0)
    stories.push(
      `Over the last ${TREND_TURNS} turns, ${state.red} ${change(state.momentum.red)} and ${state.blue} ${change(state.momentum.blue)}.`,
    );
  if (state.longestLead)
    stories.push(
      `${name(state.longestLead.side)}'s longest stretch in front so far is ${state.longestLead.turns} turns, with ${other(state.longestLead.side)} chasing.`,
    );
  if (state.biggestSwing)
    stories.push(
      `The biggest swing so far was ${state.biggestSwing.amount} squares for ${name(state.biggestSwing.side)} against ${other(state.biggestSwing.side)}, at turn ${state.biggestSwing.turn}.`,
    );
  if (state.leadChanges > 0)
    stories.push(
      `The lead has changed ${state.leadChanges} time${state.leadChanges === 1 ? "" : "s"} between ${state.red} and ${state.blue}.`,
    );

  return rotate(stories, update.line);
}

/** The score now, said only when the update asks for it. */
function score(update: LiveUpdate, state: LiveState): string {
  const { red, blue } = state.score;
  return rotate(
    [
      `The score is ${state.red} ${red}, ${state.blue} ${blue}.`,
      `It stands ${state.red} ${red}, ${state.blue} ${blue}.`,
      `Right now: ${state.red} ${red}, ${state.blue} ${blue}.`,
    ],
    update.line,
  );
}

/** The winner's name and both scores, or null for a draw or no result. */
function outcome(state: LiveState) {
  const winner = state.result?.winner;
  if (winner !== "red" && winner !== "blue") return null;
  const loser: Side = winner === "red" ? "blue" : "red";
  return { winner, loser, high: state.score[winner], low: state.score[loser] };
}

/** The final: the game is over, and who won. Only this and the post-game say it. */
function finalLine(update: LiveUpdate, state: LiveState): string {
  const { name } = sideNames(state);
  const o = outcome(state);
  if (!o)
    return `The game is over, with ${state.red} ${state.score.red} and ${state.blue} ${state.score.blue}${state.result?.winner === "draw" ? ", a draw" : ""}.`;
  const w = name(o.winner);
  const l = name(o.loser);
  return rotate(
    [
      `The game is over! ${w} wins ${o.high} to ${o.low} over ${l}.`,
      `That is the end of the game: ${w} beats ${l}, ${o.high} to ${o.low}.`,
      `It is over, and ${w} wins it! ${o.high} to ${o.low} against ${l}.`,
    ],
    update.line,
  );
}

/** The wrap-up: the result, and one fact about how the game went. */
function postgameLines(update: LiveUpdate, state: LiveState): string[] {
  const { name } = sideNames(state);
  const o = outcome(state);
  const result = o
    ? rotate(
        [
          `That is a wrap! ${name(o.winner)} took it ${o.high} to ${o.low} against ${name(o.loser)}.`,
          `Full time: ${name(o.winner)} beat ${name(o.loser)}, ${o.high} to ${o.low}.`,
          `And that is the game, ${name(o.winner)} wins ${o.high} to ${o.low} over ${name(o.loser)}.`,
        ],
        update.line,
      )
    : `That is a wrap! ${state.red} ${state.score.red}, ${state.blue} ${state.score.blue}.`;
  const fact =
    state.leadChanges > 0
      ? `The lead changed hands ${state.leadChanges} time${state.leadChanges === 1 ? "" : "s"}.`
      : state.biggestSwing
        ? `The biggest swing was ${state.biggestSwing.amount} squares for ${name(state.biggestSwing.side)}.`
        : state.longestLead
          ? `${name(state.longestLead.side)} led for ${state.longestLead.turns} turns in a row.`
          : `${state.painted} percent of the board ended up painted.`;
  return [result, fact];
}

/** The game's start: "the game is on", then anything new. */
function startLine(update: LiveUpdate, state: LiveState): string {
  return rotate(
    [
      `The game is on! ${state.red} plays red, ${state.blue} plays blue.`,
      `And we're off: ${state.red} against ${state.blue}!`,
      `Play begins, ${state.red} in red and ${state.blue} in blue.`,
    ],
    update.line,
  );
}

/**
 * One short update about `update`, in plain English, starting with its
 * energy tag. Uses only `update` and `state` (what has happened so far).
 */
export function describeUpdate(update: LiveUpdate, state: LiveState): string {
  const tag = ENERGY_TAGS[update.energy];
  const news = events(update, state);
  let parts: string[];

  switch (update.kind) {
    case "pregame":
      parts = [pregame(state)];
      break;
    case "final":
      // The final says the score through the result line.
      parts = [finalLine(update, state), ...news.slice(0, 2)];
      break;
    case "postgame":
      parts = postgameLines(update, state);
      break;
    case "start":
      parts = [startLine(update, state), ...news.slice(0, 2)];
      if (update.showScore) parts.push(score(update, state));
      break;
    default:
      parts = news.length > 0 ? news.slice(0, 2) : [story(update, state)];
      if (update.showScore) parts.push(score(update, state));
  }

  let body = parts.join(" ");
  // Both players are always named, even when the facts name only one.
  if (!body.includes(state.red) || !body.includes(state.blue))
    body += ` It is ${state.red} against ${state.blue}.`;

  // The tag counts toward the limit. Cut by whole sentences when too long.
  const room = MAX_WORDS - wordCount(tag);
  while (wordCount(body) > room && parts.length > 1) {
    parts.splice(parts.length > 2 ? 1 : parts.length - 1, 1);
    body = parts.join(" ");
  }
  if (wordCount(body) > room) body = body.split(/\s+/).slice(0, room).join(" ");

  return `${tag} ${body}`;
}
