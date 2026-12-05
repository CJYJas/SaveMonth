import { openDB } from "idb";
import {
  type Plan,
  PlanSchema,
  type Setup,
  SetupSchema,
} from "@safemonth/core";
import {
  decryptJson,
  type EncryptedEnvelope,
  encryptJson,
} from "./crypto";

const DB_NAME = "safemonth-local";
const DB_VERSION = 1;
const STORE_NAME = "state";
const STORAGE_KEY = "safemonth-state";

export interface StoredFinancialData {
  setup: Setup | null;
  plans: Plan[];
}

export interface KeyValueStore {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
  remove?(key: string): Promise<void>;
  clear(): Promise<void>;
}

interface UnencryptedEnvelope {
  version: 1;
  encrypted: false;
  payload: StoredFinancialData;
}

export type LoadResult =
  | { status: "empty" }
  | { status: "locked" }
  | { status: "ready"; encrypted: boolean; data: StoredFinancialData }
  | { status: "error"; reason: string };

export type UnlockResult =
  | { ok: true; data: StoredFinancialData }
  | { ok: false; reason: string };

export interface LocalStorageService {
  load(): Promise<LoadResult>;
  unlock(passphrase: string): Promise<UnlockResult>;
  save(data: StoredFinancialData, passphrase?: string): Promise<void>;
  clear(): Promise<void>;
  getKeyValueStore?(): KeyValueStore;
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isEncryptedEnvelope(value: unknown): value is EncryptedEnvelope {
  if (!isObjectRecord(value)) return false;
  return (
    value.version === 1 &&
    value.encrypted === true &&
    typeof value.saltB64 === "string" &&
    typeof value.ivB64 === "string" &&
    typeof value.ciphertextB64 === "string" &&
    typeof value.iterations === "number" &&
    Number.isInteger(value.iterations) &&
    value.iterations > 0
  );
}

function validateStoredData(raw: unknown): StoredFinancialData | null {
  if (!isObjectRecord(raw)) return null;

  let setup: Setup | null = null;
  if (raw.setup !== null && raw.setup !== undefined) {
    const parsedSetup = SetupSchema.safeParse(raw.setup);
    if (!parsedSetup.success) return null;
    setup = parsedSetup.data;
  }

  if (!Array.isArray(raw.plans)) return null;
  const plans: Plan[] = [];
  for (const item of raw.plans) {
    const parsedPlan = PlanSchema.safeParse(item);
    if (!parsedPlan.success) return null;
    plans.push(parsedPlan.data);
  }

  return { setup, plans };
}

/** Browser IndexedDB store backed by `idb`. */
export function createIdbStore(): KeyValueStore {
  const dbPromise = openDB(DB_NAME, DB_VERSION, {
    upgrade(db) {
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    },
  });

  return {
    async get(key) {
      const db = await dbPromise;
      return db.get(STORE_NAME, key);
    },
    async set(key, value) {
      const db = await dbPromise;
      await db.put(STORE_NAME, value, key);
    },
    async remove(key) {
      const db = await dbPromise;
      await db.delete(STORE_NAME, key);
    },
    async clear() {
      const db = await dbPromise;
      await db.clear(STORE_NAME);
    },
  };
}

/**
 * Create a local persistence service wrapping IndexedDB (or an injected store in tests).
 * Validates all restored records against core Zod schemas.
 */
export function createLocalStorage(
  store: KeyValueStore = createIdbStore(),
): LocalStorageService {
  return {
    async load(): Promise<LoadResult> {
      try {
        const record = await store.get(STORAGE_KEY);
        if (record === undefined || record === null) {
          return { status: "empty" };
        }

        if (isEncryptedEnvelope(record)) {
          return { status: "locked" };
        }

        if (
          isObjectRecord(record) &&
          record.version === 1 &&
          record.encrypted === false
        ) {
          const validated = validateStoredData(record.payload);
          if (!validated) {
            return {
              status: "error",
              reason: "Saved local data is invalid or corrupted.",
            };
          }
          return { status: "ready", encrypted: false, data: validated };
        }

        return {
          status: "error",
          reason: "Unrecognised local storage format.",
        };
      } catch {
        return {
          status: "error",
          reason: "Unable to read local browser storage.",
        };
      }
    },

    async unlock(passphrase: string): Promise<UnlockResult> {
      try {
        const record = await store.get(STORAGE_KEY);
        if (!isEncryptedEnvelope(record)) {
          return {
            ok: false,
            reason: "No encrypted data found to unlock.",
          };
        }

        const decrypted = await decryptJson(record, passphrase);
        if (!decrypted.ok) {
          return decrypted;
        }

        const parsedJson: unknown = JSON.parse(decrypted.plaintext);
        const validated = validateStoredData(parsedJson);
        if (!validated) {
          return {
            ok: false,
            reason: "Decrypted data failed validation.",
          };
        }

        return { ok: true, data: validated };
      } catch {
        return {
          ok: false,
          reason: "Incorrect passphrase or unreadable local data.",
        };
      }
    },

    async save(data: StoredFinancialData, passphrase?: string): Promise<void> {
      const validated = validateStoredData(data);
      if (!validated) {
        throw new Error("Refusing to persist invalid setup or plan data");
      }

      if (passphrase) {
        const envelope = await encryptJson(
          JSON.stringify(validated),
          passphrase,
        );
        await store.set(STORAGE_KEY, envelope);
        return;
      }

      const envelope: UnencryptedEnvelope = {
        version: 1,
        encrypted: false,
        payload: validated,
      };
      await store.set(STORAGE_KEY, envelope);
    },

    async clear(): Promise<void> {
      await store.clear();
    },
    getKeyValueStore(): KeyValueStore {
      return store;
    },
  };
}
