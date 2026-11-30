const PBKDF2_ITERATIONS = 100_000;

export interface EncryptedEnvelope {
  version: 1;
  encrypted: true;
  saltB64: string;
  ivB64: string;
  ciphertextB64: string;
  iterations: number;
}

export type DecryptResult =
  | { ok: true; plaintext: string }
  | { ok: false; reason: string };

function getCrypto(): Crypto {
  if (!globalThis.crypto?.subtle) {
    throw new Error("WebCrypto is not available in this environment");
  }
  return globalThis.crypto;
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) {
    binary += String.fromCharCode(b);
  }
  return btoa(binary);
}

function fromBase64(b64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(b64);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function deriveAesKey(
  passphrase: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number,
): Promise<CryptoKey> {
  const crypto = getCrypto();
  const encoder = new TextEncoder();
  const passphraseBytes = encoder.encode(passphrase);
  const baseKey = await crypto.subtle.importKey(
    "raw",
    passphraseBytes,
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt,
      iterations,
      hash: "SHA-256",
    },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/**
 * Encrypt a UTF-8 JSON string using PBKDF2-SHA256 + AES-256-GCM.
 */
export async function encryptJson(
  plaintext: string,
  passphrase: string,
): Promise<EncryptedEnvelope> {
  if (!passphrase) {
    throw new Error("Passphrase cannot be empty");
  }

  const crypto = getCrypto();
  const salt = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(16)));
  const iv = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(12)));
  const key = await deriveAesKey(passphrase, salt, PBKDF2_ITERATIONS);
  const encoded = new TextEncoder().encode(plaintext);

  const cipherBuffer = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    encoded,
  );

  return {
    version: 1,
    encrypted: true,
    saltB64: toBase64(salt),
    ivB64: toBase64(iv),
    ciphertextB64: toBase64(new Uint8Array(cipherBuffer)),
    iterations: PBKDF2_ITERATIONS,
  };
}

/**
 * Decrypt an AES-256-GCM envelope. Wrong passphrases or tampered bytes fail safely.
 */
export async function decryptJson(
  envelope: EncryptedEnvelope,
  passphrase: string,
): Promise<DecryptResult> {
  if (!passphrase) {
    return { ok: false, reason: "Please enter a passphrase." };
  }

  try {
    const crypto = getCrypto();
    const salt = fromBase64(envelope.saltB64);
    const iv = fromBase64(envelope.ivB64);
    const ciphertext = fromBase64(envelope.ciphertextB64);
    const key = await deriveAesKey(passphrase, salt, envelope.iterations);

    const plainBuffer = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv },
      key,
      ciphertext,
    );
    return { ok: true, plaintext: new TextDecoder().decode(plainBuffer) };
  } catch {
    return {
      ok: false,
      reason: "Incorrect passphrase. Your encrypted data was not changed.",
    };
  }
}
