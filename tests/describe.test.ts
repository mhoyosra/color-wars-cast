// @vitest-environment node
import { describe, expect, it } from "vitest";
import { describeUpdate } from "@/lib/cast/describe";
import {
  ENERGY_TAGS,
  postgameUpdate,
  pregameUpdate,
  stateAt,
  summarizeSince,
} from "@/lib/cast/events";
import { sampleGameData } from "@/lib/cast/game";
import { fakeGame } from "./helpers/game";

const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
const SPOILERS = /\bwins?\b|\bwon\b|\bfinal\b|\bbeats?\b|\bbeat\b/i;
const opening = (s: string) =>
  s
    .replace(/^\[[^\]]*\]\s*/, "")
    .split(/\s+/)
    .slice(0, 3)
    .join(" ");

/** Red pulls away, then blue storms back and takes the lead. */
function comebackGame() {
  const scores: [number, number][] = [];
  for (let i = 0; i < 60; i++) scores.push([5 + i, 5]);
  for (let i = 0; i < 60; i++) scores.push([65, 5 + i * 2]);
  return fakeGame(scores, { winner: "blue" });
}

describe("describeUpdate", () => {
  it("starts with the energy tag, names both players and stays short", () => {
    const game = sampleGameData();
    const last = game.turns.length - 1;
    const stretches: [number, number][] = [
      [0, 0],
      [0, 40],
      [40, 200],
      [600, 900],
      [1100, last],
    ];
    stretches.forEach(([from, to], i) => {
      const update = summarizeSince(game, from, to, i + 1);
      const text = describeUpdate(update, stateAt(game, to));
      expect(text.startsWith(`${ENERGY_TAGS[update.energy]} `)).toBe(true);
      expect(words(text)).toBeLessThanOrEqual(60);
      expect(text).toContain(game.red);
      expect(text).toContain(game.blue);
      expect(text.replace(/^\[[^\]]*\]/, "")).not.toMatch(/[{}[\]]/);
    });
  });

  it("gives the score only when the update asks for it", () => {
    const game = comebackGame();
    const state = stateAt(game, 100);
    const withScore = { ...summarizeSince(game, 80, 100, 5), showScore: true };
    const without = { ...withScore, showScore: false };
    expect(describeUpdate(withScore, state)).toContain(
      `${state.score.red}, ${game.blue} ${state.score.blue}`,
    );
    expect(describeUpdate(without, state)).not.toContain(
      `${game.blue} ${state.score.blue}`,
    );
  });

  it("says the swing with its number, and the comeback", () => {
    const game = comebackGame();
    const update = summarizeSince(game, 59, 118, 4);
    const text = describeUpdate(update, stateAt(game, 118));
    expect(update.swing).not.toBeNull();
    expect(text).toContain(String(update.swing!.amount));
    expect(update.comeback).not.toBeNull();
    expect(text).toContain(String(update.comeback!.behind));
  });

  it("gives both records and the stakes before the game", () => {
    const game = {
      ...comebackGame(),
      stakes: {
        red: { rank: 3, points: 21, w: 7, d: 0, l: 2 },
        blue: { rank: 6, points: 15, w: 5, d: 0, l: 4 },
      },
    };
    const text = describeUpdate(pregameUpdate(game), stateAt(game, 0));
    expect(text).toContain("7-0-2");
    expect(text).toContain("21 points");
    expect(text).toContain("5-0-4");
    expect(text).toContain("rank 6");
    expect(text).not.toMatch(SPOILERS);
  });

  it("works before the game when no records are known", () => {
    const game = comebackGame();
    const text = describeUpdate(pregameUpdate(game), stateAt(game, 0));
    expect(text).toContain("Ada");
    expect(text).toContain("Bo");
  });

  it("never says who wins before the final, and never uses the result", () => {
    const game = comebackGame();
    const last = game.turns.length - 1;
    for (let to = 0; to < last; to += 7) {
      for (let line = 1; line <= 4; line++) {
        const update = summarizeSince(game, Math.max(0, to - 10), to, line);
        if (update.kind === "final") continue;
        const text = describeUpdate(update, stateAt(game, to));
        expect(text, `turn ${to} line ${line}`).not.toMatch(SPOILERS);
      }
    }
  });

  it("names the winner in the final and in the wrap-up", () => {
    const game = comebackGame();
    const last = game.turns.length - 1;
    const final = describeUpdate(
      summarizeSince(game, last - 10, last, 8),
      stateAt(game, last),
    );
    expect(final).toMatch(/Bo wins|Bo beats/);
    expect(final).toMatch(/over|end/i);
    const post = describeUpdate(postgameUpdate(game, 9), stateAt(game, last));
    expect(post).toMatch(/Bo/);
    expect(post).toMatch(/Ada/);
  });

  it("handles a draw without naming a winner", () => {
    const game = fakeGame(
      Array.from({ length: 30 }, (_, i): [number, number] => [5 + i, 5 + i]),
      { winner: "draw" },
    );
    const last = game.turns.length - 1;
    const text = describeUpdate(
      summarizeSince(game, 20, last, 5),
      stateAt(game, last),
    );
    expect(text).toMatch(/draw/);
    expect(text).toContain("Ada");
    expect(text).toContain("Bo");
  });

  it("starts consecutive lines differently", () => {
    const game = sampleGameData();
    for (const [from, to] of [
      [130, 200],
      [600, 900],
      [900, 1000],
      [0, 0],
    ] as const) {
      const a = describeUpdate(
        summarizeSince(game, from, to, 10),
        stateAt(game, to),
      );
      const b = describeUpdate(
        summarizeSince(game, from, to, 11),
        stateAt(game, to),
      );
      expect(opening(a), `turns ${from}-${to}`).not.toBe(opening(b));
    }
  });

  it("tells a story from the running stats when nothing is new", () => {
    const game = sampleGameData();
    const update = summarizeSince(game, 600, 900, 1);
    expect(update.energy).toBe("CALM");
    const text = describeUpdate(update, stateAt(game, 900));
    expect(text.startsWith(ENERGY_TAGS.CALM)).toBe(true);
    expect(words(text)).toBeGreaterThan(8);
  });
});
