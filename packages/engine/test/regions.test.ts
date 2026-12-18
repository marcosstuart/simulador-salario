import { describe, it, expect } from 'vitest';
import { loadRules, Scale } from '@sim/rules';
import { applyScale, calcEmployee } from '../src/employee';

const r = loadRules(2026).irpf;
const base = { year: 2026, payments: 12 as const, contract: 'indefinido' as const, children: 0 };

describe('regional scales', () => {
  it('has the 15 common-regime CCAA', () => expect(Object.keys(r.regionalScales).sort()).toEqual(
    ['AN','AR','AS','CB','CL','CM','CN','CT','EX','GA','IB','MC','MD','RI','VC'].sort()));
  it('every scale is valid and monotone in tax', () => {
    for (const [k, s] of Object.entries(r.regionalScales)) {
      expect(() => Scale.parse(s), k).not.toThrow();
      expect(applyScale(50000, s), k).toBeGreaterThan(applyScale(20000, s));
    }
  });
  it('matches AEAT cuota íntegra anchors', () => {
    expect(applyScale(21100, r.regionalScales.AN)).toBeCloseTo(2207, 2);
    expect(applyScale(60000, r.regionalScales.AN)).toBeCloseTo(8910, 2);
    expect(applyScale(20200, r.regionalScales.CM)).toBeCloseTo(2112.75, 2);
    expect(applyScale(53407.2, r.regionalScales.CL)).toBeCloseTo(7518.83, 1);
    // VC e EX: escala 2026 nova (Ley 13/1997 art. 2 red. Ley 5/2026; Hacienda, Medidas 2026). Soma dos tramos: 1056 + 1170 + 1460 + 1700.
    expect(applyScale(42000, r.regionalScales.VC)).toBeCloseTo(5386, 2);
    // EX: 12.450 × 7,75% + 7.750 × 9,75%
    expect(applyScale(20200, r.regionalScales.EX)).toBeCloseTo(1720.5, 2);
  });
  it('2027: Valência (Ley 5/2026 DT 3ª) e Extremadura usam tipos novos', () => {
    const r27 = loadRules(2027).irpf;
    // 12.000 × 8,7% + 10.000 × 11,6% + 10.000 × 14,5% + 10.000 × 16,9%
    expect(applyScale(42000, r27.regionalScales.VC)).toBeCloseTo(5344, 2);
    expect(applyScale(20200, r27.regionalScales.EX)).toBeCloseTo(1720.5, 2);
    // DA 61ª em 2027 (RDL 38/2026 art. 5)
    expect(r27.workIncomeDeduction).toMatchObject({ max: 1033.58, threshold1: 18004, threshold2: 23171.89 });
  });
  it('Madrid pays less than Cataluña at 60.000 € gross (same person)', () => {
    const md = calcEmployee({ ...base, grossAnnual: 60000, region: 'MD' }).netAnnual;
    const ct = calcEmployee({ ...base, grossAnnual: 60000, region: 'CT' }).netAnnual;
    expect(md).toBeGreaterThan(ct);
  });
  it('warns about projected scale and about foral regimes', () => {
    expect(calcEmployee({ ...base, grossAnnual: 30000, region: 'MD' }).warnings.join()).toMatch(/projected/);
    expect(calcEmployee({ ...base, grossAnnual: 30000, region: 'PV' }).warnings.join()).toMatch(/foral/i);
  });
});
