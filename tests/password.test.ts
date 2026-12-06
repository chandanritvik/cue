import { describe, expect, it } from "vitest";
import { hashPassword, passwordProblems, verifyPassword } from "../server/lib/password";

describe("password hashing", () => {
  it("verifies the correct password and rejects a wrong one", async () => {
    const hash = await hashPassword("correct horse battery 9");
    expect(hash.startsWith("scrypt$")).toBe(true);
    await expect(verifyPassword("correct horse battery 9", hash)).resolves.toBe(true);
    await expect(verifyPassword("wrong password 1", hash)).resolves.toBe(false);
  });

  it("uses a unique salt per hash", async () => {
    const [first, second] = await Promise.all([
      hashPassword("same-password-1"),
      hashPassword("same-password-1"),
    ]);
    expect(first).not.toBe(second);
    await expect(verifyPassword("same-password-1", first)).resolves.toBe(true);
    await expect(verifyPassword("same-password-1", second)).resolves.toBe(true);
  });

  it("rejects malformed hashes", async () => {
    await expect(verifyPassword("abc", "not-a-hash")).resolves.toBe(false);
  });
});

describe("passwordProblems", () => {
  it("requires length, a letter and a number", () => {
    expect(passwordProblems("short1")).toMatch(/10 characters/);
    expect(passwordProblems("lettersonly1")).toBeNull();
    expect(passwordProblems("12345678901")).toMatch(/letter/);
    expect(passwordProblems("abcdefghijk")).toMatch(/number/);
  });
});
