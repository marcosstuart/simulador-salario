import { describe, it, expect } from 'vitest';
import { loadRules, Scale } from '@sim/rules';
import { applyScale, calcEmployee, minimumTax } from '../src/employee';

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
    expect(calcEmployee({ ...base, year: 2027, grossAnnual: 30000, region: 'MD' }).warnings.join()).toMatch(/projected/);
    expect(calcEmployee({ ...base, grossAnnual: 30000, region: 'MD' }).warnings.join()).not.toMatch(/projected/);
    expect(calcEmployee({ ...base, grossAnnual: 30000, region: 'PV' }).warnings.join()).toMatch(/foral/i);
  });
  it('mínimo regional: Madrid e Valência usam o próprio na parte regional; Catalunha usa o do Estado', () => {
    const irpf = loadRules(2026).irpf;
    const full = (reg: string, kids = 0) => minimumTax(irpf, reg, kids, irpf.regionalScales[reg]);
    // Madrid, sem filhos: estatal 5.550 na escala estatal + 5.956,65 na escala de Madrid
    expect(full('MD')).toBeCloseTo(applyScale(5550, irpf.stateScale) + applyScale(5956.65, irpf.regionalScales.MD), 2);
    // diferença para o mínimo do Estado = 406,65 × 8,5% (primeiro tramo de Madrid)
    const stateOnly = applyScale(5550, irpf.stateScale) + applyScale(5550, irpf.regionalScales.MD);
    expect(full('MD') - stateOnly).toBeCloseTo(406.65 * 0.085, 2);
    // Valência: 6.105 € e 2.640 por 1º filho
    expect(full('VC', 1)).toBeCloseTo(applyScale(5550 + 2400, irpf.stateScale) + applyScale(6105 + 2640, irpf.regionalScales.VC), 2);
    // Andaluzia (Ley 5/2021 art. 23 bis): 5.790 € e 2.510 € por 1º filho
    expect(full('AN', 1)).toBeCloseTo(applyScale(5550 + 2400, irpf.stateScale) + applyScale(5790 + 2510, irpf.regionalScales.AN), 2);
    // Catalunha: igual ao Estado
    expect(full('CT')).toBeCloseTo(applyScale(5550, irpf.stateScale) + applyScale(5550, irpf.regionalScales.CT), 2);
    // 5º filho repete o valor do 4º (LIRPF art. 58): mínimo total 19.150 → 23.650
    const sc = irpf.regionalScales.CT;
    expect(full('CT', 5) - full('CT', 4)).toBeCloseTo(
      applyScale(23650, irpf.stateScale) - applyScale(19150, irpf.stateScale) + applyScale(23650, sc) - applyScale(19150, sc), 2);
  });
  it('Canárias tem mínimo próprio (DLeg 1/2009 art. 18 quater): 5.606 € e 2.424 € por 1º filho', () => {
    const irpf = loadRules(2026).irpf;
    expect(minimumTax(irpf, 'CN', 1, irpf.regionalScales.CN)).toBeCloseTo(
      applyScale(5550 + 2400, irpf.stateScale) + applyScale(5606 + 2424, irpf.regionalScales.CN), 2);
  });
  it('Ceuta e Melilla: residentes pagam 40% do imposto (dedução de 60%, LIRPF art. 68.4)', () => {
    const ce = calcEmployee({ ...base, grossAnnual: 40000, region: 'CE' });
    const noDed = calcEmployee({ ...base, grossAnnual: 40000, region: 'XX' }); // sem escala regional própria: escala estatal supletória (a de CE/ML é a mesma)
    expect(ce.irpfAnnual).toBeCloseTo(noDed.irpfAnnual * 0.4, 0);
    expect(ce.netAnnual).toBeGreaterThan(noDed.netAnnual);
  });
  it('Galiza, Astúrias e Baleares: mínimos próprios conforme a lei regional', () => {
    const irpf = loadRules(2026).irpf;
    const st = (n: number) => applyScale(n, irpf.stateScale);
    expect(minimumTax(irpf, 'GA', 1, irpf.regionalScales.GA)).toBeCloseTo(st(5550 + 2400) + applyScale(5789 + 2503, irpf.regionalScales.GA), 2);
    expect(minimumTax(irpf, 'AS', 0, irpf.regionalScales.AS)).toBeCloseTo(st(5550) + applyScale(6105, irpf.regionalScales.AS), 2);
    expect(minimumTax(irpf, 'IB', 2, irpf.regionalScales.IB)).toBeCloseTo(st(5550 + 2400 + 2700) + applyScale(5550 + 2400 + 2970, irpf.regionalScales.IB), 2);
  });
});
