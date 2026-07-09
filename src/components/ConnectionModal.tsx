"use client";

import { type FormEvent, useState } from "react";
import { X } from "lucide-react";
import type { ConnectionInput, ConnectionMetadata } from "@/lib/types";

interface ConnectionModalProps {
  open: boolean;
  connection?: ConnectionMetadata;
  onClose: () => void;
  onSave: (input: ConnectionInput) => Promise<void>;
}

function getInitialFormState(connection?: ConnectionMetadata) {
  return {
    name: connection?.name || "",
    baseUrl: connection?.baseUrl || "",
    bearerToken: "",
  };
}

export function ConnectionModal({
  open,
  connection,
  onClose,
  onSave,
}: ConnectionModalProps) {
  const [name, setName] = useState(() => getInitialFormState(connection).name);
  const [baseUrl, setBaseUrl] = useState(() => getInitialFormState(connection).baseUrl);
  const [bearerToken, setBearerToken] = useState(() => getInitialFormState(connection).bearerToken);
  const [isSaving, setSaving] = useState(false);

  if (!open) {
    return null;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);

    try {
      await onSave({
        id: connection?.id,
        name,
        baseUrl,
        authMode: bearerToken.trim() || connection?.hasToken ? "bearer" : "none",
        bearerToken: bearerToken.trim() || undefined,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/30 px-4">
      <div className="w-full max-w-lg rounded-lg border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <h2 className="text-base font-semibold text-slate-950">Agent connection</h2>
          <button
            className="rounded-md p-2 text-slate-500 hover:bg-slate-100"
            onClick={onClose}
            type="button"
          >
            <X className="h-4 w-4" aria-hidden="true" />
            <span className="sr-only">Close</span>
          </button>
        </div>
        <form className="space-y-4 p-5" onSubmit={submit}>
          <label className="block">
            <span className="text-sm font-medium text-slate-700">Name</span>
            <input
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-900"
              onChange={(event) => setName(event.target.value)}
              required
              value={name}
            />
          </label>
          <label className="block">
            <span className="text-sm font-medium text-slate-700">Base URL</span>
            <input
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-900"
              onChange={(event) => setBaseUrl(event.target.value)}
              placeholder="https://agent.example.com"
              required
              value={baseUrl}
            />
          </label>
          <label className="block">
            <span className="text-sm font-medium text-slate-700">Bearer token</span>
            <input
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-900"
              onChange={(event) => setBearerToken(event.target.value)}
              placeholder={connection?.hasToken ? "Token saved for this browser session" : ""}
              type="password"
              value={bearerToken}
            />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              className="rounded-md border border-slate-300 px-3 py-2 text-sm"
              onClick={onClose}
              type="button"
            >
              Cancel
            </button>
            <button
              className="rounded-md bg-slate-950 px-3 py-2 text-sm font-medium text-white disabled:opacity-60"
              disabled={isSaving}
              type="submit"
            >
              Save
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
