export interface PayloadSectionSize {
  key: string;
  bytes: number;
}

export interface PayloadBudgetReport {
  totalBytes: number;
  limitBytes: number;
  isOverLimit: boolean;
  largestKeys: PayloadSectionSize[];
}

export const DEFAULT_FIRESTORE_SAFE_LIMIT_BYTES = 900 * 1024;

export function measureFirestorePayload(
  payload: Record<string, unknown>,
  limitBytes: number = DEFAULT_FIRESTORE_SAFE_LIMIT_BYTES,
): PayloadBudgetReport {
  const encoder = new TextEncoder();
  const totalBytes = encoder.encode(JSON.stringify(payload)).length;
  const sectionSizes: PayloadSectionSize[] = [];

  for (const [key, value] of Object.entries(payload)) {
    if (value === undefined) continue;
    try {
      const bytes = encoder.encode(JSON.stringify(value)).length;
      sectionSizes.push({ key, bytes });
    } catch {
      // Ignore unserializable diagnostic entry
    }
  }

  sectionSizes.sort((a, b) => b.bytes - a.bytes);

  return {
    totalBytes,
    limitBytes,
    isOverLimit: totalBytes > limitBytes,
    largestKeys: sectionSizes.slice(0, 3),
  };
}

export function formatPayloadOverLimitMessage(report: PayloadBudgetReport): string {
  const usedKb = Math.round(report.totalBytes / 1024);
  const limitKb = Math.round(report.limitBytes / 1024);
  const top = report.largestKeys[0];
  const topHint = top ? ` (largest: ${top.key} ${Math.round(top.bytes / 1024)} KB)` : '';
  return `Cloud save too large (${usedKb} KB / ${limitKb} KB limit)${topHint}. Export a backup from Profile before changing devices.`;
}
