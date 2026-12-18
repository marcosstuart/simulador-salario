import { loadRules } from '@sim/rules';

export type ClientType = 'es_business' | 'es_private' | 'eu_business' | 'noneu_business' | 'eu_private' | 'noneu_private';
export type Treatment =
  | 'sujeta'                 // IVA español repercutido
  | 'no_sujeta_art69'        // servicio B2B a cliente fuera de España (lugar = destinatario)
  | 'exenta_exportacion'     // art. 21 LIVA (bienes fuera da UE)
  | 'exenta_intracomunitaria'; // art. 25 LIVA (bienes a empresa UE)
export interface Invoice {
  quarter: 1 | 2 | 3 | 4; net: number; client: ClientType;
  kind: 'service' | 'goods'; ivaRate?: number; label?: string;
  paidQuarter?: 1 | 2 | 3 | 4 | null; // quando o cliente paga; omitido = mesmo trimestre; null = não pago no ano
}
export interface Expense { quarter: 1 | 2 | 3 | 4; net: number; ivaRate?: number; deductibleVat?: boolean; paidQuarter?: 1 | 2 | 3 | 4 | null }

export interface InvoiceOutcome {
  treatment: Treatment; ivaRate: number; iva: number; retention: number; clientPays: number; notes: string[];
}

const r2 = (n: number) => Math.round(n * 100) / 100;

export function classifyInvoice(inv: Invoice, ctx: { professional: boolean; retentionRate: number; generalIva: number }): InvoiceOutcome {
  const notes: string[] = [];
  let treatment: Treatment = 'sujeta';
  const abroadBiz = inv.client === 'eu_business' || inv.client === 'noneu_business';
  if (inv.kind === 'service') {
    if (abroadBiz) {
      treatment = 'no_sujeta_art69';
      notes.push('Fatura sem IVA: serviço B2B localizado no país do cliente (art. 69.Uno.1º LIVA).');
      if (inv.client === 'eu_business') notes.push('Cliente UE: inversão do sujeito passivo; exige ROI e modelo 349 (informativo).');
    } else if (inv.client === 'eu_private' || inv.client === 'noneu_private') {
      notes.push('B2C a cliente estrangeiro: regra geral = IVA espanhol (art. 69.Uno.2º). Exceção: serviços eletrónicos/telecom/rádio-TV e vendas à distância a particulares da UE acima de 10.000 €/ano (soma) tributam no país do cliente via OSS; outras exceções no art. 70.');
    }
  } else {
    if (inv.client === 'noneu_business' || inv.client === 'noneu_private') {
      treatment = 'exenta_exportacion'; notes.push('Exportação de bens: isenta (art. 21 LIVA); IVA suportado continua dedutível (art. 94).');
    } else if (inv.client === 'eu_business') {
      treatment = 'exenta_intracomunitaria'; notes.push('Entrega intracomunitária: isenta (art. 25) se cliente tem NIF-IVA e você está no ROI; modelo 349.');
    } else if (inv.client === 'eu_private') notes.push('Venda à distância a particular UE: pode exigir IVA do país de destino (OSS).');
  }
  const ivaRate = treatment === 'sujeta' ? (inv.ivaRate ?? ctx.generalIva) : 0;
  const iva = r2(inv.net * ivaRate);
  const retention = ctx.professional && inv.kind === 'service' && inv.client === 'es_business' ? r2(inv.net * ctx.retentionRate) : 0;
  if (retention) notes.push(`Cliente espanhol (empresa) retém ${(ctx.retentionRate * 100).toFixed(0)}% de IRPF sobre a base, não sobre o IVA.`);
  return { treatment, ivaRate, iva, retention, clientPays: r2(inv.net + iva - retention), notes };
}

export interface FreelanceInput {
  year: number; invoices: Invoice[]; expenses: Expense[];
  professional?: boolean;           // atividade profissional (retenção em fatura)
  newActivity?: boolean;            // 7% (ano de início e 2 seguintes)
  ssFeeAnnual: number;              // cuotas RETA pagas no ano (dedutíveis)
  ssFeeShareByQuarter?: [number, number, number, number]; // pesos (ex.: meses ativos por trimestre); padrão = igual
  priorYearRetainedShare?: number;  // 0..1 — dispensa do 130 se >= 70%
  cashBasis?: boolean;              // Régimen especial del criterio de caja (LIVA 163 terdecies): IVA no cobro/pagamento
}
export interface QuarterResult {
  quarter: 1 | 2 | 3 | 4; revenue: number; expenses: number;
  ivaCharged: number; ivaDeductible: number; modelo303: number; // >0 pagar, <0 compensar/devolver
  retained: number; modelo130: number; cashCollected: number; due303: string; due130: string;
}
export interface FreelanceResult {
  quarters: QuarterResult[]; revenue: number; expenses: number; ssFee: number; netYieldBeforeTax: number;
  retainedTotal: number; modelo130Exempt: boolean; ivaToPayYear: number; notes: string[]; warnings: string[];
}

