"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { RemoteAgentResponse } from "@/lib/agent/types";

export function RemoteAgentResponseCard({
  response,
}: {
  response: RemoteAgentResponse;
}) {
  return (
    <article
      aria-label={`Response from ${response.agentName}`}
      className={`rounded-lg border bg-white px-4 py-3 text-sm text-slate-900 ${
        response.state === "failed" ? "border-rose-200" : "border-violet-200"
      }`}
    >
      <header className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
        <span className="text-xs font-semibold text-violet-900">{response.agentName}</span>
        <span className="text-[10px] font-medium uppercase tracking-wide text-slate-500">
          Remote agent
        </span>
      </header>
      {response.state === "failed" ? (
        <p className="mb-2 text-xs font-medium text-rose-700">Partial response</p>
      ) : null}
      <div className="min-w-0 space-y-3 leading-6">
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          components={{
            a: ({ children, href }) => (
              <a
                className="break-words text-violet-700 underline underline-offset-2"
                href={href}
                rel="noopener noreferrer"
                target="_blank"
              >
                {children}
              </a>
            ),
            blockquote: ({ children }) => (
              <blockquote
                className="border-l-4 border-violet-200 pl-3 text-slate-600"
              >
                {children}
              </blockquote>
            ),
            code: ({ children, className }) => (
              <code
                className={`${className || ""} font-mono text-[0.9em] ${
                  className?.startsWith("language-")
                    ? "bg-transparent p-0 text-inherit"
                    : "rounded bg-slate-100 px-1 py-0.5 text-slate-900"
                }`}
              >
                {children}
              </code>
            ),
            h1: ({ children }) => (
              <h1 className="text-lg font-semibold text-slate-950">{children}</h1>
            ),
            h2: ({ children }) => (
              <h2 className="text-base font-semibold text-slate-950">{children}</h2>
            ),
            h3: ({ children }) => (
              <h3 className="text-sm font-semibold text-slate-950">{children}</h3>
            ),
            ol: ({ children }) => (
              <ol className="list-decimal space-y-1 pl-5">{children}</ol>
            ),
            pre: ({ children }) => (
              <pre
                className="max-w-full overflow-x-auto rounded-md bg-slate-950 p-3 text-xs leading-5 text-slate-100"
              >
                {children}
              </pre>
            ),
            table: ({ children }) => (
              <div className="max-w-full overflow-x-auto">
                <table className="min-w-full border-collapse text-left text-xs">
                  {children}
                </table>
              </div>
            ),
            td: ({ children }) => (
              <td className="border border-slate-200 px-2 py-1.5">{children}</td>
            ),
            th: ({ children }) => (
              <th className="border border-slate-200 bg-slate-50 px-2 py-1.5 font-semibold">
                {children}
              </th>
            ),
            ul: ({ children }) => (
              <ul className="list-disc space-y-1 pl-5">{children}</ul>
            ),
          }}
        >
          {response.text}
        </ReactMarkdown>
      </div>
    </article>
  );
}
