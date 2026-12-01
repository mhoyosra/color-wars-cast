// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { traceLine } from "@/lib/cast/trace";
import type { TracedLine } from "@/lib/live/report";

// Langfuse's SDK, faked: it records what traceLine() sends and sends nothing.
type Call = {
  name: string;
  attributes: Record<string, unknown>;
  options: Record<string, unknown>;
  trace: Record<string, unknown> | undefined;
  endTime?: Date;
};
const calls: Call[] = [];
let currentTrace: Record<string, unknown> | undefined;

vi.mock("@langfuse/tracing", async (original) => ({
  ...(await original<typeof import("@langfuse/tracing")>()),
  propagateAttributes: (
    attributes: Record<string, unknown>,
    fn: () => void,
  ) => {
    currentTrace = attributes;
    try {
      return fn();
    } finally {
      currentTrace = undefined;
    }
  },
  startObservation: (
    name: string,
    attributes: Record<string, unknown>,
    options: Record<string, unknown>,
  ) => {
    const call: Call = { name, attributes, options, trace: currentTrace };
    calls.push(call);
    return {
      end: (endTime?: Date) => {
        call.endTime = endTime;
      },
    };
  },
}));

function tracedLine(broadcastId: string, line: number): TracedLine {
  return {
    broadcastId,
    gameId: "g1",
    line,
    kind: "play",
    energy: "HUGE",
    update: `[HUGE MOMENT, go wild] Ada and Bo, line ${line}.`,
    transcript: "What a swing!",
    usage: {},
    sentAt: "2026-12-01T10:00:00.000Z",
    firstAudioAt: "2026-12-01T10:00:00.850Z",
    endedAt: "2026-12-01T10:00:06.000Z",
    latencyMs: 850,
    audioSeconds: 6,
    model: "gemini-3.8-live",
    voice: "Fenrir",
    persona: "Baco",
    tokens: {
      input: 501,
      output: 190,
      total: 691,
      input_text: 301,
      input_audio: 200,
      output_text: 40,
      output_audio: 150,
      thoughts: 40,
    },
    cost: { input: 0.001, output: 0.002, total: 0.003 },
  };
}

describe("traceLine", () => {
  beforeEach(() => {
    calls.length = 0;
    vi.stubEnv("LANGFUSE_PUBLIC_KEY", "pk-lf-test");
    vi.stubEnv("LANGFUSE_SECRET_KEY", "sk-lf-test");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("sends nothing without Langfuse keys", async () => {
    vi.stubEnv("LANGFUSE_PUBLIC_KEY", "");
    vi.stubEnv("LANGFUSE_SECRET_KEY", "");
    await traceLine(tracedLine("b-1", 1));
    expect(calls).toHaveLength(0);
  });

  it("sends one commentary-line generation with its model, text, tokens and cost", async () => {
    const line = tracedLine("b-1", 2);
    await traceLine(line);
    expect(calls).toHaveLength(1);
    const [call] = calls;
    expect(call.name).toBe("commentary-line");
    expect(call.options.asType).toBe("generation");
    expect(call.attributes).toMatchObject({
      model: "gemini-3.8-live",
      input: line.update,
      output: "What a swing!",
      usageDetails: line.tokens,
      costDetails: line.cost,
    });
  });

  it("times the line from the update to its end, with the first audio as the latency", async () => {
    await traceLine(tracedLine("b-1", 2));
    const [call] = calls;
    expect(call.options.startTime).toEqual(
      new Date("2026-12-01T10:00:00.000Z"),
    );
    expect(call.attributes.completionStartTime).toEqual(
      new Date("2026-12-01T10:00:00.850Z"),
    );
    expect(call.endTime).toEqual(new Date("2026-12-01T10:00:06.000Z"));
  });

  it("leaves out the first-audio time when no audio came", async () => {
    await traceLine({
      ...tracedLine("b-1", 2),
      firstAudioAt: null,
      latencyMs: null,
    });
    expect(calls[0].attributes).not.toHaveProperty("completionStartTime");
  });

  it("puts the line in the trace and session of its broadcast", async () => {
    await traceLine(tracedLine("b-1", 1));
    await traceLine(tracedLine("b-1", 2));
    await traceLine(tracedLine("b-2", 1));
    const traceId = (i: number) =>
      (calls[i].options.parentSpanContext as { traceId: string }).traceId;
    expect(traceId(0)).toBeTruthy();
    expect(traceId(1), "one trace per broadcast").toBe(traceId(0));
    expect(traceId(2), "a new broadcast is a new trace").not.toBe(traceId(0));
    expect(calls[0].trace).toEqual({
      sessionId: "b-1",
      traceName: "broadcast",
    });
    expect(calls[2].trace).toEqual({
      sessionId: "b-2",
      traceName: "broadcast",
    });
  });

  it("records the game, line, energy, persona, voice, latency and audio length", async () => {
    await traceLine(tracedLine("b-1", 2));
    expect(calls[0].attributes.metadata).toEqual({
      gameId: "g1",
      line: 2,
      energy: "HUGE",
      persona: "Baco",
      voice: "Fenrir",
      latencyMs: 850,
      audioSeconds: 6,
    });
  });
});
