import { describe, expect, test } from '@jest/globals';
import { netWeightFor, rupee, slotLabel, timeAgo, weight } from '@/lib/format';

describe('rupee', () => {
  test('whole rupees have no decimals', () => {
    expect(rupee(69900)).toBe('₹699');
    expect(rupee(0)).toBe('₹0');
  });
  test('paise are shown with two decimals', () => {
    expect(rupee(8094)).toBe('₹80.94');
    expect(rupee(8090)).toBe('₹80.90');
  });
  test('Indian digit grouping', () => {
    expect(rupee(134900)).toBe('₹1,349');
    expect(rupee(12345600)).toBe('₹1,23,456');
  });
});

describe('weight', () => {
  test.each([
    [820, '820 g'],
    [1000, '1 kg'],
    [1500, '1.5 kg'],
    [1250, '1.25 kg'],
    [410.4, '410 g'],
  ])('%p grams → %p', (grams, text) => {
    expect(weight(grams)).toBe(text);
  });
});

describe('netWeightFor', () => {
  test('uses the cut yield when there is one', () => {
    expect(netWeightFor(500, 410, 55)).toBe(275);
  });
  test('falls back to the product net weight', () => {
    expect(netWeightFor(500, 410, null)).toBe(410);
    expect(netWeightFor(500, 410, undefined)).toBe(410);
    expect(netWeightFor(500, 410, 0)).toBe(410);
  });
});

describe('slotLabel', () => {
  const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  test('today and tomorrow are named', () => {
    const today = new Date();
    const tomorrow = new Date();
    tomorrow.setDate(today.getDate() + 1);
    expect(slotLabel(ymd(today), '16:00', '18:00')).toBe('Today, 4 PM – 6 PM');
    expect(slotLabel(ymd(tomorrow), '06:30', '08:00')).toBe('Tomorrow, 6:30 AM – 8 AM');
  });
  test('noon and midnight read naturally', () => {
    const later = new Date();
    later.setDate(later.getDate() + 5);
    expect(slotLabel(ymd(later), '12:00', '00:00')).toMatch(/12 PM – 12 AM$/);
  });
});

describe('timeAgo', () => {
  test('recent times are relative', () => {
    expect(timeAgo(new Date().toISOString())).toBe('just now');
    expect(timeAgo(new Date(Date.now() - 5 * 60_000).toISOString())).toBe('5 min ago');
    expect(timeAgo(new Date(Date.now() - 3 * 3600_000).toISOString())).toBe('3 hr ago');
  });
});
