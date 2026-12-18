import { describe, it, expect } from 'vitest';
import { loadRules } from '@sim/rules';
import { calcCombined } from '../src/combined';
import { paroMonthlyAmount, calcParo } from '../src/paro';

const months = (a: number, b: number) => Array.from({ length: 12 }, (_, k) => k >= a && k < b);
const emp = (g: number, m = months(0, 12)) => ({ grossAnnualFullYear: g, payments: 12 as const, contract: 'indefinido' as const, months: m });
const act = (net: number) => ({ invoices: [{ quarter: 1 as const, net, client: 'es_business' as const, kind: 'service' as const }], expenses: [] });

describe('Beckham (LIRPF 93)', () => {
  it('employee only: 24% flat on gross up to 600.000 €', () => {
    const r = calcCombined({ year: 2026, beckham: true, region: 'MD', employee: emp(60000) });
    expect(r.beckhamApplied).toBe(true); expect(r.irpfTotal).toBe(14400);
  });
  it('47% above 600.000 €', () => {
    const r = calcCombined({ year: 2026, beckham: true, employee: emp(700000) });
    expect(r.irpfTotal).toBe(600000 * 0.24 + 100000 * 0.47);
  });
  it('registering as autónomo EXCLUDES the regime for the whole year and warns', () => {
    const r = calcCombined({ year: 2026, beckham: true, region: 'MD', employee: emp(60000, months(0, 6)), reta: { months: months(6, 12), activity: act(24000) } });
    expect(r.beckhamLost).toBe(true); expect(r.beckhamApplied).toBe(false);
    expect(r.warnings.join(' ')).toMatch(/EXCLUI/);
    expect(r.irpfIfBeckhamKept).toBe(30000 * 0.24);   // só o salário de 6 meses
  });
});

describe('start-of-activity reduction (LIRPF 32.3)', () => {
  it('20% of positive net yield', () => {
    const a = calcCombined({ year: 2027, region: 'MD', reta: { months: months(0, 12), activity: act(50000) } });
    const b = calcCombined({ year: 2027, region: 'MD', startReduction: true, reta: { months: months(0, 12), activity: act(50000) } });
    expect(b.startReductionApplied).toBeCloseTo(0.2 * (a.activityNet), 1);
    expect(b.irpfTotal).toBeLessThan(a.irpfTotal);
  });
  it('capped: base máx. 100.000 € => reduction ≤ 20.000 €', () => {
    const r = calcCombined({ year: 2027, region: 'MD', startReduction: true, reta: { months: months(0, 12), activity: act(600000) } });
    expect(r.startReductionApplied).toBe(20000);
  });
  it('not applicable if main client is the former employer', () => {
    const r = calcCombined({ year: 2027, startReduction: true, mainClientIsFormerEmployer: true, reta: { months: months(0, 12), activity: act(50000) } });
    expect(r.startReductionApplied).toBe(0);
  });
});

describe('paro (LGSS 270 + SEPE)', () => {
  it('IPREM-based cap: 175% × (600 × 7/6) = 1.225 €; floor 80% = 560 €', () => {
    expect(paroMonthlyAmount(2026, 2000, 0, 0).amount).toBe(1225);
    expect(paroMonthlyAmount(2026, 2000, 0, 200).amount).toBe(1200);   // 60% após 180 dias
    expect(paroMonthlyAmount(2026, 500, 0, 0).amount).toBe(560);
    expect(paroMonthlyAmount(2026, 5000, 2, 0).amount).toBe(1575);     // 225% com 2+ filhos
  });
  it('compatible with autónomo only up to 270 days (9 months)', () => {
    const p = calcParo({ year: 2026, baseReguladoraMonthly: 2000, children: 0, mode: 'compatible', months: months(0, 12), daysAlreadyPaid: 0, remainingDays: 720, retaMonths: months(0, 12) });
    expect(p.monthsPaid).toBe(9); expect(p.warnings.join(' ')).toMatch(/270/);
  });
  it('incompatible with employment months', () => {
    const p = calcParo({ year: 2026, baseReguladoraMonthly: 2000, children: 0, mode: 'compatible', months: months(0, 4), daysAlreadyPaid: 0, remainingDays: 720, employeeMonths: months(2, 4) });
    expect(p.monthsPaid).toBe(2);
  });
  it('pago único = remaining entitlement (6×1.225 + 6×1.200), tax-exempt', () => {
    const p = calcParo({ year: 2026, baseReguladoraMonthly: 2000, children: 0, mode: 'pago_unico', months: [], daysAlreadyPaid: 0, remainingDays: 360 });
    expect(p.lumpSum).toBe(6 * 1225 + 6 * 1200); expect(p.lumpSumTaxExempt).toBe(true);
  });
  it('lump sum adds to cash but not to IRPF; monthly paro is taxable', () => {
    const base = { year: 2026 as const, region: 'MD', reta: { months: months(1, 12), activity: act(30000) } };
    const none = calcCombined(base);
    const lump = calcCombined({ ...base, paro: { mode: 'pago_unico', baseReguladoraMonthly: 2000, children: 0, months: [], daysAlreadyPaid: 0, remainingDays: 360 } });
    const monthly = calcCombined({ ...base, paro: { mode: 'compatible', baseReguladoraMonthly: 2000, children: 0, months: months(1, 10), daysAlreadyPaid: 0, remainingDays: 360 } });
    expect(lump.irpfTotal).toBe(none.irpfTotal); expect(lump.netAfterSettlement - none.netAfterSettlement).toBeCloseTo(14550, 0);
    expect(monthly.irpfTotal).toBeGreaterThan(none.irpfTotal);
  });
});

describe('2027 rules (projected)', () => {
  it('loads and keeps pluriactividad threshold from RDL 46/2026', () => {
    const r = loadRules(2027); expect(r.taxMisc!.pluriactividad.threshold).toBe(18138.72); expect(r.taxMisc!.status).toBe('projected');
  });
});
