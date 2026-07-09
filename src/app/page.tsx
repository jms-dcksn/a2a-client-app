import { Circle, PanelLeft, MessageSquareText, Settings2 } from "lucide-react";

export default function Home() {
  return (
    <main className="min-h-screen">
      <div className="mx-auto flex min-h-screen w-full max-w-7xl flex-col px-4 py-4">
        <header className="flex items-center justify-between border-b border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-cyan-300">
              <Circle className="h-4 w-4" />
            </span>
            <div>
              <div className="text-sm font-medium text-slate-100">A2A Client</div>
              <div className="text-xs text-slate-400">Remote agent workspace</div>
            </div>
          </div>
          <button
            type="button"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-200"
          >
            <Settings2 className="h-4 w-4" />
            Settings
          </button>
        </header>

        <section className="grid flex-1 gap-4 py-4 lg:grid-cols-[240px_1fr_320px]">
          <aside className="rounded-xl border border-slate-800 bg-slate-900/80 p-4">
            <div className="mb-4 flex items-center gap-2 text-sm font-medium text-slate-200">
              <PanelLeft className="h-4 w-4" />
              Connections
            </div>
            <div className="space-y-2 text-sm text-slate-400">
              <div className="rounded-lg border border-slate-800 bg-slate-950 px-3 py-2">
                Default agent
              </div>
              <div className="rounded-lg border border-slate-800 px-3 py-2">
                Add connection
              </div>
            </div>
          </aside>

          <section className="rounded-xl border border-slate-800 bg-slate-900/80 p-4">
            <div className="mb-4 flex items-center gap-2 text-sm font-medium text-slate-200">
              <MessageSquareText className="h-4 w-4" />
              Chat
            </div>
            <div className="flex min-h-[320px] flex-col justify-end gap-3 rounded-lg border border-slate-800 bg-slate-950 p-4">
              <div className="max-w-[85%] rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-sm text-slate-200">
                Ready for agent discovery and chat.
              </div>
              <div className="rounded-lg border border-dashed border-slate-700 px-3 py-3 text-sm text-slate-500">
                Composer will live here.
              </div>
            </div>
          </section>

          <aside className="rounded-xl border border-slate-800 bg-slate-900/80 p-4">
            <div className="mb-4 text-sm font-medium text-slate-200">Agent card</div>
            <div className="space-y-3 text-sm text-slate-400">
              <div className="rounded-lg border border-slate-800 bg-slate-950 px-3 py-2">
                No agent selected
              </div>
              <div className="rounded-lg border border-slate-800 px-3 py-2">
                Card summary pending
              </div>
            </div>
          </aside>
        </section>
      </div>
    </main>
  );
}
