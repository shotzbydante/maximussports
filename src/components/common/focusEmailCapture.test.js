import { describe, it, expect, vi } from 'vitest';
import { findEmailCapture, focusEmailCapture } from './focusEmailCapture';

// A stand-in for document: only querySelector is used.
function page(placements) {
  const inputs = placements.map((placement) => ({ placement, scrollIntoView: vi.fn(), focus: vi.fn() }));
  return {
    inputs,
    querySelector(sel) {
      const m = sel.match(/data-email-capture="([^"]+)"/);
      return (m ? inputs.find((i) => i.placement === m[1]) : inputs[0]) || null;
    },
  };
}

describe('focusEmailCapture', () => {
  it('returns false when the page has no email box', () => {
    expect(focusEmailCapture(page([]))).toBe(false);
  });

  it('prefers the box under the first pick over the wall', () => {
    const p = page(['gate_wall', 'under_first_pick']);
    expect(findEmailCapture(p).placement).toBe('under_first_pick');
  });

  it('falls back to the wall, scrolls to it and focuses it', () => {
    const p = page(['gate_wall']);
    expect(focusEmailCapture(p)).toBe(true);
    expect(p.inputs[0].scrollIntoView).toHaveBeenCalled();
    expect(p.inputs[0].focus).toHaveBeenCalled();
  });

  it('takes any other email box when neither is there', () => {
    expect(findEmailCapture(page(['max_heat'])).placement).toBe('max_heat');
  });
});
