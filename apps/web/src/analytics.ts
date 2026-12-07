import type { BeforeSendEvent } from "@vercel/analytics/react";

/**
 * Strip query parameters and hash fragments before forwarding analytics events
 * so accidental auth tokens or sensitive params are never recorded.
 */
export function sanitizeAnalyticsEvent(
  event: BeforeSendEvent,
): BeforeSendEvent | null {
  try {
    const parsed = new URL(event.url, "https://safemonth.local");
    const cleanUrl = event.url.startsWith("/")
      ? parsed.pathname
      : `${parsed.origin}${parsed.pathname}`;
    return {
      ...event,
      url: cleanUrl,
    };
  } catch {
    return null;
  }
}
