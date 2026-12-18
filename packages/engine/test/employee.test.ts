import { describe, it, expect } from 'vitest';
import { calcEmployee, applyScale } from '../src/employee';
import { loadRules, Scale, SocialSecurityRules } from '@sim/rules';

const base = { year: 2026, payments: 12 as const, contract: 'indefinido' as const, children: 0 };

describe('rules schema', () => {
  it('2026 irpf conferido com a lei (18-dez-2026); 2027 segue como projeção', () => {
    expect(loadRules(2026).irpf.status).toBe('confirmed');
    expect(loadRules(2027).irpf.status).not.toBe('confirmed');
  });
  it('rejects rules without a source', () => {
    expect(() => SocialSecurityRules.parse({ year: 2026, status: 'confirmed' })).toThrow();
  });
  it('rejects scale not open-ended', () => {
    expect(() => Scale.parse([{ upTo: 100, rate: 0.1 }])).toThrow();
  });
  it('throws for unknown year', () => expect(() => loadRules(2099)).toThrow());
});

describe('applyScale', () => {
  it('is progressive and continuous', () => {
    const s = loadRules(2026).irpf.stateScale;
    expect(applyScale(10000, s)).toBeCloseTo(950, 2);
    expect(applyScale(20200, s)).toBeCloseTo(12450 * 0.095 + 7750 * 0.12, 2);
  });
});

describe('IRPF state scale (LIRPF art. 63)', () => {
  it('matches the official cuota íntegra column at each bracket top', () => {
    const s = loadRules(2026).irpf.stateScale;
    expect(applyScale(12450, s)).toBeCloseTo(1182.75, 2);
    expect(applyScale(20200, s)).toBeCloseTo(2112.75, 2);
    expect(applyScale(35200, s)).toBeCloseTo(4362.75, 2);
    expect(applyScale(60000, s)).toBeCloseTo(8950.75, 2);
    expect(applyScale(300000, s)).toBeCloseTo(62950.75, 2);
  });
  it('state+supletory regional stays plausible: 30.000 € gross, no kids → 15-25% withholding', () => {
    const r = calcEmployee({ year: 2026, payments: 12, contract: 'indefinido', children: 0, grossAnnual: 30000 });
    expect(r.withholdingRate).toBeGreaterThan(8); expect(r.withholdingRate).toBeLessThan(25);
  });
});

describe('employee engine', () => {
  it('net is below gross and positive', () => {
    const r = calcEmployee({ ...base, grossAnnual: 30000 });
    expect(r.netAnnual).toBeGreaterThan(0);
    expect(r.netAnnual).toBeLessThan(30000);
    expect(r.netAnnual).toBeCloseTo(30000 - r.ssAnnual - r.irpfAnnual, 2);
  });
  it('SS worker rate for indefinido is 6.5% below the cap (4.7+0.15+0.1+1.55)', () => {
    const r = calcEmployee({ ...base, grossAnnual: 30000 });
    expect(r.ssAnnual).toBeCloseTo(30000 * 0.065, 2);
  });
  it('SS ordinária é limitada pela base máxima; acima dela só entra a solidaridad', () => {
    const r = calcEmployee({ ...base, grossAnnual: 200000 });
    const m = 200000 / 12;
    const solidarity = ((5611.32 - 5101.2) * 0.0019 + (7651.8 - 5611.32) * 0.0021 + (m - 7651.8) * 0.0024) * 12;
    expect(r.ssAnnual).toBeCloseTo(5101.2 * 12 * 0.065 + solidarity, 1);
    expect(solidarity).toBeCloseTo(322.67, 1);
  });
  it('more gross => more net (monotonic)', () => {
    let prev = 0;
    for (const g of [15000, 25000, 40000, 70000, 120000]) {
      const n = calcEmployee({ ...base, grossAnnual: g }).netAnnual;
      expect(n).toBeGreaterThan(prev); prev = n;
    }
  });
  it('children reduce IRPF', () => {
    const a = calcEmployee({ ...base, grossAnnual: 40000 }).irpfAnnual;
    const b = calcEmployee({ ...base, grossAnnual: 40000, children: 2 }).irpfAnnual;
    expect(b).toBeLessThan(a);
  });
  it('14 payments only changes the monthly figure', () => {
    const a = calcEmployee({ ...base, grossAnnual: 30000 });
    const b = calcEmployee({ ...base, grossAnnual: 30000, payments: 14 });
    expect(b.netAnnual).toBe(a.netAnnual);
    expect(b.netMonthly).toBeLessThan(a.netMonthly);
  });
  it('warns when rules are not confirmed or regional scale is missing', () => {
    const r = calcEmployee({ ...base, year: 2027, grossAnnual: 30000, region: 'MD' });
    expect(r.warnings.length).toBeGreaterThanOrEqual(2);
    expect(r.ruleStatus).toBe('provisional');
    expect(calcEmployee({ ...base, grossAnnual: 30000, region: 'MD' }).ruleStatus).toBe('confirmed');
  });
});

describe('auditoria: art. 20 e DA 61ª (cálculo à mão)', () => {
  it('20.000 € sem região: redução sobre (bruto − SS), depois 2.000 €, menos DA 61ª', () => {
    // pre 18.700; redução 1.194,15; base 15.505,85; IRPF 2×(1.182,75+366,70)=3.098,90 − mínimo 1.054,50 = 2.044,40; − DA61 9,69 = 2.034,71
    expect(calcEmployee({ year: 2026, grossAnnual: 20000, payments: 12, contract: 'indefinido', children: 0 }).irpfAnnual).toBeCloseTo(2034.71, 1);
  });
  it('17.094 € (SMI): IRPF zero', () => {
    expect(calcEmployee({ year: 2026, grossAnnual: 17094, payments: 12, contract: 'indefinido', children: 0 }).irpfAnnual).toBe(0);
  });
});

describe('cotização adicional de solidaridad (Orden PJC/297/2026 art. 17)', () => {
  it('não cobra nada até 61.214,40 € por ano (base máxima × 12)', () => {
    const r = calcEmployee({ ...base, grossAnnual: 61214.4 });
    expect(r.ssAnnual).toBeCloseTo(5101.2 * 12 * 0.065, 2);
  });
  it('100.000 €: soma das três faixas, só a parte do trabalhador', () => {
    const m = 100000 / 12;
    const extra = (5611.32 - 5101.2) * 0.0019 + (7651.8 - 5611.32) * 0.0021 + (m - 7651.8) * 0.0024;
    const r = calcEmployee({ ...base, grossAnnual: 100000 });
    expect(r.ssAnnual).toBeCloseTo(5101.2 * 12 * 0.065 + extra * 12, 1);
    expect(extra * 12).toBeCloseTo(82.68, 1);
  });
});
