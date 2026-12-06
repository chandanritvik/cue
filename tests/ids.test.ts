import { describe, expect, it } from "vitest";
import { newId, randomId, randomToken, safeEqual, sha256 } from "../server/lib/ids";

describe("id generation", () => {
  it("prefixes ids and keeps them unique", () => {
    const ids = new Set(Array.from({ length: 500 }, () => newId("tst")));
    expect(ids.size).toBe(500);
    for (const id of ids) expect(id.startsWith("tst_")).toBe(true);
  });

  it("creates URL-safe tokens with enough entropy", () => {
    const token = randomToken(24);
    expect(token).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(token.length).toBeGreaterThanOrEqual(32);
    expect(randomId()).toHaveLength(21);
  });

  it("hashes deterministically and compares safely", () => {
    expect(sha256("abc")).toBe(sha256("abc"));
    expect(sha256("abc")).not.toBe(sha256("abd"));
    expect(safeEqual("token", "token")).toBe(true);
    expect(safeEqual("token", "other")).toBe(false);
    expect(safeEqual("short", "longer-value")).toBe(false);
  });
});
