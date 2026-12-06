import { describe, expect, it } from "vitest";
import { parseUserAgent } from "../server/lib/ua";

describe("parseUserAgent", () => {
  it("recognises desktop Chrome on macOS", () => {
    const info = parseUserAgent(
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36",
    );
    expect(info).toEqual({ device: "desktop", browser: "Chrome", os: "macOS" });
  });

  it("recognises an iPhone", () => {
    const info = parseUserAgent(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
    );
    expect(info.device).toBe("mobile");
    expect(info.os).toBe("iOS");
    expect(info.browser).toBe("Safari");
  });

  it("recognises Firefox on Windows", () => {
    const info = parseUserAgent(
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:128.0) Gecko/20100101 Firefox/128.0",
    );
    expect(info).toEqual({ device: "desktop", browser: "Firefox", os: "Windows" });
  });

  it("falls back safely for unknown agents", () => {
    const info = parseUserAgent("curl/8.7.1");
    expect(info.device).toBe("desktop");
    expect(info.browser).toBe("Other");
    expect(info.os).toBe("Other");
  });
});
