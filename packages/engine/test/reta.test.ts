import { describe, it, expect } from 'vitest';
import { calcReta } from '../src/reta';
const b = { year: 2026, annualRevenue: 48000, annualDeductibleExpenses: 6000 };
describe('RETA', () => {
  it('picks official tramo base (net 3.500/mês -> tramo 3.190-3.620 -> 1.519,61)', () => {
    expect(calcReta({ ...b, monthlyNetYield: 3500 }).monthlyBase).toBe(1519.61);
  });
  it('lowest tramo of tabla reducida', () => {
    expect(calcReta({ ...b, monthlyNetYield: 600 }).monthlyBase).toBe(653.59);
  });
  it('top tramo', () => {
    expect(calcReta({ ...b, monthlyNetYield: 9000 }).monthlyBase).toBe(1928.10);
  });
  it('fee = base * 31,5%', () => {
    expect(calcReta({ ...b, monthlyNetYield: 3500 }).monthlyFee).toBeCloseTo(1519.61 * 0.315, 2);
  });
  it('tarifa plana is cheaper and raises net', () => {
    const a = calcReta({ ...b, monthlyNetYield: 3500 }), p = calcReta({ ...b, monthlyNetYield: 3500, tarifaPlana: true });
    expect(p.monthlyFee).toBe(88.64); expect(p.netAnnual).toBeGreaterThan(a.netAnnual);
  });
  it('flags provisional rules', () => {
    expect(calcReta({ ...b, monthlyNetYield: 3500 }).warnings.length).toBeGreaterThan(0);
  });
});
