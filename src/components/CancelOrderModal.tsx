import React, { useEffect, useState } from 'react';
import { AlertTriangle, X, XCircle } from 'lucide-react';
import {
  MAX_CANCELLATION_NOTE_LENGTH,
  ORDER_CANCELLATION_REASON_OPTIONS,
} from '../lib/orderCancellation';
import { formatDisplayTitle } from '../lib/listingValidation';
import { formatGhs } from '../lib/money';
import type { Order, OrderCancellationReason } from '../types/marketplace';

interface CancelOrderModalProps {
  order: Order | null;
  actorRole: 'buyer' | 'seller';
  submitting: boolean;
  error?: string;
  onClose: () => void;
  onConfirm: (payload: {
    order: Order;
    reason: OrderCancellationReason;
    note?: string;
  }) => Promise<void> | void;
}

const FOCUS_RING_CLASS =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-900';

export function CancelOrderModal({
  order,
  actorRole,
  submitting,
  error,
  onClose,
  onConfirm,
}: CancelOrderModalProps) {
  const [selectedReason, setSelectedReason] = useState<OrderCancellationReason | ''>('');
  const [note, setNote] = useState('');
  const [localError, setLocalError] = useState('');

  useEffect(() => {
    setSelectedReason('');
    setNote('');
    setLocalError('');
  }, [order?.id]);

  useEffect(() => {
    if (!order) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [order, submitting, onClose]);

  if (!order) return null;

  const isCompletedOrReserved =
    order.status === 'paid' || order.status === 'shipped' || order.status === 'completed';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedReason) {
      setLocalError('Please choose a cancellation reason before confirming.');
      return;
    }
    setLocalError('');
    await onConfirm({
      order,
      reason: selectedReason,
      note: note.trim() || undefined,
    });
  };

  const displayError = error || localError;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-zinc-950/55 p-0 sm:p-4"
      role="presentation"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="cancel-order-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg max-h-[92dvh] overflow-y-auto bg-[#FAF9F6] border border-stone-300 rounded-t-2xl sm:rounded-2xl shadow-xl p-5 sm:p-6 space-y-5"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <h2
              id="cancel-order-modal-title"
              className="text-lg font-bold tracking-tight text-zinc-950"
            >
              Cancel Order
            </h2>
            <p className="text-xs text-zinc-700 truncate">
              {formatDisplayTitle(order.listingTitle, 'Campus Item')} ·{' '}
              <span className="font-mono font-semibold text-zinc-900">
                {formatGhs(order.amountPesewas)}
              </span>
            </p>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close cancel order dialog"
            className={`inline-flex items-center justify-center min-w-[40px] min-h-[40px] rounded-lg text-zinc-600 hover:text-zinc-950 hover:bg-stone-200 transition-colors disabled:opacity-50 ${FOCUS_RING_CLASS}`}
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex items-start gap-2.5 bg-amber-50 border border-amber-300 rounded-xl p-3.5 text-xs text-amber-950">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-800" aria-hidden="true" />
          <p className="leading-relaxed">
            {isCompletedOrReserved
              ? 'Cancelling this order marks it cancelled, shares your reason with the ' +
                (actorRole === 'buyer' ? 'seller' : 'buyer') +
                ', and automatically restores the listing back to active availability on Campus Market.'
              : 'Your cancellation reason will be visible on the order record so the ' +
                (actorRole === 'buyer' ? 'seller' : 'buyer') +
                ' knows what happened.'}
          </p>
        </div>

        {displayError && (
          <p
            role="alert"
            className="text-xs sm:text-sm text-red-900 bg-red-50 border border-red-300 rounded-lg px-3.5 py-2.5"
          >
            {displayError}
          </p>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <fieldset className="space-y-2.5">
            <legend className="text-xs font-semibold text-zinc-900">
              Why are you cancelling this order? <span className="text-red-700">*</span>
            </legend>

            <div className="space-y-2">
              {ORDER_CANCELLATION_REASON_OPTIONS.map((option) => {
                const isSelected = selectedReason === option.value;
                return (
                  <label
                    key={option.value}
                    className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-white border-emerald-900 ring-1 ring-emerald-900'
                        : 'bg-white border-stone-300 hover:border-stone-400'
                    }`}
                  >
                    <input
                      type="radio"
                      name="cancellationReason"
                      value={option.value}
                      checked={isSelected}
                      disabled={submitting}
                      onChange={() => {
                        setSelectedReason(option.value);
                        setLocalError('');
                      }}
                      className="mt-0.5 h-4 w-4 text-emerald-900 border-stone-400 focus:ring-emerald-900"
                    />
                    <div className="space-y-0.5 min-w-0">
                      <span className="block text-xs sm:text-sm font-semibold text-zinc-950">
                        {option.label}
                      </span>
                      <span className="block text-[11px] text-zinc-600 leading-snug">
                        {option.description}
                      </span>
                    </div>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="cancellation-note-input"
                className="text-xs font-semibold text-zinc-900"
              >
                Additional note (optional)
              </label>
              <span className="text-[11px] font-mono text-zinc-500 tabular-nums">
                {note.length}/{MAX_CANCELLATION_NOTE_LENGTH}
              </span>
            </div>
            <textarea
              id="cancellation-note-input"
              rows={3}
              maxLength={MAX_CANCELLATION_NOTE_LENGTH}
              disabled={submitting}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Changed my mind after inspecting, or agreed to buy a different item on campus"
              className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-900/20 focus:border-emerald-900 resize-y"
            />
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className={`inline-flex items-center justify-center min-h-[44px] px-4 py-2 text-xs sm:text-sm font-medium text-zinc-900 bg-stone-200 hover:bg-stone-300 rounded-lg transition-colors disabled:opacity-50 ${FOCUS_RING_CLASS}`}
            >
              Keep Order
            </button>
            <button
              type="submit"
              disabled={submitting || !selectedReason}
              className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-red-800 hover:bg-red-900 rounded-lg transition-colors disabled:opacity-50 ${FOCUS_RING_CLASS}`}
            >
              <XCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              {submitting ? 'Cancelling Order...' : 'Confirm Cancellation'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
