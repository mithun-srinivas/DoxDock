import { describe, it, expect } from 'vitest';
import { computeMemeFontSize, wrapMemeText } from './helpers.js';

function createMockCtx(charWidth = 10) {
  return {
    measureText(text) {
      return { width: text.length * charWidth };
    },
  };
}

describe('meme-generator helpers', () => {
  it('computes a sensible font size from image width', () => {
    expect(computeMemeFontSize(1000, 1)).toBe(80);
    expect(computeMemeFontSize(100, 1)).toBe(20);
    expect(computeMemeFontSize(1000, 1.25)).toBe(100);
  });

  it('wraps long meme text without clipping', () => {
    const ctx = createMockCtx(10);
    const lines = wrapMemeText(ctx, 'WHEN THE BUILD PASSES ON THE FIRST TRY', 160);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.every((l) => l.length <= 16)).toBe(true);
  });

  it('handles newlines and blank input cleanly', () => {
    const ctx = createMockCtx(10);
    expect(wrapMemeText(ctx, '   ', 200)).toEqual([]);
    expect(wrapMemeText(ctx, 'LINE ONE\nLINE TWO', 500)).toEqual(['LINE ONE', 'LINE TWO']);
  });
});
