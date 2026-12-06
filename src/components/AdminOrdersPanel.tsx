import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, Receipt, Search, ShieldCheck, XCircle } from 'lucide-react';
import { ORDER_STATUS_META } from '../lib/dashboardSummary';
import { PAYMENT_METHOD_LABELS } from '../lib/localPayments';
import { formatDisplayTitle } from '../lib/listingValidation';
import { formatGhs } from '../lib/money';
import {
  formatCancellationActorRole,
  getCancellationReasonLabel,
  ORDER_CANCELLATION_REASON_OPTIONS,
} from '../lib/orderCancellation';
import { CancellationSummaryCard } from './CancellationSummaryCard';
import type { Order, OrderCancellationReason } from '../types/marketplace';

interface AdminOrdersPanelProps {
  orders: readonly Order[];
  loading: boolean;
  error: string;
}

type AdminOrderFilter = 'all' | 'cancelled' | 'active' | 'completed';

const FOCUS_RING_CLASS =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-900';

function formatDateTime(date: Date | null): string {
  if (!date) return 'Just now';
  return date.toLocaleString('en-GH', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function AdminOrdersPanel({ orders, loading, error }: AdminOrdersPanelProps) {
  const [statusFilter, setStatusFilter] = useState<AdminOrderFilter>('all');
  const [reasonFilter, setReasonFilter] = useState<OrderCancellationReason | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const stats = useMemo(() => {
    const cancelledCount = orders.filter((o) => o.status === 'cancelled').length;
    const activeCount = orders.filter(
      (o) =>
        o.status === 'pending_payment' ||
        o.status === 'payment_submitted' ||
        o.status === 'paid' ||
        o.status === 'shipped'
    ).length;
    const completedCount = orders.filter((o) => o.status === 'completed').length;
    const cancellationRate =
      orders.length > 0 ? Math.round((cancelledCount / orders.length) * 100) : 0;

    return {
      totalCount: orders.length,
      cancelledCount,
      activeCount,
      completedCount,
      cancellationRate,
    };
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const normalizedSearch = searchQuery.trim().toLowerCase();

    return orders.filter((order) => {
      if (statusFilter === 'cancelled' && order.status !== 'cancelled') return false;
      if (statusFilter === 'completed' && order.status !== 'completed') return false;
      if (
        statusFilter === 'active' &&
        order.status !== 'pending_payment' &&
        order.status !== 'payment_submitted' &&
        order.status !== 'paid' &&
        order.status !== 'shipped'
      ) {
        return false;
      }

      if (reasonFilter !== 'all') {
        if (order.status !== 'cancelled' || order.cancellationReason !== reasonFilter) {
          return false;
        }
      }

      if (normalizedSearch) {
        const haystack = [
          order.id,
          order.listingTitle,
          order.paystackReference,
          order.transactionId,
          order.cancellationNote,
          getCancellationReasonLabel(order.cancellationReason),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(normalizedSearch)) return false;
      }

      return true;
    });
  }, [orders, statusFilter, reasonFilter, searchQuery]);

  return (
    <div className="space-y-6">
      <div className="bg-white border border-stone-200 rounded-xl p-4 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="space-y-0.5">
            <h2 className="text-base sm:text-lg font-semibold tracking-tight text-zinc-950 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-900 shrink-0" aria-hidden="true" />
              <span>Admin Orders &amp; Cancellations Oversight</span>
            </h2>
            <p className="text-xs text-zinc-600">
              Monitor marketplace orders, inspect buyer/seller cancellation notes, and track
              cancellation patterns across payment methods.
            </p>
          </div>
        </div>

        <dl className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-[#FAF9F6] border border-stone-200 rounded-xl p-3.5 space-y-1">
            <dt className="text-xs font-semibold text-zinc-700">Total Orders</dt>
            <dd className="font-mono text-2xl font-bold text-zinc-950 tabular-nums">
              {stats.totalCount}
            </dd>
          </div>
          <div className="bg-[#FAF9F6] border border-stone-200 rounded-xl p-3.5 space-y-1">
            <dt className="text-xs font-semibold text-zinc-700">Cancelled Orders</dt>
            <dd className="font-mono text-2xl font-bold text-red-900 tabular-nums">
              {stats.cancelledCount}
            </dd>
            <p className="text-[11px] text-zinc-600 tabular-nums">
              {stats.cancellationRate}% of all tracked orders
            </p>
          </div>
          <div className="bg-[#FAF9F6] border border-stone-200 rounded-xl p-3.5 space-y-1">
            <dt className="text-xs font-semibold text-zinc-700">Active Orders</dt>
            <dd className="font-mono text-2xl font-bold text-zinc-950 tabular-nums">
              {stats.activeCount}
            </dd>
          </div>
          <div className="bg-[#FAF9F6] border border-stone-200 rounded-xl p-3.5 space-y-1">
            <dt className="text-xs font-semibold text-zinc-700">Completed Orders</dt>
            <dd className="font-mono text-2xl font-bold text-emerald-950 tabular-nums">
              {stats.completedCount}
            </dd>
          </div>
        </dl>
      </div>

      <CancellationSummaryCard
        orders={orders}
        title="Platform Cancellation Breakdown"
        subtitle="Counts by standardized cancellation reason across all marketplace orders."
        emptyMessage="No orders have been cancelled on Campus Market yet."
      />

      <section
        aria-labelledby="admin-orders-list-heading"
        className="bg-white border border-stone-200 rounded-xl p-4 sm:p-6 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3
              id="admin-orders-list-heading"
              className="text-base font-semibold tracking-tight text-zinc-950"
            >
              All Orders &amp; Cancellation Audit Log
            </h3>
            <p className="text-xs text-zinc-600 tabular-nums">
              Showing {filteredOrders.length} of {orders.length}{' '}
              {orders.length === 1 ? 'order' : 'orders'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:w-56">
              <Search
                className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search item, ID, reason..."
                aria-label="Search admin orders by listing, order ID, or cancellation note"
                className="w-full min-h-[40px] pl-8 pr-3 py-1.5 text-xs bg-[#FAF9F6] border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-900/20 focus:border-emerald-900"
              />
            </div>

            <select
              value={reasonFilter}
              onChange={(e) => {
                const next = e.target.value as OrderCancellationReason | 'all';
                setReasonFilter(next);
                if (next !== 'all') setStatusFilter('cancelled');
              }}
              aria-label="Filter by cancellation reason"
              className="min-h-[40px] px-3 py-1.5 text-xs bg-[#FAF9F6] border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-900/20 focus:border-emerald-900"
            >
              <option value="all">All Cancellation Reasons</option>
              {ORDER_CANCELLATION_REASON_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div
          role="group"
          aria-label="Filter admin orders by status"
          className="flex items-center gap-1.5 overflow-x-auto pb-1"
        >
          {(
            [
              { value: 'all', label: `All (${orders.length})` },
              { value: 'cancelled', label: `Cancelled (${stats.cancelledCount})` },
              { value: 'active', label: `Active (${stats.activeCount})` },
              { value: 'completed', label: `Completed (${stats.completedCount})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.value}
              type="button"
              aria-pressed={statusFilter === tab.value}
              onClick={() => {
                setStatusFilter(tab.value);
                if (tab.value !== 'cancelled' && tab.value !== 'all') {
                  setReasonFilter('all');
                }
              }}
              className={`min-h-[38px] px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors ${FOCUS_RING_CLASS} ${
                statusFilter === tab.value
                  ? 'bg-emerald-900 text-white'
                  : 'bg-stone-100 text-zinc-800 hover:bg-stone-200 border border-stone-300'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {error && (
          <p
            role="alert"
            className="text-sm text-red-900 bg-red-50 border border-red-300 rounded-lg px-4 py-3"
          >
            {error}
          </p>
        )}

        {loading ? (
          <div className="space-y-3" aria-label="Loading marketplace orders">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-24 bg-stone-100 rounded-lg animate-pulse" />
            ))}
          </div>
        ) : filteredOrders.length === 0 ? (
          <p className="text-xs sm:text-sm text-zinc-600 bg-[#FAF9F6] border border-stone-200 rounded-lg p-5 text-center">
            No marketplace orders match the current filter.
          </p>
        ) : (
          <div className="divide-y divide-stone-200 border-t border-stone-200">
            {filteredOrders.map((order) => {
              const statusMeta = ORDER_STATUS_META[order.status];
              return (
                <article
                  key={order.id}
                  className="py-4 flex flex-col gap-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 text-[11px] font-semibold rounded border whitespace-nowrap ${statusMeta.badgeClass}`}
                        >
                          {statusMeta.label}
                        </span>
                        <span className="text-zinc-600">
                          {PAYMENT_METHOD_LABELS[order.paymentMethod]}
                        </span>
                        <span aria-hidden="true" className="text-zinc-400">
                          ·
                        </span>
                        <span className="font-mono text-zinc-600 truncate max-w-[200px]">
                          {order.id}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <Link
                          to={`/listings/${order.listingId}`}
                          className={`inline-flex items-center gap-1 text-sm sm:text-base font-semibold text-zinc-950 hover:text-emerald-900 rounded ${FOCUS_RING_CLASS}`}
                        >
                          {formatDisplayTitle(order.listingTitle, 'Campus Item')}
                          <ExternalLink className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
                        </Link>
                        <span className="font-mono text-sm font-semibold text-zinc-950 tabular-nums">
                          {formatGhs(order.amountPesewas)}
                        </span>
                      </div>
                    </div>

                    <Link
                      to={`/orders/${order.id}`}
                      className={`inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 py-1.5 text-xs font-medium text-zinc-900 bg-stone-100 hover:bg-stone-200 border border-stone-300 rounded-lg transition-colors whitespace-nowrap self-start sm:self-center ${FOCUS_RING_CLASS}`}
                    >
                      <Receipt className="w-3.5 h-3.5" aria-hidden="true" />
                      View Order
                    </Link>
                  </div>

                  {order.status === 'cancelled' && (
                    <div className="bg-red-50/70 border border-red-200 rounded-lg p-3 space-y-1 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-red-950">
                          <XCircle className="w-3.5 h-3.5 text-red-800 shrink-0" aria-hidden="true" />
                          <span>Reason: {getCancellationReasonLabel(order.cancellationReason)}</span>
                        </span>
                        <span className="text-red-900/80 tabular-nums">
                          Cancelled by {formatCancellationActorRole(order)} ·{' '}
                          {formatDateTime(order.cancelledAt)}
                        </span>
                      </div>
                      {order.cancellationNote && (
                        <p className="text-zinc-800">
                          Note: &ldquo;{order.cancellationNote}&rdquo;
                        </p>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
