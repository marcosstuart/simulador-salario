import { loadRules } from '@sim/rules';
import { applyScale, ceutaMelillaFactor, minimumTax, regionWarnings } from './employee';

export interface RetaInput {
  year: number;
  monthlyNetYield: number;      // rendimiento neto mensal previsto (define o tramo)
  annualRevenue: number;        // ingresos anuais
  annualDeductibleExpenses: number;
  tarifaPlana?: boolean;
  chosenMonthlyBase?: number;   // opcional; senão usa a base mínima do tramo
  region?: string;
}
export interface RetaResult {
  monthlyBase: number; monthlyFee: number; feeAnnual: number;
  taxableProfit: number; irpfAnnual: number; netAnnual: number; netMonthly: number;
  modelo130Quarterly: number; warnings: string[];
}
const r2 = (n: number) => Math.round(n * 100) / 100;

export function calcReta(i: RetaInput): RetaResult {
  const rules = loadRules(i.year);
  if (!rules.reta) throw new Error(`No RETA rules for ${i.year}`);
  const { reta, irpf, taxMisc } = rules;
  if (!taxMisc) throw new Error(`No taxMisc rules for ${i.year}`);
  const warnings: string[] = [];
  if (reta.status !== 'confirmed') warnings.push(`RETA rules for ${i.year} are ${reta.status}`);
  if (irpf.status !== 'confirmed') warnings.push(`irpf rules for ${i.year} are ${irpf.status}`);

  const tramo = reta.tramos.find((t) => t.upToNetYield === null || i.monthlyNetYield <= t.upToNetYield)!;
  const base = Math.min(Math.max(i.chosenMonthlyBase ?? tramo.baseMin, tramo.baseMin), tramo.baseMax);
  const rt = reta.rates;
  const rate = rt.contingenciasComunes + rt.contingenciasProfesionales + rt.mei + rt.ceseActividad + rt.formacionProfesional;
  const normalFee = r2(base * rate);
  const monthlyFee = i.tarifaPlana ? reta.tarifaPlana.monthlyFee : normalFee;
  const feeAnnual = r2(monthlyFee * 12);

  // Rendimento neto fiscal: ingresos - gastos - cuotas SS; gastos de difícil justificación (percentual e teto vêm de taxMisc.difficultJustification)
  const preProfit = i.annualRevenue - i.annualDeductibleExpenses - feeAnnual;
  const difficult = Math.min(Math.max(0, preProfit) * taxMisc.difficultJustification.rate, taxMisc.difficultJustification.cap);
  const taxableProfit = r2(Math.max(0, preProfit - difficult));

  const regional = i.region ? irpf.regionalScales[i.region] : undefined;
  warnings.push(...regionWarnings(irpf, i.region, !!regional));
  const rs = regional ?? irpf.stateScale;
  const tax = applyScale(taxableProfit, irpf.stateScale) + applyScale(taxableProfit, rs);
  const min = minimumTax(irpf, i.region, 0, rs);
  const irpfAnnual = r2(Math.max(0, tax - min) * ceutaMelillaFactor(irpf, i.region));

  const netAnnual = r2(i.annualRevenue - i.annualDeductibleExpenses - feeAnnual - irpfAnnual);
  // Modelo 130: 20% do rendimento neto (ingresos - gastos) do trimestre (aprox. anual/4)
  const modelo130Quarterly = r2(Math.max(0, (i.annualRevenue - i.annualDeductibleExpenses - feeAnnual) * 0.2) / 4);
  return { monthlyBase: base, monthlyFee, feeAnnual, taxableProfit, irpfAnnual, netAnnual, netMonthly: r2(netAnnual / 12), modelo130Quarterly, warnings };
}
