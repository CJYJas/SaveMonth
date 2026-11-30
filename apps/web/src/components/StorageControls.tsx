import { useState } from "react";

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
      <section className="rounded-lg border border-amber-300 bg-white p-5 shadow-xs">
        <h2 className="text-lg font-semibold text-slate-900">
          Unlock Local Data
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Your setup and plans are encrypted on this device. Enter your
          passphrase to restore them, or clear local data to start over.
        </p>

        <form onSubmit={handleUnlock} className="mt-4 flex flex-wrap gap-3">
          <input
            type="password"
            aria-label="Passphrase"
            value={passphrase}
            onChange={(e) => setPassphrase(e.target.value)}
            placeholder="Enter passphrase"
            className="min-w-60 flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
          />
          <button
            type="submit"
            disabled={busy}
            className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            Unlock
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleClear}
            className="rounded-md border border-red-300 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
          >
            Clear My Data
          </button>
        </form>

        {errorMessage && (
          <p className="mt-3 rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">
            {errorMessage}
          </p>
        )}
      </section>
    );
  }

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-sm text-slate-600">
          <span className="font-medium text-slate-900">Device Storage: </span>
          Saved automatically in IndexedDB on this browser.{" "}
          <span className="font-medium text-slate-800">
            {isEncrypted
              ? "Passphrase encryption enabled."
              : "Passphrase encryption is optional."}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isEncrypted && (
            <button
              type="button"
              disabled={busy}
              onClick={handleDisableEncryption}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Disable Encryption
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={handleClear}
            className="rounded-md border border-red-300 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
          >
            Clear My Data
          </button>
        </div>
      </div>

      {!isEncrypted && (
        <form
          onSubmit={handleEnableEncryption}
          className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3"
        >
          <input
            type="password"
            aria-label="Optional encryption passphrase"
            value={passphrase}
            onChange={(e) => setPassphrase(e.target.value)}
            placeholder="Optional passphrase to encrypt local data"
            className="min-w-60 flex-1 rounded-md border border-slate-300 px-3 py-1.5 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
          />
          <button
            type="submit"
            disabled={busy || !passphrase.trim()}
            className="rounded-md bg-slate-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700 disabled:opacity-50"
          >
            Enable Optional Encryption
          </button>
        </form>
      )}

      {errorMessage && (
        <p className="mt-3 rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">
          {errorMessage}
        </p>
      )}
    </section>
  );
}
