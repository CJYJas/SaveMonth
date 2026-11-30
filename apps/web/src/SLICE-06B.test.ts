import { describe, expect, it } from "vitest";
import { createBrowserRoleRouting } from "./aiClient";

describe("SLICE-06B web aiClient", () => {
  it("SLICE-06B: createBrowserRoleRouting wires all 5 roles via ProxyProvider", () => {
    const routing = createBrowserRoleRouting({
      getToken: async () => "token",
    });

    expect(routing.reader.primary.name).toBe("proxy");
    expect(routing.agent.primary.name).toBe("proxy");
    expect(routing.constraints.primary.name).toBe("proxy");
    expect(routing.fees.primary.name).toBe("proxy");
    expect(routing.drafter.primary.name).toBe("proxy");
  });
});
