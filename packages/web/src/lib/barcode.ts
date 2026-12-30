// un código de barras leído o tecleado: el alimento, con qué crearlo si open food facts no lo tiene, o qué decirle al titular
import type { FoodDetail } from '@jevi/contracts';
import { m } from '$lib/paraglide/messages';
import { api, ApiError } from '$lib/api';
import { HTTP_BAD_REQUEST, HTTP_TOO_MANY_REQUESTS } from '$lib/constants';

export type BarcodeOutcome = { food: FoodDetail } | { seed: { name: string; brand: string; ean: string } } | { notice: string };

const REJECTED_TEXT: Readonly<Record<number, () => string>> = { [HTTP_BAD_REQUEST]: m.barcode_invalid, [HTTP_TOO_MANY_REQUESTS]: m.barcode_rate_limited };

export async function lookupBarcode(code: string): Promise<BarcodeOutcome> {
  try {
    const result = await api.barcode(code.trim());
    if (result.status === 'found') return { food: result.food };
    if (result.status === 'pending') return { notice: m.barcode_pending() };
    return { seed: { name: result.name ?? '', brand: result.brand ?? '', ean: result.ean } };
  } catch (err) {
    const rejected = err instanceof ApiError && REJECTED_TEXT[err.status];
    if (!rejected) throw err;
    return { notice: rejected() };
  }
}
