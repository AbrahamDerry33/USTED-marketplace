import { stripHtmlTags } from './listingValidation';
import type {
  ListingStatus,
  Order,
  OrderCancellationReason,
  OrderStatus,
  UserPublicProfile,
} from '../types/marketplace';

export const ADMIN_BOOTSTRAP_EMAIL = 'abrahamderry30@gmail.com';

export interface CancellationReasonOption {
  value: OrderCancellationReason;
  label: string;
  description: string;
}

export const ORDER_CANCELLATION_REASON_OPTIONS: readonly CancellationReasonOption[] = [
  {
    value: 'change_of_taste',
    label: 'Change of taste / no longer needed',
    description: 'Decided not to buy or no longer need the item on campus.',
  },
  {
    value: 'not_satisfied_details',
    label: 'Not satisfied with item details or photos',
    description: 'Item condition, specs, size, or photos did not match expectations.',
  },
  {
    value: 'agreed_different_terms',
    label: 'Agreed on a different price or terms',
    description: 'Re-negotiated price, meetup timing, or payment arrangement with the seller.',
  },
  {
    value: 'found_other_option',
    label: 'Found another option on campus',
    description: 'Picked up a closer or better alternative elsewhere.',
  },
  {
    value: 'other',
    label: 'Other',
    description: 'Another reason (add a quick optional note below if helpful).',
  },
] as const;

export const ORDER_CANCELLATION_REASON_LABEL_MAP: Record<OrderCancellationReason, string> = {
  change_of_taste: 'Change of taste / no longer needed',
  not_satisfied_details: 'Not satisfied with item details or photos',
  agreed_different_terms: 'Agreed on a different price or terms',
  found_other_option: 'Found another option on campus',
  other: 'Other',
};

export const BUYER_CANCELLABLE_STATUSES: ReadonlySet<OrderStatus> = new Set<OrderStatus>([
  'pending_payment',
  'payment_submitted',
  'paid',
  'shipped',
  'completed',
]);

export const SELLER_CANCELLABLE_STATUSES: ReadonlySet<OrderStatus> = new Set<OrderStatus>([
  'pending_payment',
  'payment_submitted',
  'paid',
  'shipped',
]);

export const MAX_CANCELLATION_NOTE_LENGTH = 300;

export function isAdminUser(
  profile: Pick<UserPublicProfile, 'role'> | null | undefined,
  email: string | null | undefined
): boolean {
  if (profile?.role === 'admin') return true;
  if (typeof email === 'string' && email.trim().toLowerCase() === ADMIN_BOOTSTRAP_EMAIL) {
    return true;
  }
  return false;
}

export function isValidCancellationReason(value: unknown): value is OrderCancellationReason {
  return (
    value === 'change_of_taste' ||
    value === 'not_satisfied_details' ||
    value === 'agreed_different_terms' ||
    value === 'found_other_option' ||
    value === 'other'
  );
}

export function getCancellationReasonLabel(reason: unknown): string {
  if (isValidCancellationReason(reason)) {
    return ORDER_CANCELLATION_REASON_LABEL_MAP[reason];
  }
  return 'Unspecified reason';
}

export function canBuyerCancelOrder(
  order: Pick<Order, 'buyerId' | 'status'>,
  actorUid: string | null | undefined
): boolean {
  if (!actorUid || actorUid !== order.buyerId) return false;
  return BUYER_CANCELLABLE_STATUSES.has(order.status);
}

export function canSellerCancelOrder(
  order: Pick<Order, 'sellerId' | 'status'>,
  actorUid: string | null | undefined
): boolean {
  if (!actorUid || actorUid !== order.sellerId) return false;
  return SELLER_CANCELLABLE_STATUSES.has(order.status);
}

export function canUserCancelOrder(
  order: Pick<Order, 'buyerId' | 'sellerId' | 'status'>,
  actorUid: string | null | undefined
): boolean {
  return canBuyerCancelOrder(order, actorUid) || canSellerCancelOrder(order, actorUid);
}

