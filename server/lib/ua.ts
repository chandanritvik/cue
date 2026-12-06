import type { DeviceKind } from "../../shared/types.js";

export interface DeviceInfo {
  device: DeviceKind;
  browser: string;
  os: string;
}

/** Coarse, non-identifying user-agent parsing. No IP storage. */
export function parseUserAgent(ua: string | null | undefined): DeviceInfo {
  const value = ua ?? "";

  let browser = "Other";
  if (/Edg\//.test(value)) browser = "Edge";
  else if (/OPR\/|Opera/.test(value)) browser = "Opera";
  else if (/Firefox\//.test(value)) browser = "Firefox";
  else if (/Chrome\/|CriOS/.test(value)) browser = "Chrome";
  else if (/Safari\//.test(value)) browser = "Safari";

  let os = "Other";
  if (/Windows/.test(value)) os = "Windows";
  else if (/iPhone|iPad|iPod/.test(value)) os = "iOS";
  else if (/Android/.test(value)) os = "Android";
  else if (/Mac OS X|Macintosh/.test(value)) os = "macOS";
  else if (/Linux/.test(value)) os = "Linux";

  let device: DeviceKind = "desktop";
  if (/iPad|Tablet/.test(value)) device = "tablet";
  else if (/Mobi|iPhone|iPod|Android.*Mobile/.test(value)) device = "mobile";
  else if (/Android/.test(value)) device = "tablet";

  return { device, browser, os };
}
