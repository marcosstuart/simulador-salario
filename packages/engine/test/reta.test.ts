import { calcCombined } from '../src/combined';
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
  it('retenção mínima de 2% em contrato de menos de 1 ano (RIRPF art. 86.2): sobe o que a empresa retém, mas o total do ano não muda', () => {
    const months = Array.from({ length: 12 }, (_, k) => k < 6);
    const mk = (withholdOnActualPay: boolean, region = 'MD') => calcCombined({ year: 2026, region, children: 0,
      employee: { grossAnnualFullYear: 12000, payments: 12, contract: 'temporal', months, withholdOnActualPay } });
    const short = mk(true);
    // 6.000 € de bruto, imposto real ~0: piso de 2% = 120 €
    expect(short.employerWithheldIrpf).toBeCloseTo(120, 2);
    expect(short.rentaSettlement).toBeLessThan(0); // devolução na declaração
    expect(short.netAfterSettlement).toBeCloseTo(mk(false).netAfterSettlement, -2);
    expect(mk(true, 'ML').employerWithheldIrpf).toBeCloseTo(60, 2); // Ceuta/Melilla: 1%
  });
});
