import { OrderItem, PaymentMethod } from '../types/store';

export interface OrderAlertPayload {
  orderId: string;
  buyerName: string;
  buyerContact: string;
  buyerEmail?: string;
  buyerType: 'Member' | 'Guest';
  username?: string;
  paymentMethod: PaymentMethod;
  amountPaid: string;
  transactionId: string;
  totalPkr: number;
  totalUsdt: number;
  pkrPerInrRate?: number;
  items: OrderItem[];
}

export async function sendOrderEmailAlert(
  payload: OrderAlertPayload
): Promise<{ sent: boolean; configured: boolean }> {
  try {
    const res = await fetch('/api/order-alert', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      keepalive: true,
      body: JSON.stringify({
        orderId: payload.orderId,
        buyerName: payload.buyerName,
        buyerContact: payload.buyerContact,
        buyerEmail: payload.buyerEmail || '',
        buyerType: payload.buyerType,
        username: payload.username,
        paymentMethod: payload.paymentMethod,
        amountPaid: payload.amountPaid,
        transactionId: payload.transactionId,
        totalPkr: payload.totalPkr,
        totalUsdt: payload.totalUsdt,
        pkrPerInrRate: payload.pkrPerInrRate,
        items: payload.items.map((item) => ({
          title: item.title,
          fileName: item.fileName,
          format: item.format,
          quantity: item.quantity,
          pricePkr: item.pricePkr,
          priceUsdt: item.priceUsdt,
        })),
      }),
    });
    if (!res.ok) {
      return { sent: false, configured: res.status !== 503 };
    }
    const data = (await res.json()) as {
      sent?: boolean;
      configured?: boolean;
    };
    return {
      sent: Boolean(data.sent),
      configured: Boolean(data.configured),
    };
  } catch {
    return { sent: false, configured: false };
  }
}

export async function checkOrderAlertStatus(): Promise<{
  configured: boolean;
}> {
  try {
    const res = await fetch('/api/order-alert/status');
    if (!res.ok) return { configured: false };
    const data = (await res.json()) as { configured?: boolean };
    return { configured: Boolean(data.configured) };
  } catch {
    return { configured: false };
  }
}

export async function verifyOrderApproveToken(
  orderId: string,
  token: string
): Promise<{ valid: boolean; error?: string }> {
  try {
    const res = await fetch('/api/order-alert/verify-approve', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ orderId, token }),
    });
    const data = (await res.json()) as { valid?: boolean; error?: string };
    return { valid: Boolean(res.ok && data.valid), error: data.error };
  } catch {
    return { valid: false, error: 'Could not verify approval link.' };
  }
}
