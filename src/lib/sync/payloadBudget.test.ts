import { describe, expect, it } from 'vitest';
import { formatPayloadOverLimitMessage, measureFirestorePayload } from './payloadBudget';

describe('payloadBudget', () => {
  it('identifies the largest keys and reports over-limit status accurately', () => {
    const payload = {
      history: 'a'.repeat(500),
      todos: 'b'.repeat(100),
      xp: 1000,
    };
    const report = measureFirestorePayload(payload, 300);
    expect(report.isOverLimit).toBe(true);
    expect(report.largestKeys[0].key).toBe('history');
    expect(report.largestKeys[1].key).toBe('todos');
    const msg = formatPayloadOverLimitMessage(report);
    expect(msg).toContain('largest: history');
    expect(msg).toContain('Export a backup from Profile');
  });

  it('reports under-limit payloads cleanly', () => {
    const report = measureFirestorePayload({ xp: 100, level: 2 });
    expect(report.isOverLimit).toBe(false);
    expect(report.totalBytes).toBeLessThan(report.limitBytes);
  });
});
