import { LogoutIcon, RibbonIcon, ShieldIcon } from "./Icons";

interface DemoDashboardProps {
  username: string;
  onLogout: () => void;
}

const demoMetrics = [
  { label: "Research model", value: "ResNet50-HQNN" },
  { label: "Classification subtypes", value: "8 subtypes" },
  { label: "Evaluation accuracy", value: "98.42%" },
];

export function DemoDashboard({ username, onLogout }: DemoDashboardProps) {
  return (
    <main className="min-h-screen bg-[#fdf6f8] text-[#36212b]">
      <header className="flex items-center justify-between border-b border-[#f4d7e1] bg-white px-5 py-4 sm:px-10">
        <div className="flex items-center gap-3">
          <RibbonIcon className="h-9 w-9 text-[#d84679]" />
          <div>
            <h1 className="font-display text-sm font-bold sm:text-base">Breast Cancer</h1>
            <p className="text-[9px] font-bold uppercase tracking-wider text-[#a67c8e]">Demo Mode</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="flex items-center gap-2 rounded-xl border border-[#f4d7e1] px-3 py-2 text-xs font-bold text-[#7b405a] transition hover:bg-[#faedf2]"
        >
          <LogoutIcon className="h-4 w-4" />
          Sign Out
        </button>
      </header>

      <div className="mx-auto max-w-5xl px-5 py-10 sm:px-10">
        <section className="rounded-3xl border border-amber-200 bg-amber-50 p-5 sm:p-7">
          <div className="flex items-start gap-3">
            <ShieldIcon className="mt-0.5 h-6 w-6 shrink-0 text-amber-700" />
            <div>
              <h2 className="font-display text-lg font-bold text-amber-950">You are in demo mode</h2>
              <p className="mt-1 text-sm leading-relaxed text-amber-900">
                Hello, {username}. This page does not authenticate users or read from or save anything to Supabase.
                Do not use this mode with patient data or for clinical decisions.
              </p>
            </div>
          </div>
        </section>

        <section className="mt-8">
          <p className="text-xs font-bold uppercase tracking-wider text-[#be3568]">System Preview</p>
          <h2 className="mt-1 font-display text-2xl font-bold tracking-tight sm:text-3xl">Histopathology Analysis Support System</h2>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#765967]">
            The following summary describes the research configuration only. No images, medical records,
            patients, or examination results are displayed in demo mode.
          </p>

          <div className="mt-6 grid gap-4 sm:grid-cols-3">
            {demoMetrics.map((metric) => (
              <article key={metric.label} className="rounded-2xl border border-[#f4d7e1] bg-white p-5 shadow-sm">
                <p className="text-xs font-semibold text-[#8b6978]">{metric.label}</p>
                <p className="mt-2 font-display text-xl font-bold text-[#6e2947]">{metric.value}</p>
              </article>
            ))}
          </div>

          <p className="mt-6 rounded-2xl bg-white p-4 text-xs leading-relaxed text-[#765967] ring-1 ring-[#f4d7e1]">
            The research values shown are static summaries, not analysis results for any specific patient.
            To use clinical features and saved data, sign in with a valid Supabase account.
          </p>
        </section>
      </div>
    </main>
  );
}
