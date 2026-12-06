// @vitest-environment jsdom
import React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AdminOrdersPanel } from '../../components/AdminOrdersPanel';
import { CancelOrderModal } from '../../components/CancelOrderModal';
import { CancellationSummaryCard } from '../../components/CancellationSummaryCard';
import { SellerDashboard } from '../../components/SellerDashboard';
import { parseDashboardTab } from '../dashboardSummary';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({
    user: null,
    profile: null,
    loading: false,
    isVerified: true,
    refreshProfile: async () => {},
  }),
}));
import {
  applyOrderCancellation,
  canBuyerCancelOrder,
  canSellerCancelOrder,
  getCancellationReasonLabel,
  isAdminUser,
  ORDER_CANCELLATION_REASON_OPTIONS,
  resolveCancelledListingStatus,
  summarizeOrderCancellations,
  validateCancellationInput,
} from '../orderCancellation';
import type { Order, PaymentMethod } from '../../types/marketplace';

function makeOrder(overrides: Partial<Order> = {}): Order {
  const createdAt = overrides.createdAt ?? new Date('2026-11-22T10:00:00.000Z');
  return {
    id: 'ord-cancel-1',
    listingId: 'lst-cancel-1',
    listingTitle: 'TI-84 Plus Calculator',
    buyerId: 'buyer-1',
    sellerId: 'seller-1',
    currency: 'GHS',
    amountPesewas: 25000,
    commissionBps: 500,
    commissionPesewas: 1250,
    sellerAmountPesewas: 23750,
    paystackReference: 'CM-LOC-TEST01',
    paymentMethod: 'pay_on_meetup',
    paymentStatus: 'pay_on_meetup',
    receiptStatus: 'none',
    handoverPinSet: true,
    receiptSubmittedAt: null,
    buyerFlaggedPaidAt: null,
    status: 'pending_payment',
    released: false,
    createdAt,
    updatedAt: createdAt,
    paidAt: null,
    shippedAt: null,
    completedAt: null,
    releasedAt: null,
    cancelledAt: null,
    ...overrides,
  };
}

let mountedContainer: HTMLDivElement | null = null;
let mountedRoot: Root | null = null;

async function renderIntoDom(element: React.ReactElement): Promise<HTMLDivElement> {
  mountedContainer = document.createElement('div');
  document.body.appendChild(mountedContainer);
  mountedRoot = createRoot(mountedContainer);
  await act(async () => {
    mountedRoot!.render(element);
  });
  return mountedContainer;
}

afterEach(async () => {
  if (mountedRoot) {
    await act(async () => {
      mountedRoot!.unmount();
    });
  }
  mountedRoot = null;
  if (mountedContainer && mountedContainer.parentNode) {
    mountedContainer.parentNode.removeChild(mountedContainer);
  }
  mountedContainer = null;
});