export function calcFreelance(i: FreelanceInput): FreelanceResult {
  const rules = loadRules(i.year);
  const m = rules.taxMisc;
  if (!m) throw new Error(`No tax-misc rules for ${i.year}`);
  const warnings: string[] = [];
  if (m.status !== 'confirmed') warnings.push(`tax-misc rules for ${i.year} are ${m.status}`);
  const notes = new Set<string>();
  const ret = i.newActivity ? m.withholding.professionalNew : m.withholding.professional;
  const professional = i.professional ?? true;
  const exempt130 = (i.priorYearRetainedShare ?? 0) >= m.paymentOnAccount.exemptIfPriorYearRetainedShare;

  const qs: QuarterResult[] = [];
  let cumNet = 0, cumRet = 0, paid130 = 0;
  const w = i.ssFeeShareByQuarter ?? [1, 1, 1, 1];
  const wSum = w.reduce((a, b) => a + b, 0) || 1;
  for (const q of [1, 2, 3, 4] as const) {
    let revenue = 0, ivaCharged = 0, retained = 0, cash = 0, expenses = 0, ivaDed = 0;
    const paidQ = (x: { quarter: 1 | 2 | 3 | 4; paidQuarter?: 1 | 2 | 3 | 4 | null }) => (x.paidQuarter === undefined ? x.quarter : x.paidQuarter);
    for (const inv of i.invoices) {
      const o = classifyInvoice(inv, { professional, retentionRate: ret, generalIva: m.iva.general });
      const pq = paidQ(inv);
      if (inv.quarter === q) { revenue += inv.net; o.notes.forEach((n) => notes.add(n)); if (!i.cashBasis) ivaCharged += o.iva; }
      if (pq === q) { retained += o.retention; cash += o.clientPays; if (i.cashBasis) ivaCharged += o.iva; }
      if (inv.quarter === q && pq !== q && pq !== inv.quarter) {
        notes.add(pq === null ? 'Fatura não cobrada no ano: IVA devengado (salvo regime de caixa) e IRPF sobre o rendimento já contam.' : '');
      }
    }
    for (const e of i.expenses) {
      const pq = paidQ(e);
      if (e.quarter === q) expenses += e.net;
      const vatQ = i.cashBasis ? pq : e.quarter;
      if (vatQ === q && e.deductibleVat !== false) ivaDed += e.net * (e.ivaRate ?? m.iva.general);
    }
    expenses = r2(expenses + (i.ssFeeAnnual * w[q - 1]) / wSum);
    cumNet += revenue - expenses; cumRet += retained;
    const due130 = exempt130 ? 0 : Math.max(0, r2(m.paymentOnAccount.rate * Math.max(0, cumNet) - cumRet - paid130));
    paid130 += due130;
    qs.push({
      quarter: q, revenue: r2(revenue), expenses, ivaCharged: r2(ivaCharged), ivaDeductible: r2(ivaDed),
      modelo303: r2(ivaCharged - ivaDed), retained: r2(retained), modelo130: due130, cashCollected: r2(cash),
      due303: m.filingDeadlines[`q${q}`], due130: m.filingDeadlines[`q${q}`],
    });
  }
  const revenue = r2(qs.reduce((a, q) => a + q.revenue, 0));
  const expenses = r2(qs.reduce((a, q) => a + q.expenses, 0));
  if (exempt130) notes.add('Modelo 130 dispensado: ≥70% dos ingressos do ano anterior tiveram retenção (RIRPF art. 109).');
  if (i.cashBasis) notes.add('Regime de caixa (art. 163 terdecies LIVA): IVA devengado ao cobrar; se não cobrar, devenga em 31/dez do ano seguinte.');
  notes.add('IVA cobrado dos clientes NÃO é seu: é repassado à Hacienda (modelo 303) e não entra no líquido.');
  return {
    quarters: qs, revenue, expenses, ssFee: i.ssFeeAnnual, netYieldBeforeTax: r2(revenue - expenses),
    retainedTotal: r2(qs.reduce((a, q) => a + q.retained, 0)), modelo130Exempt: exempt130,
    ivaToPayYear: r2(qs.reduce((a, q) => a + q.modelo303, 0)), notes: [...notes].filter(Boolean), warnings,
  };
}
