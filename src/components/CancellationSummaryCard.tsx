import { BarChart2 } from 'lucide-react';
import { summarizeOrderCancellations } from '../lib/orderCancellation';
import type { Order } from '../types/marketplace';

interface CancellationSummaryCardProps {
  orders: readonly Order[];
  title?: string;
  subtitle?: string;
  emptyMessage?: string;
}

export function CancellationSummaryCard({
  orders,
  title = 'Cancellation Reasons Breakdown',
  subtitle = 'Counts by standardized reason across cancelled orders.',
  emptyMessage = 'No cancelled orders recorded yet.',
}: CancellationSummaryCardProps) {
  const summary = summarizeOrderCancellations(orders);

  return (
    <section
      aria-labelledby="cancellation-summary-heading"
      className="bg-white border border-stone-200 rounded-xl p-4 sm:p-6 space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="space-y-0.5 min-w-0">
          <h2
            id="cancellation-summary-heading"
            className="text-base font-semibold tracking-tight text-zinc-950 flex items-center gap-2"
          >
            <BarChart2 className="w-4 h-4 text-zinc-700 shrink-0" aria-hidden="true" />
            <span>{title}</span>
          </h2>
          <p className="text-xs text-zinc-600">{subtitle}</p>
        </div>

        <span className="inline-flex items-center self-start sm:self-auto px-2.5 py-1 text-xs font-semibold text-zinc-900 bg-stone-100 border border-stone-300 rounded-lg tabular-nums whitespace-nowrap">
          {summary.totalCancelledCount}{' '}
          {summary.totalCancelledCount === 1 ? 'cancelled order' : 'cancelled orders'}
        </span>
      </div>

      {summary.totalCancelledCount === 0 ? (
        <p className="text-xs sm:text-sm text-zinc-600 bg-[#FAF9F6] border border-stone-200 rounded-lg px-4 py-3">
          {emptyMessage}
        </p>
      ) : (
        <div className="space-y-3 border-t border-stone-200 pt-4">
          <ul className="space-y-2.5">
            {summary.breakdown.map((entry) => (
              <li key={entry.reason} className="space-y-1">
                <div className="flex items-center justify-between gap-3 text-xs">
                  <span className="font-medium text-zinc-900 min-w-0 truncate">
                    {entry.label}
                  </span>
                  <span className="font-mono text-zinc-700 tabular-nums shrink-0">
                    {entry.count} ({entry.percentage}%)
                  </span>
                </div>
                <svg
                  className="w-full h-2 rounded-full overflow-hidden bg-stone-100 block"
                  aria-hidden="true"
                >
                  <rect
                    x="0"
                    y="0"
                    height="8"
                    width={`${entry.percentage}%`}
                    rx="4"
                    className={entry.count > 0 ? 'fill-zinc-700' : 'fill-transparent'}
                  />
                </svg>
              </li>
            ))}
          </ul>

          {summary.unspecifiedCount > 0 && (
            <p className="text-[11px] text-zinc-600 pt-1 tabular-nums">
              Legacy / unspecified cancellations: {summary.unspecifiedCount}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
