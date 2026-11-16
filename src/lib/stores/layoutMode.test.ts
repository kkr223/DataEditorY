import { describe, expect, test } from 'bun:test';
import { resolveKeyboardInset, resolveLayoutMode } from './layoutMode.ts';

describe('resolveLayoutMode', () => {
  test('uses desktop for wide viewports', () => {
    expect(resolveLayoutMode({ width: 1920, height: 1080 })).toBe('desktop');
    expect(resolveLayoutMode({ width: 1200, height: 700 })).toBe('desktop');
  });

  test('uses compact for tablets and small desktop windows', () => {
    expect(resolveLayoutMode({ width: 1024, height: 768 })).toBe('compact');
    expect(resolveLayoutMode({ width: 768, height: 1024 })).toBe('compact');
    expect(resolveLayoutMode({ width: 1280, height: 550 })).toBe('compact');
  });

  test('uses mobile for narrow viewports and landscape phones', () => {
    expect(resolveLayoutMode({ width: 390, height: 844 })).toBe('mobile');
    expect(resolveLayoutMode({ width: 767, height: 900 })).toBe('mobile');
    expect(resolveLayoutMode({ width: 844, height: 390 })).toBe('mobile');
    expect(resolveLayoutMode({ width: 900, height: 499 })).toBe('mobile');
  });
});

describe('resolveKeyboardInset', () => {
  test('ignores minor chrome height changes', () => {
    expect(resolveKeyboardInset(844, 800, 0)).toBe(0);
    expect(resolveKeyboardInset(844, 844, 0)).toBe(0);
  });

  test('returns positive inset when soft keyboard shrinks visual viewport', () => {
    expect(resolveKeyboardInset(844, 520, 0)).toBe(324);
    expect(resolveKeyboardInset(844, 500, 20)).toBe(324);
  });
});
