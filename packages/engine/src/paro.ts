import { loadRules } from '@sim/rules';

export interface ParoMonthly { month: number; amount: number; pctOfBase: number }
const r2 = (n: number) => Math.round(n * 100) / 100;

/** Prestación contributiva mensual (LGSS art. 270). */
export function paroMonthlyAmount(year: number, baseReguladoraMonthly: number, children: number, daysElapsed: number) {
  const u = loadRules(year).unemployment;
  if (!u) throw new Error(`No unemployment rules for ${year}`);
  const iprem = u.iprem.monthly * (1 + u.iprem.extraPaymentsUplift);
  const k = Math.min(2, Math.max(0, children));
  const pct = daysElapsed < u.share.firstDays ? u.share.first : u.share.after;
  const raw = baseReguladoraMonthly * pct;
  const max = iprem * u.maxPctByChildren[k], min = iprem * u.minPctByChildren[k];
  return { amount: r2(Math.min(max, Math.max(min, raw))), pct, max: r2(max), min: r2(min) };
}

export interface ParoInput {
  year: number; baseReguladoraMonthly: number; children: number;
  mode: 'compatible' | 'pago_unico' | 'none';
  months: boolean[];                 // meses do ano em que recebe paro (modo mensal)
  daysAlreadyPaid: number;           // dias já consumidos antes de 1/jan (define 70% vs 60%)
  remainingDays: number;             // dias de prestação pendentes (limita meses e fixa o pagamento único)
  retaMonths?: boolean[];            // meses de autônomo (para o limite de 270 dias)
  employeeMonths?: boolean[];        // meses de empregado (incompatível com paro)
  pagoUnicoMonth?: number;           // 0..11, mês em que recebe o pagamento único
  fixedMonthlyAmount?: number;        // se informado, usa este valor mensal (o usuário já sabe quanto recebe)
  pagoUnicoInterestDiscount?: number; // fração descontada (juro legal) — não verificada, padrão 0
}
export interface ParoResult {
  gross: number; monthsPaid: number; monthly: ParoMonthly[]; lumpSum: number; lumpSumTaxExempt: boolean;
  warnings: string[]; notes: string[];
}

export function calcParo(i: ParoInput): ParoResult {
  const u = loadRules(i.year).unemployment!;
  const warnings: string[] = [], notes: string[] = [];
  if (u.status !== 'confirmed') warnings.push(`unemployment rules for ${i.year} are ${u.status}`);
  const monthly: ParoMonthly[] = [];
  if (i.mode === 'none') return { gross: 0, monthsPaid: 0, monthly, lumpSum: 0, lumpSumTaxExempt: false, warnings, notes };

  if (i.mode === 'pago_unico') {
    const fixed = paroMonthlyAmount(i.year, i.baseReguladoraMonthly, i.children, i.daysAlreadyPaid);
    const pendingMonths = i.remainingDays / 30;
    if (pendingMonths < u.pagoUnicoMinPendingMonths) warnings.push(`Pagamento único exige ≥ ${u.pagoUnicoMinPendingMonths} mensalidades pendentes; você tem ${pendingMonths.toFixed(1)}.`);
    // pendente = dias restantes: 70%/60% conforme dias já pagos
    let total = 0;
    for (let d = 0; d < i.remainingDays; d += 30) {
      const days = Math.min(30, i.remainingDays - d);
      total += (i.fixedMonthlyAmount ?? paroMonthlyAmount(i.year, i.baseReguladoraMonthly, i.children, i.daysAlreadyPaid + d).amount) * days / 30;
    }
    const lump = r2(total * (1 - (i.pagoUnicoInterestDiscount ?? 0)));
    warnings.push('Pagamento único: pela norma (RD 1044/1985 art. 1.2) o valor é o atual, descontado o interés básico del Banco de España. Essa taxa não foi encontrada; aqui o desconto é 0% salvo indicação.');
    notes.push('Pagamento único: pedir ANTES do alta no RETA; iniciar a atividade em até 1 mês depois de receber (RD 1044/1985 art. 4.1); exige ≥ 3 mensalidades pendentes e não ter usado o direito nos 4 anos anteriores (art. 2); isento de IRPF se aplicado à atividade e mantida 5 anos, sem limite de valor (LIRPF 7.n, texto atual). Não modelado: o SEPE devolve parte da cuota de autônomo durante o período que a prestação duraria (art. 4.2).');
    notes.push(`Referência mensal sem capitalizar: ${fixed.amount.toFixed(2)} € (limites ${fixed.min}–${fixed.max} €).`);
    return { gross: lump, monthsPaid: 0, monthly, lumpSum: lump, lumpSumTaxExempt: true, warnings, notes };
  }

  // compatible / paro mensal
  let days = i.daysAlreadyPaid, overlapDays = 0, remaining = i.remainingDays, gross = 0;
  const em = i.employeeMonths ?? [], am = i.retaMonths ?? [];
  for (let m = 0; m < 12; m++) {
    if (!i.months[m]) continue;
    if (em[m]) { warnings.push(`Mês ${m + 1}: paro é incompatível com trabalho por conta alheia — ignorado.`); continue; }
    if (remaining <= 0) { warnings.push(`Mês ${m + 1}: prestação esgotada.`); break; }
    const isAut = !!am[m];
    if (isAut && overlapDays + 30 > u.compatibilityMaxDays) { warnings.push(`Mês ${m + 1}: compatibilidade com autônomo limitada a ${u.compatibilityMaxDays} dias — paro suspenso.`); continue; }
    const mm = Math.min(30, remaining);
    const a = i.fixedMonthlyAmount != null ? { amount: i.fixedMonthlyAmount, pct: 0 } : paroMonthlyAmount(i.year, i.baseReguladoraMonthly, i.children, days);
    const amount = r2(a.amount * mm / 30);
    monthly.push({ month: m + 1, amount, pctOfBase: a.pct });
    gross += amount; days += mm; remaining -= mm; if (isAut) overlapDays += mm;
  }
  if (overlapDays > 0) notes.push(`Compatibilidade (SEPE): 100% da prestação enquanto autônomo, até ${u.compatibilityMaxDays} dias; pedir em 15 dias do início da atividade; sem desconto de cotização; IRPF sim.`);
  return { gross: r2(gross), monthsPaid: monthly.length, monthly, lumpSum: 0, lumpSumTaxExempt: false, warnings, notes };
}
