import { loadRules } from '@sim/rules';
import { applyScale, ceutaMelillaFactor, minimumTax, regionWarnings, solidarityWorkerMonthly } from './employee';
import { calcFreelance, type FreelanceInput, type FreelanceResult } from './freelance';
import { calcParo, type ParoInput, type ParoResult } from './paro';

export interface CombinedInput {
  year: number;
  region?: string;
  children?: number;
  beckham?: boolean;           // contribuinte no regime de impatriados neste ano
  startReduction?: boolean;    // 1º ano com rendimento positivo, ou o seguinte (LIRPF 32.3)
  mainClientIsFormerEmployer?: boolean; // >50% da receita vem de quem lhe pagou salário no ano anterior ao início
  employee?: { grossAnnualFullYear: number; payments: 12 | 14; contract: 'indefinido' | 'temporal'; months: boolean[];
    /** true: a empresa retém pelo que realmente paga no período (contrato com fim previsto); false: retém como se fosse o ano inteiro */
    withholdOnActualPay?: boolean };
  reta?: { months: boolean[]; tarifaPlanaMonths?: number; chosenMonthlyBase?: number; activity: Omit<FreelanceInput, 'year' | 'ssFeeAnnual'> };
  paro?: Omit<ParoInput, 'year' | 'retaMonths' | 'employeeMonths'>;
}
export interface CombinedResult {
  employeeGross: number; employeeSS: number; paroSS: number; employerWithheldIrpf: number;
  retaFeeAnnual: number; retaMonthlyBase: number; overlapMonths: number; pluriactividadRefund: number;
  paro?: ParoResult; freelance?: FreelanceResult; workNet: number; activityNet: number; startReductionApplied: number;
  beckhamApplied: boolean; beckhamLost: boolean; irpfIfBeckhamKept?: number;
  irpfTotal: number; irpfAlreadyPaid: number; rentaSettlement: number; // >0 a pagar na Renta, <0 devolução
  netCash: number; netAfterSettlement: number; netMonthlyAvg: number; difficultJustification: { rate: number; cap: number; provisional: boolean }; warnings: string[]; notes: string[];
}
const r2 = (n: number) => Math.round(n * 100) / 100;
const count = (m?: boolean[]) => (m ?? []).filter(Boolean).length;

function reduction(rn: number, p: { threshold1: number; threshold2: number; threshold3: number; max: number; slope1: number; floorAt2: number; slope2: number }) {
  if (rn <= p.threshold1) return p.max;
  if (rn <= p.threshold2) return Math.max(0, p.max - p.slope1 * (rn - p.threshold1));
  if (rn <= p.threshold3) return Math.max(0, p.floorAt2 - p.slope2 * (rn - p.threshold2));
  return 0;
}

