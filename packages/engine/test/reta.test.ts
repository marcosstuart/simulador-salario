import { loadRules } from '@sim/rules';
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

  it('gastos de difícil justificação vêm do arquivo de regras: 2026 = 10% (teto 3.000 €), 2027 = 5% (teto 2.000 €)', () => {
    const rules26 = loadRules(2026).taxMisc!.difficultJustification;
    const rules27 = loadRules(2027).taxMisc!.difficultJustification;
    expect(rules26).toMatchObject({ rate: 0.1, cap: 3000, provisional: true });
    expect(rules27).toMatchObject({ rate: 0.05, cap: 2000, provisional: false });
    // lucro alto: o teto manda. Lucro antes dos gastos = 100.000 − SS; a diferença de base tributável entre 2026 e 2027 deve ser 1.000 € (3.000 − 2.000).
    const mk = (year: number) => calcReta({ year, monthlyNetYield: 8000, annualRevenue: 100000, annualDeductibleExpenses: 0, region: 'MD' });
    expect(mk(2027).taxableProfit - mk(2026).taxableProfit).toBeGreaterThan(900);
  });
});
