import { describe, expect, it } from "vitest";
import { publicStep, serializeStep, serializeTest } from "../server/lib/serialize";
import { parseSettings } from "../server/types";
import type { StepRow, TestRow } from "../server/types";

const now = "2026-01-01T00:00:00.000Z";

function stepRow(overrides: Partial<StepRow> = {}): StepRow {
  return {
    id: "stp_1",
    test_id: "tst_1",
    position: 0,
    kind: "task",
    title: "Find pricing",
    description: "",
    url: "https://example.com/pricing",
    time_limit_sec: 120,
    config: "{}",
    created_at: now,
    updated_at: now,
    ...overrides,
  };
}

function testRow(overrides: Partial<TestRow> = {}): TestRow {
  return {
    id: "tst_1",
    owner_id: "usr_1",
    title: "Study",
    description: "",
    status: "live",
    public_token: "token",
    report_token: null,
    consent_text: "Consent",
    settings: "{}",
    created_at: now,
    updated_at: now,
    published_at: now,
    ...overrides,
  };
}

describe("test settings parsing", () => {
  it("applies defaults", () => {
    const settings = parseSettings("{}");
    expect(settings.recordScreen).toBe(true);
    expect(settings.requireRecording).toBe(true);
  });

  it("merges partial overrides and survives invalid JSON", () => {
    expect(parseSettings('{"recordMic":false}').recordMic).toBe(false);
    expect(parseSettings("not-json").recordScreen).toBe(true);
  });
});

describe("step serialization", () => {
  it("fills default task config", () => {
    const step = serializeStep(stepRow());
    expect(step.kind).toBe("task");
    if (step.kind === "task") {
      expect(step.config.ease).toBe(true);
      expect(step.config.hideAbandon).toBe(false);
    }
  });

  it("keeps question options and merges defaults", () => {
    const step = serializeStep(
      stepRow({
        kind: "question",
        config: JSON.stringify({ questionKind: "single", options: ["A", "B"] }),
      }),
    );
    expect(step.kind).toBe("question");
    if (step.kind === "question") {
      expect(step.config.options).toEqual(["A", "B"]);
      expect(step.config.required).toBe(true);
      expect(step.config.max).toBe(7);
    }
  });

  it("does not leak internal fields to participants", () => {
    const step = publicStep(stepRow({ kind: "question", config: "{}" }));
    expect(step.kind).toBe("question");
    expect("testId" in step).toBe(false);
    expect("createdAt" in step).toBe(false);
  });
});

describe("test serialization", () => {
  it("hides the report token from the API model", () => {
    const test = serializeTest(testRow({ report_token: "secret" }));
    expect("reportToken" in test).toBe(false);
    expect(test.publicToken).toBe("token");
  });
});
