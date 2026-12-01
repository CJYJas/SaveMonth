import { useState } from "react";
import { Button, Card, Notice } from "./ui";

interface StorageControlsProps {
  storageStatus: "loading" | "empty" | "locked" | "ready" | "error";
  isEncrypted: boolean;
  errorMessage: string | null;
  onUnlock: (passphrase: string) => Promise<void>;
  onEnableEncryption: (passphrase: string) => Promise<void>;
  onDisableEncryption: () => Promise<void>;
  onClearData: () => Promise<void>;
}

export function StorageControls({
  storageStatus,
  isEncrypted,
  errorMessage,
  onUnlock,
  onEnableEncryption,
  onDisableEncryption,
  onClearData,
}: StorageControlsProps) {
  const [passphrase, setPassphrase] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleUnlock(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    try {
      await onUnlock(passphrase);
    } finally {
      setBusy(false);
    }
  }

  async function handleEnableEncryption(
    event: React.FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();
    if (!passphrase.trim()) return;
    setBusy(true);
    try {
      await onEnableEncryption(passphrase);
      setPassphrase("");
    } finally {
      setBusy(false);
    }
  }

  async function handleDisableEncryption() {
    setBusy(true);
    try {
      await onDisableEncryption();
    } finally {
      setBusy(false);
    }
  }

  async function handleClear() {
    setBusy(true);
    try {
      setPassphrase("");
      await onClearData();
    } finally {
      setBusy(false);
    }
  }

  if (storageStatus === "locked") {
    return (
      <Card tone="warning" className="space-y-4">
        <div>
          <h2 className="text-lg font-bold text-[var(--sm-ink)]">
            Unlock Local Data
          </h2>
          <p className="mt-1 text-sm text-[var(--sm-ink-muted)]">
            Your setup and plans are encrypted on this device. Enter your
            passphrase to restore them, or clear local data to start over.
          </p>
        </div>

        <form onSubmit={handleUnlock} className="flex flex-wrap gap-2.5">
          <input
            type="password"
            aria-label="Passphrase"
            value={passphrase}
            onChange={(e) => setPassphrase(e.target.value)}
            placeholder="Enter passphrase"
            className="sm-input min-w-0 flex-1 basis-56"
          />
          <Button type="submit" variant="primary" disabled={busy}>
            Unlock
          </Button>
          <Button
            type="button"
            variant="danger"
            disabled={busy}
            onClick={handleClear}
          >
            Clear My Data
          </Button>
        </form>

        {errorMessage && <Notice tone="error">{errorMessage}</Notice>}
      </Card>
    );
  }

  return (
    <Card padding="sm" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-sm text-[var(--sm-ink-muted)]">
          <span className="font-semibold text-[var(--sm-ink)]">
            Device Storage:{" "}
          </span>
          Saved automatically in IndexedDB on this browser.{" "}
          <span className="font-semibold text-[var(--sm-ink)]">
            {isEncrypted
              ? "Passphrase encryption enabled."
              : "Passphrase encryption is optional."}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isEncrypted && (
            <Button
              type="button"
              variant="secondary"
              compact
              disabled={busy}
              onClick={handleDisableEncryption}
            >
              Disable Encryption
            </Button>
          )}
          <Button
            type="button"
            variant="danger"
            compact
            disabled={busy}
            onClick={handleClear}
          >
            Clear My Data
          </Button>
        </div>
      </div>

      {!isEncrypted && (
        <form
          onSubmit={handleEnableEncryption}
          className="flex flex-wrap items-center gap-2.5 border-t border-[var(--sm-border)] pt-3"
        >
          <input
            type="password"
            aria-label="Optional encryption passphrase"
            value={passphrase}
            onChange={(e) => setPassphrase(e.target.value)}
            placeholder="Optional passphrase to encrypt local data"
            className="sm-input min-w-0 flex-1 basis-56 text-xs"
          />
          <Button
            type="submit"
            variant="secondary"
            compact
            disabled={busy || !passphrase.trim()}
          >
            Enable Optional Encryption
          </Button>
        </form>
      )}

      {errorMessage && <Notice tone="error">{errorMessage}</Notice>}
    </Card>
  );
}