export function calcCombined(i: CombinedInput): CombinedResult {
  const rules = loadRules(i.year);
  const { socialSecurity: ss, irpf, reta, taxMisc } = rules;
  if (!reta || !taxMisc) throw new Error(`Incomplete rules for ${i.year}`);
  const warnings: string[] = []; const notes: string[] = [];
  for (const [k, s] of [['socialSecurity', ss.status], ['irpf', irpf.status], ['reta', reta.status], ['taxMisc', taxMisc.status]] as const)
    if (s !== 'confirmed') warnings.push(`${k} rules for ${i.year} are ${s}`);
  if (i.region && ['CN', 'CE', 'ML'].includes(i.region) && i.reta) warnings.push('Canarias/Ceuta/Melilla: IGIC/IPSI no lugar do IVA — o cálculo de IVA aqui NÃO se aplica.');

  const regional = i.region ? irpf.regionalScales[i.region] : undefined;
  warnings.push(...regionWarnings(irpf, i.region, !!regional));
  const rs = regional ?? irpf.stateScale;
  const fullTax = (base: number) => applyScale(base, irpf.stateScale) + applyScale(base, rs);
  const minTax = minimumTax(irpf, i.region, i.children ?? 0, rs);
  const cmFactor = ceutaMelillaFactor(irpf, i.region);
  const ordinaryTax = (base: number) => Math.max(0, fullTax(base) - minTax) * cmFactor;

  // ---- employee side
  const eMonths = count(i.employee?.months);
  let employeeGross = 0, employeeSS = 0, employerWithheld = 0, employeeCC = 0;
  if (i.employee && eMonths > 0) {
    const e = i.employee; const w = ss.worker;
    employeeGross = r2(e.grossAnnualFullYear * eMonths / 12);
    const mBase = Math.min(Math.max(e.grossAnnualFullYear / 12, ss.monthlyBaseMin), ss.monthlyBaseMax);
    const rate = w.contingenciasComunes + w.mei + w.formacionProfesional + (e.contract === 'indefinido' ? w.desempleoIndefinido : w.desempleoTemporal);
    employeeSS = r2(mBase * eMonths * rate + solidarityWorkerMonthly(ss, e.grossAnnualFullYear / 12) * eMonths);
    employeeCC = mBase * eMonths * (w.contingenciasComunes + taxMisc.employerContingenciasComunes);
    if (i.beckham) {
      employerWithheld = r2(employeeGross * taxMisc.beckham.withholdingWork);
    } else {
      const fullSS = mBase * 12 * rate;
      const expected = e.withholdOnActualPay ? employeeGross : e.grossAnnualFullYear; // remuneração anual que a empresa prevê
      const rnFull = Math.max(0, expected - (e.withholdOnActualPay ? employeeSS : fullSS));
      const base = Math.max(0, rnFull - reduction(rnFull, irpf.workIncomeReduction) - irpf.otherExpenses);
      let wTax = ordinaryTax(base);
      const dd = irpf.workIncomeDeduction;
      if (dd && expected < dd.threshold2) wTax = Math.max(0, wTax - (expected <= dd.threshold1 ? dd.max : Math.max(0, dd.max - dd.slope * (expected - dd.threshold1))));
      employerWithheld = r2(wTax / Math.max(1, expected) * employeeGross);
      if (e.withholdOnActualPay) { // contrato de menos de 1 ano: piso de retenção (RIRPF art. 86.2); a diferença volta na declaração
        const floor = i.region && ['CE', 'ML'].includes(i.region) ? taxMisc.withholding.shortContractMinCeutaMelilla : taxMisc.withholding.shortContractMin;
        employerWithheld = Math.max(employerWithheld, r2(employeeGross * floor));
      }
    }
  }

  // ---- paro
  let paro: ParoResult | undefined;
  if (i.paro && i.paro.mode !== 'none') {
    paro = calcParo({ ...i.paro, year: i.year, retaMonths: i.reta?.months, employeeMonths: i.employee?.months });
    warnings.push(...paro.warnings); notes.push(...paro.notes);
    warnings.push('IRPF retido pelo SEPE sobre o paro não verificado: aqui assumido 0 (acerto na Renta).');
  }
  const paroTaxable = paro && !paro.lumpSumTaxExempt ? paro.gross : 0;
  // LGSS art. 273: o SEPE desconta a cota do trabalhador (contingências comuns) do paro mensal — não na compatibilidade com autônomo.
  const paroSS = paro && paro.monthly.length && i.paro
    ? r2(paro.monthly.filter((m) => !(i.reta?.months[m.month - 1])).length * i.paro.baseReguladoraMonthly * ss.worker.contingenciasComunes) : 0;
  if (paroSS > 0) notes.push('Paro mensal: descontei a cota da Seguridad Social do trabalhador (4,7% da base), como faz o SEPE (LGSS art. 273).');

  // ---- RETA side
  const aMonths = count(i.reta?.months);
  let retaFee = 0, retaBase = 0, retaCC = 0, freelance: FreelanceResult | undefined;
  if (i.reta && aMonths > 0) {
    const act = i.reta.activity;
    const rev = act.invoices.reduce((a, x) => a + x.net, 0);
    const exp = act.expenses.reduce((a, x) => a + x.net, 0);
    const monthlyYield = Math.max(0, (rev - exp) * 0.93 / aMonths); // LGSS 308.1.c: dedução de 7% sobre o rendimento (3% societários)
    const tramo = reta.tramos.find((t) => t.upToNetYield === null || monthlyYield < t.upToNetYield)!;
    retaBase = Math.min(Math.max(i.reta.chosenMonthlyBase ?? tramo.baseMin, tramo.baseMin), tramo.baseMax);
    const rt = reta.rates; const rate = rt.contingenciasComunes + rt.contingenciasProfesionales + rt.mei + rt.ceseActividad + rt.formacionProfesional;
    const plana = Math.min(i.reta.tarifaPlanaMonths ?? 0, aMonths, 12);
    if (plana > 0) warnings.push('Tarifa plana: BOE fixa 80 €; a fiscalista indicou 88,64 € (usado). Confirme no simulador da TGSS.');
    retaFee = r2((aMonths - plana) * retaBase * rate + plana * reta.tarifaPlana.monthlyFee);
    retaCC = retaBase * (aMonths - plana) * rt.contingenciasComunes;
    const share = [0, 1, 2, 3].map((q) => (i.reta!.months.slice(q * 3, q * 3 + 3).filter(Boolean).length)) as [number, number, number, number];
    freelance = calcFreelance({ ...act, year: i.year, ssFeeAnnual: retaFee, ssFeeShareByQuarter: share });
  }

  // ---- pluriactividad refund (LGSS art. 313; Orden PJC/297/2026)
  let overlap = 0; const em = i.employee?.months ?? [], am = i.reta?.months ?? [];
  for (let k = 0; k < 12; k++) if (em[k] && am[k]) overlap++;
  let refund = 0;
  if (overlap > 0) {
    const p = taxMisc.pluriactividad;
    const excess = Math.max(0, employeeCC + retaCC - p.threshold);
    refund = r2(Math.min(excess * p.refundShare, retaCC * p.capShareOfRetaCC));
    notes.push('Reintegro de pluriactividad: sai da TGSS até 4 meses após a regularização anual das cotas (não é mensal).');
  }

  // ---- IRPF total (combined, annual)
  // LIRPF art. 20: reducção calculada sobre íntegro − SS (sem os 2.000 €) e só se as rendas não isentas distintas do trabalho forem ≤ 6.500 €.
  const workPre = Math.max(0, employeeGross + paroTaxable - employeeSS - paroSS);
  const pre = freelance ? freelance.revenue - freelance.expenses : 0;       // expenses already include SS fee
  const difficult = Math.min(Math.max(0, pre) * taxMisc.difficultJustification.rate, taxMisc.difficultJustification.cap);
  const activityYield = Math.max(0, pre - difficult);
  const sa = taxMisc.startActivity;
  const startOk = !!i.startReduction && !i.mainClientIsFormerEmployer;
  if (i.startReduction && i.mainClientIsFormerEmployer) warnings.push('Redução de 20% NÃO se aplica: >50% da receita vem de quem lhe pagou salário no ano anterior (LIRPF 32.3).');
  const startRed = startOk ? r2(Math.min(activityYield, sa.cap) * sa.reduction) : 0;
  if (startOk) notes.push('Redução de 20% (LIRPF 32.3): sobre o rendimento neto positivo, base máx. 100.000 € (redução máx. 20.000 €), no 1º ano com lucro e no seguinte.');
  const activityNet = r2(Math.max(0, activityYield - startRed));
  const reductionAllowed = activityNet <= 6500;
  if (!reductionAllowed && workPre > 0) notes.push('Redução do art. 20 (rendimentos do trabalho) NÃO se aplica: rendimento da atividade acima de 6.500 € (LIRPF art. 20).');
  const workNet = Math.max(0, workPre - (reductionAllowed ? reduction(workPre, irpf.workIncomeReduction) : 0) - ((employeeGross + paroTaxable) > 0 ? irpf.otherExpenses : 0));
  const base = workNet + activityNet;

  const hasActivity = !!freelance;
  let beckhamApplied = false, beckhamLost = false, irpfIfKept: number | undefined;
  let irpfTotal: number;
  const beckhamTax = (income: number) => {
    const b = taxMisc.beckham;
    return Math.min(income, b.threshold) * b.rate + Math.max(0, income - b.threshold) * b.rateAbove;
  };
  if (i.beckham && !hasActivity) {
    beckhamApplied = true;
    // IRNR especial: renda de fonte espanhola acumulada, sem mínimo pessoal nem deduções (premissa não verificada)
    irpfTotal = r2(beckhamTax(employeeGross + paroTaxable));
    notes.push('Beckham: 24% até 600.000 € (47% acima) sobre renda de fonte espanhola, sem mínimo pessoal. Premissa: sem dedução da Seguridad Social (não verificado).');
  } else {
    let tax = ordinaryTax(base);
    const dd = irpf.workIncomeDeduction;
    if (dd && employeeGross > 0 && employeeGross < dd.threshold2 && activityNet <= dd.otherIncomeMax) {
      const d = employeeGross <= dd.threshold1 ? dd.max : Math.max(0, dd.max - dd.slope * (employeeGross - dd.threshold1));
      const cap = base > 0 ? tax * Math.min(1, workNet / base) : 0;
      const applied = Math.min(d, cap);
      tax = Math.max(0, tax - applied);
      if (applied > 0) notes.push(`Dedução para salários baixos (LIRPF DA 61ª): ${applied.toFixed(2)} € abatidos do imposto.`);
    }
    irpfTotal = r2(tax);
    if (i.beckham && hasActivity) {
      beckhamLost = true;
      irpfIfKept = r2(beckhamTax(employeeGross + paroTaxable));
      warnings.push('ATENÇÃO: alta como autônomo EXCLUI do Beckham (LIRPF 93.1.c; RIRPF 118: a exclusão vale no período em que ocorre → o ano inteiro) e não se volta ao regime. Calculado com IRPF ordinário.');
    }
  }
  const paid = r2(employerWithheld + (freelance?.retainedTotal ?? 0) + (freelance?.quarters.reduce((a, q) => a + q.modelo130, 0) ?? 0));
  const settlement = r2(irpfTotal - paid);

  const cash = r2(employeeGross - employeeSS - employerWithheld + (paro?.gross ?? 0) - paroSS
    + (freelance ? freelance.revenue - freelance.expenses - freelance.retainedTotal - freelance.quarters.reduce((a, q) => a + q.modelo130, 0) : 0));
  const netAfter = r2(cash - settlement + refund);
  const active = new Set<number>();
  em.forEach((v, k) => v && active.add(k)); am.forEach((v, k) => v && active.add(k)); (i.paro?.months ?? []).forEach((v, k) => v && active.add(k));
  notes.push('Líquido final = após acerto da Renta (abril–junho do ano seguinte). O "caixa do ano" ainda não inclui esse acerto.');
  return {
    employeeGross, employeeSS, paroSS, employerWithheldIrpf: employerWithheld, retaFeeAnnual: retaFee, retaMonthlyBase: retaBase,
    overlapMonths: overlap, pluriactividadRefund: refund, paro, freelance, workNet: r2(workNet), activityNet, startReductionApplied: startRed,
    beckhamApplied, beckhamLost, irpfIfBeckhamKept: irpfIfKept,
    irpfTotal, irpfAlreadyPaid: paid, rentaSettlement: settlement, netCash: cash, netAfterSettlement: netAfter,
    difficultJustification: taxMisc.difficultJustification,
    netMonthlyAvg: r2(netAfter / Math.max(1, active.size)), warnings, notes,
  };
}