describe('Order Cancellation Flow, Listing Restoration, & Seller/Admin Breakdowns', () => {
  describe('Standardized cancellation reasons & validation', () => {
    it('exposes the 5 standardized cancellation reasons and validates/sanitizes optional notes', () => {
      expect(ORDER_CANCELLATION_REASON_OPTIONS.map((o) => o.value)).toEqual([
        'change_of_taste',
        'not_satisfied_details',
        'agreed_different_terms',
        'found_other_option',
        'other',
      ]);

      expect(validateCancellationInput({ reason: 'invalid_reason' }).valid).toBe(false);
      expect(validateCancellationInput({ reason: undefined }).valid).toBe(false);

      const clean = validateCancellationInput({
        reason: 'change_of_taste',
        note: '  <b>No longer needed</b> after class update  ',
      });
      expect(clean.valid).toBe(true);
      expect(clean.data).toEqual({
        reason: 'change_of_taste',
        note: 'No longer needed after class update',
      });

      const emptyNote = validateCancellationInput({
        reason: 'other',
        note: '    ',
      });
      expect(emptyNote.valid).toBe(true);
      expect(emptyNote.data).toEqual({ reason: 'other' });
    });

    it('allows buyers to cancel across all active and post-handover stages regardless of payment method', () => {
      const stages = ['pending_payment', 'payment_submitted', 'paid', 'shipped', 'completed'] as const;
      const methods: PaymentMethod[] = [
        'pay_on_meetup',
        'momo_prepayment',
        'paystack',
        'manual_transfer',
      ];

      for (const status of stages) {
        for (const paymentMethod of methods) {
          const order = makeOrder({ status, paymentMethod });
          expect(canBuyerCancelOrder(order, 'buyer-1')).toBe(true);
          expect(canBuyerCancelOrder(order, 'outsider-1')).toBe(false);
        }
      }

      expect(canBuyerCancelOrder(makeOrder({ status: 'cancelled' }), 'buyer-1')).toBe(false);
      expect(canBuyerCancelOrder(makeOrder({ status: 'refunded' }), 'buyer-1')).toBe(false);
      expect(canBuyerCancelOrder(makeOrder({ status: 'disputed' }), 'buyer-1')).toBe(false);

      expect(canSellerCancelOrder(makeOrder({ status: 'paid' }), 'seller-1')).toBe(true);
      expect(canSellerCancelOrder(makeOrder({ status: 'completed' }), 'seller-1')).toBe(false);
    });

    it('applies cancellation metadata cleanly, revokes released flag, and restores reserved/sold listings to active', () => {
      const completedAt = new Date('2026-11-22T12:00:00.000Z');
      const cancelledAt = new Date('2026-11-22T14:00:00.000Z');
      const completedOrder = makeOrder({
        status: 'completed',
        released: true,
        paymentMethod: 'momo_prepayment',
        paymentStatus: 'verified',
        completedAt,
        releasedAt: completedAt,
      });

      const cancelled = applyOrderCancellation(
        completedOrder,
        {
          actorUid: 'buyer-1',
          reason: 'not_satisfied_details',
          note: 'Screen had scratches not visible in the listing photos.',
        },
        cancelledAt
      );

      expect(cancelled.status).toBe('cancelled');
      expect(cancelled.released).toBe(false);
      expect(cancelled.cancellationReason).toBe('not_satisfied_details');
      expect(cancelled.cancellationNote).toBe('Screen had scratches not visible in the listing photos.');
      expect(cancelled.cancelledBy).toBe('buyer-1');
      expect(cancelled.cancelledAt).toEqual(cancelledAt);

      expect(resolveCancelledListingStatus('reserved')).toBe('active');
      expect(resolveCancelledListingStatus('sold')).toBe('active');
      expect(resolveCancelledListingStatus('active')).toBeNull();
      expect(resolveCancelledListingStatus('removed')).toBeNull();
    });
  });

  describe('Aggregation & Admin access helpers', () => {
    it('computes exact cancellation breakdown counts and percentages across standardized reasons', () => {
      const orders: Order[] = [
        makeOrder({ id: 'c1', status: 'cancelled', cancellationReason: 'change_of_taste' }),
        makeOrder({ id: 'c2', status: 'cancelled', cancellationReason: 'change_of_taste' }),
        makeOrder({ id: 'c3', status: 'cancelled', cancellationReason: 'not_satisfied_details' }),
        makeOrder({ id: 'c4', status: 'cancelled', cancellationReason: 'found_other_option' }),
        makeOrder({ id: 'c5', status: 'cancelled' }), // legacy unspecified
        makeOrder({ id: 'active-1', status: 'paid' }),
      ];

      const summary = summarizeOrderCancellations(orders);
      expect(summary.totalCancelledCount).toBe(5);
      expect(summary.unspecifiedCount).toBe(1);
      expect(summary.breakdown.find((r) => r.reason === 'change_of_taste')).toEqual({
        reason: 'change_of_taste',
        label: 'Change of taste / no longer needed',
        count: 2,
        percentage: 40,
      });
      expect(summary.breakdown.find((r) => r.reason === 'not_satisfied_details')?.count).toBe(1);
      expect(summary.breakdown.find((r) => r.reason === 'agreed_different_terms')?.count).toBe(0);
      expect(summary.breakdown.find((r) => r.reason === 'found_other_option')?.count).toBe(1);
    });

    it('gates admin dashboard tab strictly to verified admin profiles or bootstrap email', () => {
      expect(isAdminUser(null, 'student@st.ug.edu.gh')).toBe(false);
      expect(isAdminUser(null, 'abrahamderry30@gmail.com')).toBe(true);
      expect(
        isAdminUser(
          {
            role: 'admin',
          },
          'moderator@campusmarket.gh'
        )
      ).toBe(true);

      expect(parseDashboardTab('admin')).toBe('buyer');
      expect(parseDashboardTab('admin', { isAdmin: false })).toBe('buyer');
      expect(parseDashboardTab('admin', { isAdmin: true })).toBe('admin');
    });
  });

  describe('UI rendering for Buyer Modal, Seller Breakdown, and Admin Oversight', () => {
    it('requires selecting a standardized cancellation reason in CancelOrderModal and submits structured payload', async () => {
      const onConfirm = vi.fn();
      const onClose = vi.fn();
      const order = makeOrder({
        id: 'ord-modal-1',
        status: 'paid',
        paymentMethod: 'momo_prepayment',
      });

      const container = await renderIntoDom(
        <CancelOrderModal
          order={order}
          actorRole="buyer"
          submitting={false}
          onClose={onClose}
          onConfirm={onConfirm}
        />
      );

      const confirmBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Confirm Cancellation')
      ) as HTMLButtonElement;
      expect(confirmBtn).toBeDefined();
      expect(confirmBtn.disabled).toBe(true);

      const tasteRadio = container.querySelector(
        'input[type="radio"][value="change_of_taste"]'
      ) as HTMLInputElement;
      expect(tasteRadio).not.toBeNull();

      await act(async () => {
        tasteRadio.click();
      });

      expect(confirmBtn.disabled).toBe(false);

      const noteBox = container.querySelector('#cancellation-note-input') as HTMLTextAreaElement;
      const nativeSetter = Object.getOwnPropertyDescriptor(
        HTMLTextAreaElement.prototype,
        'value'
      )?.set;
      await act(async () => {
        nativeSetter?.call(noteBox, 'Found a textbook bundle from a roommate');
        noteBox.dispatchEvent(new Event('input', { bubbles: true }));
      });

      const form = container.querySelector('form') as HTMLFormElement;
      await act(async () => {
        form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      });

      expect(onConfirm).toHaveBeenCalledTimes(1);
      expect(onConfirm).toHaveBeenCalledWith({
        order,
        reason: 'change_of_taste',
        note: 'Found a textbook bundle from a roommate',
      });
    });

    it('renders CancellationSummaryCard, SellerDashboard cancelled order details, and AdminOrdersPanel breakdown', async () => {
      const orders: Order[] = [
        makeOrder({
          id: 'ord-s1',
          listingTitle: 'Scientific Calculator',
          status: 'cancelled',
          cancellationReason: 'not_satisfied_details',
          cancellationNote: 'Battery cover was cracked.',
          cancelledBy: 'buyer-1',
          cancelledAt: new Date('2026-11-23T11:00:00.000Z'),
        }),
        makeOrder({
          id: 'ord-s2',
          listingTitle: 'Hostel Mini Fridge',
          status: 'cancelled',
          cancellationReason: 'change_of_taste',
          cancelledBy: 'buyer-2',
          cancelledAt: new Date('2026-11-23T12:00:00.000Z'),
        }),
      ];

      const summaryContainer = await renderIntoDom(<CancellationSummaryCard orders={orders} />);
      expect(summaryContainer.textContent).toContain('2 cancelled orders');
      expect(summaryContainer.textContent).toContain(
        getCancellationReasonLabel('not_satisfied_details')
      );
      expect(summaryContainer.textContent).toContain('1 (50%)');

      await act(async () => {
        mountedRoot?.unmount();
      });
      mountedContainer?.remove();

      const sellerContainer = await renderIntoDom(
        <MemoryRouter>
          <SellerDashboard orders={orders} listings={[]} variant="full" />
        </MemoryRouter>
      );

      expect(sellerContainer.textContent).toContain('Cancellation Reasons Breakdown');
      expect(sellerContainer.textContent).toContain(
        'Cancelled by Buyer · Reason: Not satisfied with item details or photos'
      );
      expect(sellerContainer.textContent).toContain('Battery cover was cracked.');

      await act(async () => {
        mountedRoot?.unmount();
      });
      mountedContainer?.remove();

      const adminContainer = await renderIntoDom(
        <MemoryRouter>
          <AdminOrdersPanel orders={orders} loading={false} error="" />
        </MemoryRouter>
      );

      expect(adminContainer.textContent).toContain('Admin Orders & Cancellations Oversight');
      expect(adminContainer.textContent).toContain('Platform Cancellation Breakdown');
      expect(adminContainer.textContent).toContain('100% of all tracked orders');
      expect(adminContainer.textContent).toContain('Battery cover was cracked.');
    });
  });
});
