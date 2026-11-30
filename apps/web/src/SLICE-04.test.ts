import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import samplePlans from "../../../data/sample-plans.json";
import type { Plan, Setup } from "@safemonth/core";
import { StorageControls } from "./components/StorageControls";
import { decryptJson, encryptJson } from "./storage/crypto";
import {
  createLocalStorage,
  type KeyValueStore,
} from "./storage/localStore";

function createMemoryStore(): KeyValueStore & { raw: Map<string, unknown> } {
  const raw = new Map<string, unknown>();
  return {
    raw,
    async get(key) {
      return raw.get(key);
    },
    async set(key, value) {
      raw.set(key, structuredClone(value));
    },
    async clear() {
      raw.clear();
    },
  };
}

const FIXTURE_SETUP: Setup = samplePlans.setup;
const FIXTURE_PLANS: Plan[] = samplePlans.plans;

describe("SLICE-04 local persistence & encryption", () => {
  it("SLICE-04: unencrypted save survives reload with identical setup and plans", async () => {
    const backend = createMemoryStore();
    const session1 = createLocalStorage(backend);

    expect(await session1.load()).toEqual({ status: "empty" });
    await session1.save({ setup: FIXTURE_SETUP, plans: FIXTURE_PLANS });

    const session2 = createLocalStorage(backend);
    expect(await session2.load()).toEqual({
      status: "ready",
      encrypted: false,
      data: { setup: FIXTURE_SETUP, plans: FIXTURE_PLANS },
    });
  });

  it("SLICE-04: WebCrypto encrypts with passphrase and wrong passphrase fails safely", async () => {
    const envelope = await encryptJson(
      JSON.stringify({ setup: FIXTURE_SETUP, plans: FIXTURE_PLANS }),
      "my-secret-pass",
    );
    expect(envelope.ciphertextB64).not.toContain("Sample phone plan");

    const bad = await decryptJson(envelope, "wrong-pass");
    expect(bad.ok).toBe(false);

    const good = await decryptJson(envelope, "my-secret-pass");
    expect(good.ok).toBe(true);
    if (!good.ok) return;
    expect(JSON.parse(good.plaintext)).toEqual({
      setup: FIXTURE_SETUP,
      plans: FIXTURE_PLANS,
    });
  });

  it("SLICE-04: encrypted store locks on reload, rejects wrong passphrase safely, and unlocks with right passphrase", async () => {
    const backend = createMemoryStore();
    const session1 = createLocalStorage(backend);
    await session1.save(
      { setup: FIXTURE_SETUP, plans: FIXTURE_PLANS },
      "my-secret-pass",
    );

    const storedSerialized = JSON.stringify([...backend.raw.values()]);
    expect(storedSerialized).not.toContain("Sample phone plan");
    expect(storedSerialized).not.toContain("400000");

    const session2 = createLocalStorage(backend);
    expect(await session2.load()).toEqual({ status: "locked" });

    const failedUnlock = await session2.unlock("wrong-pass");
    expect(failedUnlock.ok).toBe(false);

    // Locked data remains intact after failed attempt.
    const okUnlock = await session2.unlock("my-secret-pass");
    expect(okUnlock).toEqual({
      ok: true,
      data: { setup: FIXTURE_SETUP, plans: FIXTURE_PLANS },
    });
  });

  it("SLICE-04: clear removes everything including locked encrypted data", async () => {
    const backend = createMemoryStore();
    const storage = createLocalStorage(backend);
    await storage.save(
      { setup: FIXTURE_SETUP, plans: FIXTURE_PLANS },
      "my-secret-pass",
    );
    expect(backend.raw.size).toBe(1);

    await storage.clear();
    expect(backend.raw.size).toBe(0);
    expect(await storage.load()).toEqual({ status: "empty" });
  });

  it("SLICE-04: corrupt stored data fails safely without throwing", async () => {
    const backend = createMemoryStore();
    await backend.set("safemonth-state", {
      version: 1,
      encrypted: false,
      payload: { setup: { incomeSen: 12.5 }, plans: [] },
    });

    const storage = createLocalStorage(backend);
    const loaded = await storage.load();
    expect(loaded.status).toBe("error");
  });

  it("SLICE-04: StorageControls renders unlock prompt and Clear My Data safely when locked", () => {
    const html = renderToStaticMarkup(
      createElement(StorageControls, {
        storageStatus: "locked",
        isEncrypted: true,
        errorMessage: "Incorrect passphrase. Your encrypted data was not changed.",
        onUnlock: async () => {},
        onEnableEncryption: async () => {},
        onDisableEncryption: async () => {},
        onClearData: async () => {},
      }),
    );

    expect(html).toContain("Unlock Local Data");
    expect(html).toContain("Incorrect passphrase");
    expect(html).toContain("Clear My Data");
  });
});
