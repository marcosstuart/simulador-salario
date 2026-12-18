import { loadRules } from '@sim/rules';
import type { RulesYear } from '@sim/rules';

export interface EmployeeInput {
  year: number;
  grossAnnual: number;
  payments: 12 | 14;
  contract: 'indefinido' | 'temporal';
  children: number;            // dependent descendants (simple count)
  region?: string;             // CCAA code; falls back to state scale if absent from rules
}
export interface EmployeeResult {
  ssAnnual: number; irpfAnnual: number; netAnnual: number; netMonthly: number;
  withholdingRate: number; warnings: string[]; ruleStatus: string;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

export const FORAL = ['PV', 'NC'];
export function regionWarnings(irpf: RulesYear['irpf'], region: string | undefined, found: boolean): string[] {
  const w: string[] = [];
  if (region && FORAL.includes(region)) w.push('Régimen foral (PV/NC) não suportado: resultado aproximado com escala estatal');
  else if (!found) w.push('Regional scale unavailable: state scale used for the regional share (approximation)');
  else if (irpf.regionalScalesStatus && irpf.regionalScalesStatus !== 'confirmed')
    w.push(`Regional scale is ${irpf.regionalScalesStatus} (from ejercicio ${irpf.regionalScalesYear})`);
  return w;
}

export function applyScale(base: number, scale: { upTo: number | null; rate: number }[]): number {
  let tax = 0, prev = 0;
  for (const b of scale) {
    const top = b.upTo ?? Infinity;
    if (base > prev) tax += (Math.min(base, top) - prev) * b.rate;
    prev = top;
  }
  return tax;
}

function workReduction(rn: number, p: RulesYear['irpf']['workIncomeReduction']): number {
  if (rn <= p.threshold1) return p.max;
  if (rn <= p.threshold2) return Math.max(0, p.max - p.slope1 * (rn - p.threshold1));
  if (rn <= p.threshold3) return Math.max(0, p.floorAt2 - p.slope2 * (rn - p.threshold2));
  return 0;
}

export function calcEmployee(input: EmployeeInput): EmployeeResult {
  const rules = loadRules(input.year);
  const { socialSecurity: ss, irpf } = rules;
  const warnings: string[] = [];
  for (const [k, s] of [['socialSecurity', ss.status], ['irpf', irpf.status]] as const)
    if (s !== 'confirmed') warnings.push(`${k} rules for ${input.year} are ${s}`);

  const w = ss.worker;
  const monthlyBase = Math.min(Math.max(input.grossAnnual / 12, ss.monthlyBaseMin), ss.monthlyBaseMax);
  const rate = w.contingenciasComunes + w.mei + w.formacionProfesional +
    (input.contract === 'indefinido' ? w.desempleoIndefinido : w.desempleoTemporal);
  const ssAnnual = r2(monthlyBase * 12 * rate);

  const gross = input.grossAnnual;
  // LIRPF art. 20: a redução usa o rendimento SEM os 2.000 € de "otros gastos" (só gastos 19.2 a-e = SS)
  const rnPre = Math.max(0, gross - ssAnnual);
  const rnReduced = Math.max(0, rnPre - workReduction(rnPre, irpf.workIncomeReduction) - irpf.otherExpenses);

  const kids = irpf.descendantsMinimum;
  let minimum = irpf.personalMinimum;
  for (let i = 0; i < input.children; i++) minimum += kids[Math.min(i, kids.length - 1)];

  const regional = input.region ? irpf.regionalScales[input.region] : undefined;
  warnings.push(...regionWarnings(irpf, input.region, !!regional));
  const regionalScale = regional ?? irpf.stateScale;

  const gross_tax = applyScale(rnReduced, irpf.stateScale) + applyScale(rnReduced, regionalScale);
  const min_tax = applyScale(minimum, irpf.stateScale) + applyScale(minimum, regionalScale);
  let irpfAnnual = Math.max(0, gross_tax - min_tax);
  const dd = irpf.workIncomeDeduction; // LIRPF DA 61ª (RDL 5/2026 art. 28)
  if (dd && gross < dd.threshold2) {
    const d = gross <= dd.threshold1 ? dd.max : Math.max(0, dd.max - dd.slope * (gross - dd.threshold1));
    irpfAnnual = Math.max(0, irpfAnnual - d);
  }
  irpfAnnual = r2(irpfAnnual);

  const netAnnual = r2(gross - ssAnnual - irpfAnnual);
  return {
    ssAnnual, irpfAnnual, netAnnual, netMonthly: r2(netAnnual / input.payments),
    withholdingRate: gross > 0 ? r2((irpfAnnual / gross) * 100) : 0,
    warnings, ruleStatus: [ss.status, irpf.status].every((s) => s === 'confirmed') ? 'confirmed' : 'provisional',
  };
}
