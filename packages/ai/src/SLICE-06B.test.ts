import { describe, expect, it } from "vitest";
import { createProxyProvider } from "./providers/proxy";

describe("SLICE-06B ProxyProvider", () => {
  it("SLICE-06B: rejects without calling fetch when token is missing", async () => {
    let called = false;
    const provider = createProxyProvider({
      getToken: async () => null,
      fetchImpl: async () => {
        called = true;
        return new Response("{}");
      },
    });

    await expect(
      provider.complete({
        role: "reader",
        system: "sys",
        messages: [{ role: "user", content: "hello" }],
      }),
    ).rejects.toThrow("not_authenticated");
    expect(called).toBe(false);
  });

  it("SLICE-06B: posts completion payload with Bearer token and parses CompletionResponse", async () => {
    let seenUrl = "";
    let seenAuth = "";
    let seenBody: Record<string, unknown> = {};

    const provider = createProxyProvider({
      endpoint: "/api/llm",
      getToken: async () => "clerk-jwt",
      fetchImpl: async (url, init) => {
        seenUrl = String(url);
        const headers = init?.headers as Record<string, string>;
        seenAuth = headers.Authorization ?? "";
        seenBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
        return new Response(
          JSON.stringify({ text: '{"plans":[]}' }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      },
    });

    const out = await provider.complete({
      role: "reader",
      system: "Read plan",
      messages: [{ role: "user", content: "RM100/bulan" }],
      temperature: 0.7,
    });

    expect(seenUrl).toBe("/api/llm");
    expect(seenAuth).toBe("Bearer clerk-jwt");
    expect(seenBody.role).toBe("reader");
    expect(seenBody.userId).toBeUndefined();
    expect(out).toEqual({ text: '{"plans":[]}' });
  });
});
