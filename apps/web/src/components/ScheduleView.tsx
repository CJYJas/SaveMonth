import type { MonthStatus, Schedule, YearMonth } from "@safemonth/core";
import { formatSenToRM } from "../format";

interface ScheduleViewProps {
  schedule: Schedule;
  probabilities?: Readonly<Record<YearMonth, number>> | null;
  simulating?: boolean;
}

const STATUS_STYLES: Readonly<Record<MonthStatus, string>> = {
  green: "bg-emerald-100 text-emerald-800 border-emerald-200",
  amber: "bg-amber-100 text-amber-800 border-amber-200",
  red: "bg-red-100 text-red-800 border-red-200",
};

function formatProbability(p: number | undefined): string {
  if (p === undefined) return "—";
  return `${Math.round(p * 100)}%`;
}

export function ScheduleView({
  schedule,
  probabilities,
  simulating = false,
}: ScheduleViewProps) {
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs">
      <div className="flex flex-wrap items-baseline justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            3. 12-Month Cash-Flow View
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            All figures computed deterministically in integer sen.{" "}
            {probabilities !== undefined &&
              "P(green) simulated in a Web Worker (10% expense volatility, N=5,000)."}
          </p>
        </div>

        <div className="flex gap-6 text-sm">
          <div>
            <span className="text-slate-500">Total Plan Commitments: </span>
            <span className="font-semibold text-slate-900">
              {formatSenToRM(schedule.totalCostSen)}
            </span>
          </div>
          <div>
            <span className="text-slate-500">12-Month Outflow: </span>
            <span className="font-semibold text-slate-900">
              {formatSenToRM(schedule.windowOutflowSen)}
            </span>
          </div>
        </div>
      </div>

      <div className="mt-4 overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
              <th className="py-2 pr-4">Month</th>
              <th className="py-2 pr-4">Outflow</th>
              <th className="py-2 pr-4">Net</th>
              <th className="py-2 pr-4">Status</th>
              <th className="py-2">P(green)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {schedule.months.map((m) => (
              <tr key={m.month}>
                <td className="py-2.5 pr-4 font-mono text-slate-900">
                  {m.month}
                </td>
                <td className="py-2.5 pr-4 text-slate-700">
                  {formatSenToRM(m.outflowSen)}
                </td>
                <td className="py-2.5 pr-4 font-medium text-slate-900">
                  {formatSenToRM(m.netSen)}
                </td>
                <td className="py-2.5 pr-4">
                  <span
                    className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${STATUS_STYLES[m.status]}`}
                  >
                    {m.status}
                  </span>
                </td>
                <td className="py-2.5 font-mono text-xs text-slate-700">
                  {simulating && !probabilities
                    ? "..."
                    : formatProbability(probabilities?.[m.month])}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
