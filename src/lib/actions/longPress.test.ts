import { describe, expect, test } from 'bun:test';
import { shouldCancelLongPressMove } from './longPress.ts';

describe('shouldCancelLongPressMove', () => {
  test('allows small pointer jitter within tolerance', () => {
    expect(shouldCancelLongPressMove(100, 100, 106, 107, 10)).toBe(false);
    expect(shouldCancelLongPressMove(100, 100, 110, 100, 10)).toBe(false);
  });

  test('cancels when movement exceeds tolerance', () => {
    expect(shouldCancelLongPressMove(100, 100, 111, 100, 10)).toBe(true);
    expect(shouldCancelLongPressMove(100, 100, 108, 108, 10)).toBe(true);
  });
});
