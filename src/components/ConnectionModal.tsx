"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import type { ConnectionInput, ConnectionMetadata } from "@/lib/types";

interface ConnectionModalProps {
  open: boolean;
  connection?: ConnectionMetadata;
  onClose: () => void;
  onSave: (input: ConnectionInput) => Promise<void>;
}

export function ConnectionModal({
  open,
  connection,
  onClose,
  onSave,
}: ConnectionModalProps) {
  const formRef = useRef<HTMLFormElement>(null);
  const [isSaving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | undefined>();

  useEffect(() => {
    if (!open || !formRef.current) {
      return;
    }

    const form = formRef.current;
    const nameInput = form.elements.namedItem("name");
    const baseUrlInput = form.elements.namedItem("baseUrl");
    const bearerTokenInput = form.elements.namedItem("bearerToken");

    if (!(nameInput instanceof HTMLInputElement)) {
      return;
    }
    if (!(baseUrlInput instanceof HTMLInputElement)) {
      return;
    }
    if (!(bearerTokenInput instanceof HTMLInputElement)) {
      return;
    }

    nameInput.value = connection?.name ?? "";
    baseUrlInput.value = connection?.baseUrl ?? "";
    bearerTokenInput.value = "";
    setSubmitError(undefined);
  }, [connection, open]);

  if (!open) {
    return null;
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setSubmitError(undefined);

    try {
      const formData = new FormData(event.currentTarget);
      const name = String(formData.get("name") ?? "");
      const baseUrl = String(formData.get("baseUrl") ?? "");
      const bearerToken = String(formData.get("bearerToken") ?? "").trim();

      await onSave({
        id: connection?.id,
        name,
        baseUrl,
        authMode: bearerToken.trim() || connection?.hasToken ? "bearer" : "none",
        bearerToken: bearerToken.trim() || undefined,
      });
      onClose();
    } catch (cause) {
      setSubmitError(
        cause instanceof Error ? cause.message : "Could not save connection",
      );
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
        <form className="space-y-4 p-5" onSubmit={submit} ref={formRef}>
          <label className="block">
            <span className="text-sm font-medium text-slate-700">Name</span>
            <input
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-900"
              name="name"
              required
            />
          </label>
          <label className="block">
            <span className="text-sm font-medium text-slate-700">Base URL</span>
            <input
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-900"
              name="baseUrl"
              placeholder="https://agent.example.com"
              required
            />
          </label>
          <label className="block">
            <span className="text-sm font-medium text-slate-700">Bearer token</span>
            <input
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-900"
              name="bearerToken"
              placeholder={connection?.hasToken ? "Encrypted token saved" : ""}
              type="password"
            />
          </label>
          {submitError ? (
            <p className="text-sm text-rose-700" role="alert">
              {submitError}
            </p>
          ) : null}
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