export interface ValidatedCancellationPayload {
  reason: OrderCancellationReason;
  note?: string;
}

export function validateCancellationInput(input: {
  reason?: unknown;
  note?: unknown;
}): { valid: boolean; error?: string; data?: ValidatedCancellationPayload } {
  if (!isValidCancellationReason(input.reason)) {
    return {
      valid: false,
      error: 'Please select a cancellation reason before confirming.',
    };
  }

  const rawNote = typeof input.note === 'string' ? stripHtmlTags(input.note) : '';
  const cleanNote = rawNote.slice(0, MAX_CANCELLATION_NOTE_LENGTH).trim();

  return {
    valid: true,
    data: {
      reason: input.reason,
      ...(cleanNote ? { note: cleanNote } : {}),
    },
  };
}

export function resolveCancelledListingStatus(
  currentStatus: ListingStatus | undefined | null
): ListingStatus | null {
  if (currentStatus === 'reserved' || currentStatus === 'sold') {
    return 'active';
  }
  return null;
}

export function applyOrderCancellation(
  order: Order,
  params: {
    actorUid: string;
    reason: OrderCancellationReason;
    note?: string;
  },
  cancelledAt = new Date()
): Order {
  const isBuyer = params.actorUid === order.buyerId;
  const isSeller = params.actorUid === order.sellerId;

  if (isBuyer && !canBuyerCancelOrder(order, params.actorUid)) {
    throw new Error(`Order in status "${order.status}" can no longer be cancelled.`);
  }
  if (!isBuyer && (!isSeller || !canSellerCancelOrder(order, params.actorUid))) {
    throw new Error(`Not authorized to cancel this order in status "${order.status}".`);
  }

  const validation = validateCancellationInput({
    reason: params.reason,
    note: params.note,
  });
  if (!validation.valid || !validation.data) {
    throw new Error(validation.error || 'Please select a valid cancellation reason.');
  }

  return {
    ...order,
    status: 'cancelled',
    released: false,
    cancellationReason: validation.data.reason,
    ...(validation.data.note ? { cancellationNote: validation.data.note } : { cancellationNote: undefined }),
    cancelledBy: params.actorUid,
    cancelledAt,
    updatedAt: cancelledAt,
  };
}

export interface CancellationReasonCount {
  reason: OrderCancellationReason;
  label: string;
  count: number;
  percentage: number;
}

export interface CancellationSummary {
  totalCancelledCount: number;
  unspecifiedCount: number;
  breakdown: CancellationReasonCount[];
}

export function summarizeOrderCancellations(orders: readonly Order[]): CancellationSummary {
  const cancelledOrders = orders.filter((order) => order.status === 'cancelled');
  const totalCancelledCount = cancelledOrders.length;

  const counts: Record<OrderCancellationReason, number> = {
    change_of_taste: 0,
    not_satisfied_details: 0,
    agreed_different_terms: 0,
    found_other_option: 0,
    other: 0,
  };

  let unspecifiedCount = 0;

  for (const order of cancelledOrders) {
    if (isValidCancellationReason(order.cancellationReason)) {
      counts[order.cancellationReason] += 1;
    } else {
      unspecifiedCount += 1;
    }
  }

  const breakdown: CancellationReasonCount[] = ORDER_CANCELLATION_REASON_OPTIONS.map((option) => {
    const count = counts[option.value];
    const percentage =
      totalCancelledCount > 0 ? Math.round((count / totalCancelledCount) * 100) : 0;
    return {
      reason: option.value,
      label: option.label,
      count,
      percentage,
    };
  });

  return {
    totalCancelledCount,
    unspecifiedCount,
    breakdown,
  };
}

export function formatCancellationActorRole(
  order: Pick<Order, 'buyerId' | 'sellerId' | 'cancelledBy'>
): 'Buyer' | 'Seller' | 'Admin' | 'Participant' {
  if (!order.cancelledBy) return 'Participant';
  if (order.cancelledBy === order.buyerId) return 'Buyer';
  if (order.cancelledBy === order.sellerId) return 'Seller';
  return 'Admin';
}
