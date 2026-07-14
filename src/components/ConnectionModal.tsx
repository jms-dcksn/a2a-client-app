"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import type {
  AgentCardSummary,
  ConnectionInput,
  ConnectionMetadata,
} from "@/lib/types";

interface ConnectionModalProps {
  open: boolean;
  connection?: ConnectionMetadata;
  onClose: () => void;
  onSave: (input: ConnectionInput) => Promise<void>;
  onTest: (input: ConnectionInput) => Promise<AgentCardSummary>;
}

function readConnectionInput(
  form: HTMLFormElement,
  connection?: ConnectionMetadata,
): ConnectionInput {
  const formData = new FormData(form);
  const bearerToken = String(formData.get("bearerToken") ?? "").trim();
  const sendBearerTokenOnDiscovery =
    formData.get("sendBearerTokenOnDiscovery") === "on";
  return {
    id: connection?.id,
    name: String(formData.get("name") ?? ""),
    baseUrl: String(formData.get("baseUrl") ?? ""),
    authMode:
      bearerToken || connection?.hasToken || sendBearerTokenOnDiscovery
        ? "bearer"
        : "none",
    bearerToken: bearerToken || undefined,
    sendBearerTokenOnDiscovery,
  };
}

export function ConnectionModal({
  open,
  connection,
  onClose,
  onSave,
  onTest,
}: ConnectionModalProps) {
  const formRef = useRef<HTMLFormElement>(null);
  const [isSaving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | undefined>();
  const [isTesting, setTesting] = useState(false);
  const [sendBearerTokenOnDiscovery, setSendBearerTokenOnDiscovery] =
    useState(false);
  const [testResult, setTestResult] = useState<
    { tone: "success" | "error"; message: string } | undefined
  >();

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
    setSendBearerTokenOnDiscovery(
      connection?.sendBearerTokenOnDiscovery === true,
    );
    setSubmitError(undefined);
    setTestResult(undefined);
  }, [connection, open]);

  if (!open) {
    return null;
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setSubmitError(undefined);

    try {
      await onSave(readConnectionInput(event.currentTarget, connection));
      onClose();
    } catch (cause) {
      setSubmitError(
        cause instanceof Error ? cause.message : "Could not save connection",
      );
    } finally {
      setSaving(false);
    }
  }

  async function test(): Promise<void> {
    if (!formRef.current) {
      return;
    }

    setTesting(true);
    setTestResult(undefined);
    try {
      const card = await onTest(readConnectionInput(formRef.current, connection));
      setTestResult({ tone: "success", message: `Connected to ${card.name}` });
    } catch (cause) {
      setTestResult({
        tone: "error",
        message: cause instanceof Error ? cause.message : "Connection test failed",
      });
    } finally {
      setTesting(false);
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
          <label className="flex items-start gap-2 text-sm text-slate-700">
            <input
              checked={sendBearerTokenOnDiscovery}
              className="mt-0.5 h-4 w-4 rounded border-slate-300"
              name="sendBearerTokenOnDiscovery"
              onChange={(event) =>
                setSendBearerTokenOnDiscovery(event.currentTarget.checked)
              }
              type="checkbox"
            />
            <span>Send bearer token during Agent Card discovery</span>
          </label>
          {submitError ? (
            <p className="text-sm text-rose-700" role="alert">
              {submitError}
            </p>
          ) : null}
          <div className="space-y-2">
            <button
              className="rounded-md border border-slate-300 px-3 py-2 text-sm disabled:opacity-60"
              disabled={isSaving || isTesting}
              onClick={() => void test()}
              type="button"
            >
              {isTesting ? "Testing..." : "Test connection"}
            </button>
            <p className="text-xs text-slate-500">
              {sendBearerTokenOnDiscovery
                ? "Tests Agent Card discovery with the configured bearer token."
                : "Tests public Agent Card discovery. Bearer authentication is validated when you send a message."}
            </p>
            {testResult ? (
              <p
                className={testResult.tone === "success" ? "text-sm text-emerald-700" : "text-sm text-rose-700"}
                role={testResult.tone === "success" ? "status" : "alert"}
              >
                {testResult.message}
              </p>
            ) : null}
          </div>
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
              disabled={isSaving || isTesting}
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
