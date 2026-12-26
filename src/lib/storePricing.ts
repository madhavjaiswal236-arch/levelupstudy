/**
 * Single source of truth for Store item pricing.
 * High-stimulation items scale 1.5x per use, capped at 20 uses so the cost
 * displayed in the UI always matches the amount charged on purchase and can
 * never overflow to Infinity for corrupted/extreme use counts.
 */
export const STORE_MAX_COST_USES = 20;

export function getStoreItemCost(baseCost: number, uses: number): number {
  const safeBase = Number.isFinite(baseCost) && baseCost > 0 ? baseCost : 0;
  const safeUses = Number.isFinite(uses)
    ? Math.min(STORE_MAX_COST_USES, Math.max(0, Math.floor(uses)))
    : 0;
  const cost = Math.floor(safeBase * Math.pow(1.5, safeUses));
  return Number.isFinite(cost) ? cost : 0;
}
