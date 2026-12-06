import { describe, expect, it } from "vitest";
import { average, median, percentage } from "../server/lib/stats";

describe("median", () => {
  it("returns null for an empty list", () => {
    expect(median([])).toBeNull();
  });

  it("returns the middle value for odd lengths", () => {
    expect(median([5000, 1000, 3000])).toBe(3000);
  });

  it("averages the two middle values for even lengths", () => {
    expect(median([1000, 2000, 3000, 4000])).toBe(2500);
  });

  it("does not mutate its input", () => {
    const values = [3, 1, 2];
    median(values);
    expect(values).toEqual([3, 1, 2]);
  });
});

describe("percentage", () => {
  it("rounds to one decimal place", () => {
    expect(percentage(1, 3)).toBe(33.3);
    expect(percentage(2, 3)).toBe(66.7);
  });

  it("returns zero for an empty denominator", () => {
    expect(percentage(5, 0)).toBe(0);
  });
});

describe("average", () => {
  it("rounds to one decimal place", () => {
    expect(average([5, 6, 6])).toBe(5.7);
    expect(average([])).toBeNull();
  });
});
