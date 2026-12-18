import { describe, it, expect } from 'vitest';
import { classifyInvoice, calcFreelance } from '../src/freelance';
import { calcCombined } from '../src/combined';
import { calcEmployee } from '../src/employee';

const ctx = { professional: true, retentionRate: 0.15, generalIva: 0.21 };
const inv = (client: any, kind: any = 'service', net = 1000) => classifyInvoice({ quarter: 1, net, client, kind }, ctx);

describe('invoice treatment', () => {
  it('Spanish company: 21% IVA, 15% retention on base, client pays 1.060', () => {
    const o = inv('es_business'); expect(o.iva).toBe(210); expect(o.retention).toBe(150); expect(o.clientPays).toBe(1060);
  });
  it('Spanish private person: IVA but no retention', () => {
    const o = inv('es_private'); expect(o.iva).toBe(210); expect(o.retention).toBe(0); expect(o.clientPays).toBe(1210);
  });
  it('service to EU/non-EU business: no IVA, no retention', () => {
    for (const c of ['eu_business', 'noneu_business']) {
      const o = inv(c); expect(o.treatment).toBe('no_sujeta_art69'); expect(o.iva).toBe(0); expect(o.retention).toBe(0); expect(o.clientPays).toBe(1000);
    }
  });
  it('goods export is exempt; intra-EU delivery exempt', () => {
    expect(inv('noneu_business', 'goods').treatment).toBe('exenta_exportacion');
    expect(inv('eu_business', 'goods').treatment).toBe('exenta_intracomunitaria');
  });
  it('7% retention for new activity', () => {
    const o = classifyInvoice({ quarter: 1, net: 1000, client: 'es_business', kind: 'service' }, { ...ctx, retentionRate: 0.07 });
    expect(o.retention).toBe(70);
  });
});

describe('quarterly flow', () => {
  const base = { year: 2026, ssFeeAnnual: 0 };
  it('modelo 303 = IVA charged − deductible; export-only still recovers input IVA', () => {
    const r = calcFreelance({ ...base, invoices: [{ quarter: 1, net: 10000, client: 'noneu_business', kind: 'service' }],
      expenses: [{ quarter: 1, net: 1000 }] });
    expect(r.quarters[0].ivaCharged).toBe(0); expect(r.quarters[0].ivaDeductible).toBe(210); expect(r.quarters[0].modelo303).toBe(-210);
  });
  it('modelo 130 is cumulative and credits retentions', () => {
    const r = calcFreelance({ ...base, invoices: [
      { quarter: 1, net: 10000, client: 'es_business', kind: 'service' }, { quarter: 2, net: 10000, client: 'es_private', kind: 'service' }], expenses: [] });
    expect(r.quarters[0].modelo130).toBe(500);   // 20%×10.000 − 1.500 retido
    expect(r.quarters[1].modelo130).toBe(2000);  // 20%×20.000 − 1.500 retido − 500 já pago
  });
  it('130 exempt if prior-year retained share ≥ 70%', () => {
    const r = calcFreelance({ ...base, priorYearRetainedShare: 0.8, invoices: [{ quarter: 1, net: 10000, client: 'es_private', kind: 'service' }], expenses: [] });
    expect(r.modelo130Exempt).toBe(true); expect(r.quarters[0].modelo130).toBe(0);
  });
});

describe('payment timing and criterio de caja', () => {
  const invs = [{ quarter: 1 as const, net: 10000, client: 'es_business' as const, kind: 'service' as const, paidQuarter: 3 as const }];
  it('without caja: IVA in Q1 (devengo), cash and retention in Q3', () => {
    const r = calcFreelance({ year: 2026, ssFeeAnnual: 0, invoices: invs, expenses: [] });
    expect(r.quarters[0].modelo303).toBe(2100); expect(r.quarters[0].cashCollected).toBe(0);
    expect(r.quarters[2].cashCollected).toBe(10600); expect(r.quarters[2].retained).toBe(1500);
  });
  it('with caja: IVA only when collected (Q3)', () => {
    const r = calcFreelance({ year: 2026, ssFeeAnnual: 0, cashBasis: true, invoices: invs, expenses: [] });
    expect(r.quarters[0].modelo303).toBe(0); expect(r.quarters[2].modelo303).toBe(2100);
  });
  it('unpaid invoice (null): no cash, no IVA under caja, still revenue', () => {
    const r = calcFreelance({ year: 2026, ssFeeAnnual: 0, cashBasis: true, invoices: [{ ...invs[0], paidQuarter: null }], expenses: [] });
    expect(r.ivaToPayYear).toBe(0); expect(r.revenue).toBe(10000); expect(r.quarters.every((q) => q.cashCollected === 0)).toBe(true);
  });
});

describe('fee allocation', () => {
  it('RETA fee is spread by active months per quarter', () => {
    const r = calcFreelance({ year: 2026, invoices: [], expenses: [], ssFeeAnnual: 1200, ssFeeShareByQuarter: [0, 0, 3, 3] });
    expect(r.quarters.map((q) => q.expenses)).toEqual([0, 0, 600, 600]);
  });
});

describe('combined (employee months + RETA months)', () => {
  const months = (a: number, b: number) => Array.from({ length: 12 }, (_, k) => k >= a && k < b);
  const act = { invoices: [{ quarter: 3 as const, net: 12000, client: 'es_business' as const, kind: 'service' as const }, { quarter: 4 as const, net: 12000, client: 'noneu_business' as const, kind: 'service' as const }], expenses: [] };
  it('employee-only months match the plain employee engine', () => {
    const c = calcCombined({ year: 2026, region: 'MD', employee: { grossAnnualFullYear: 30000, payments: 12, contract: 'indefinido', months: months(0, 12) } });
    const e = calcEmployee({ year: 2026, grossAnnual: 30000, payments: 12, contract: 'indefinido', children: 0, region: 'MD' });
    expect(c.netAfterSettlement).toBeCloseTo(e.netAnnual, 0);
    expect(Math.abs(c.rentaSettlement)).toBeLessThan(1);
  });
  it('6 months employed + 6 months autónomo: no overlap, no refund, taxes settle in Renta', () => {
    const c = calcCombined({ year: 2026, region: 'MD', employee: { grossAnnualFullYear: 36000, payments: 12, contract: 'indefinido', months: months(0, 6) },
      reta: { months: months(6, 12), activity: act } });
    expect(c.overlapMonths).toBe(0); expect(c.pluriactividadRefund).toBe(0);
    expect(c.employeeGross).toBe(18000); expect(c.freelance!.ivaToPayYear).toBeGreaterThan(0);
    expect(c.netAfterSettlement).toBeLessThan(c.employeeGross + 24000);
  });
  it('overlap months trigger pluriactividad refund only above the 17.323,68 threshold', () => {
    const hi = calcCombined({ year: 2026, region: 'MD', employee: { grossAnnualFullYear: 80000, payments: 12, contract: 'indefinido', months: months(0, 12) },
      reta: { months: months(0, 12), activity: act } });
    expect(hi.overlapMonths).toBe(12); expect(hi.pluriactividadRefund).toBeGreaterThan(0);
    const lo = calcCombined({ year: 2026, region: 'MD', employee: { grossAnnualFullYear: 12000, payments: 12, contract: 'indefinido', months: months(0, 1) },
      reta: { months: months(0, 1), activity: { invoices: [{ quarter: 1 as const, net: 500, client: 'es_private' as const, kind: 'service' as const }], expenses: [] } } });
    expect(lo.pluriactividadRefund).toBe(0);
  });
});
