import { calcCombined, type CombinedResult, type Invoice, type Expense } from '@sim/engine';

export type Client = 'es' | 'pv' | 'ab';
export interface Inputs {
  region: string; children: number; beckham: boolean;
  emp: { on: boolean; mode: 'year' | 'month'; amount: number; months: number; payments: 12 | 14; contract: 'indefinido' | 'temporal' };
  aut: {
    on: boolean; mode: 'year' | 'month' | 'invoice'; amount: number; months: number;
    invoices: { n: number; net: number; client: Client }[]; firstTime: boolean;
    costMode: 'estimate' | 'month' | 'year'; costLevel: 10 | 20 | 35; costAmount: number; pctAbroad: number; pctPrivate: number;
  };
  paro: { on: boolean; amount: number; months: number; lump: boolean };
}

export const DEFAULTS: Inputs = {
  region: 'MD', children: 0, beckham: false,
  emp: { on: true, mode: 'year', amount: 100000, months: 12, payments: 12, contract: 'indefinido' },
  aut: { on: false, mode: 'year', amount: 100000, months: 12, invoices: [{ n: 10, net: 10000, client: 'es' }], firstTime: true, costMode: 'estimate', costLevel: 10, costAmount: 0, pctAbroad: 0, pctPrivate: 0 },
  paro: { on: false, amount: 1400, months: 6, lump: false },
};

export type Kind = 'emp' | 'aut' | 'both' | 'paro' | 'autparo' | 'none';
export interface Note { tone: 'info' | 'warn' | 'alert'; text: string }
export interface Output {
  r: CombinedResult; kinds: Kind[]; monthly: number[];
  gross: number; ss: number; irpf: number; net: number; refund: number;
  afterYear: number;      // >0 recebe de volta na declaração; <0 paga
  iva: number;            // IVA a repassar no ano
  costsYear: number; revenueYear: number; retaFeeMonthly: number; nEmp: number; nAut: number; nParo: number;
  confidence: 'alta' | 'media' | 'indicativa'; reasons: string[]; notes: Note[];
  phases: { label: string; months: number; value: number }[];   // o que cai na conta em cada tipo de mês
  lumpSum: number; taxableWork: number; taxableActivity: number; retentionRate: number;
  year2?: { net: number; feeMonthly: number };                  // mesmo cenário sem os descontos de estreante
  autDelta?: number;                                            // quanto o trabalho de autônomo acrescenta (ou tira) no ano
  beckhamOff: boolean;
}

const f0 = (n: number) => Math.round(n).toLocaleString('de-DE');
const CLIENT = { es: 'es_business', pv: 'es_private', ab: 'eu_business' } as const;

export function compute(i: Inputs, depth = 0): Output {
  const notes: Note[] = [];
  const ne = i.emp.on ? (i.emp.mode === 'year' ? 12 : i.emp.months) : 0;
  const na = i.aut.on ? (i.aut.mode === 'month' ? i.aut.months : 12) : 0;
  const np = i.paro.on && !(i.paro.lump && na > 0) ? Math.max(0, Math.min(i.paro.months, 12 - ne)) : 0;
  const emp = Array.from({ length: 12 }, (_, k) => k < ne);
  const paroM = Array.from({ length: 12 }, (_, k) => k >= ne && k < ne + np);
  const aut = Array.from({ length: 12 }, (_, k) => k >= 12 - na);
  const salary = i.emp.mode === 'year' ? i.emp.amount : i.emp.amount * i.emp.payments;

  const invTotal = i.aut.invoices.reduce((a, x) => a + x.n * x.net, 0);
  const perMonth = i.aut.mode === 'month' ? i.aut.amount : (i.aut.mode === 'year' ? i.aut.amount : invTotal) / Math.max(1, na);
  const revM = aut.map((on) => (on ? perMonth : 0));
  const costM = revM.map((v, k) => !aut[k] ? 0 : i.aut.costMode === 'estimate' ? v * i.aut.costLevel / 100 : i.aut.costMode === 'month' ? i.aut.costAmount : i.aut.costAmount / Math.max(1, na));

  const invoices: Invoice[] = []; const expenses: Expense[] = [];
  for (const q of [1, 2, 3, 4] as const) {
    const ks = [0, 1, 2].map((j) => (q - 1) * 3 + j);
    const nq = ks.filter((k) => aut[k]).length;
    if (!nq) continue;
    const total = ks.reduce((a, k) => a + revM[k], 0);
    if (i.aut.mode === 'invoice') {
      for (const x of i.aut.invoices) if (x.n * x.net > 0) invoices.push({ quarter: q, net: x.n * x.net * nq / na, client: CLIENT[x.client], kind: 'service' });
    } else if (total > 0) {
      const ab = Math.min(1, i.aut.pctAbroad / 100), pv = Math.min(i.aut.pctPrivate / 100, 1 - ab), es = 1 - ab - pv;
      if (es > 0) invoices.push({ quarter: q, net: total * es, client: 'es_business', kind: 'service' });
      if (pv > 0) invoices.push({ quarter: q, net: total * pv, client: 'es_private', kind: 'service' });
      if (ab > 0) invoices.push({ quarter: q, net: total * ab, client: 'eu_business', kind: 'service' });
    }
    const c = ks.reduce((a, k) => a + costM[k], 0);
    if (c > 0) expenses.push({ quarter: q, net: c });
  }

  const lump = i.paro.on && i.paro.lump && na > 0;
  const r = calcCombined({
    year: 2026, region: i.region, children: i.children, beckham: i.beckham, startReduction: na > 0 && i.aut.firstTime,
    employee: ne > 0 ? { grossAnnualFullYear: salary, payments: i.emp.payments, contract: i.emp.contract, months: emp, withholdOnActualPay: i.emp.contract === 'temporal' && ne < 12 } : undefined,
    reta: na > 0 ? { months: aut, tarifaPlanaMonths: i.aut.firstTime ? Math.min(12, na) : 0, activity: { invoices, expenses } } : undefined,
    paro: np > 0 || lump ? {
      mode: lump ? 'pago_unico' : 'compatible', baseReguladoraMonthly: i.paro.amount / 0.7, fixedMonthlyAmount: i.paro.amount,
      children: i.children, months: paroM, daysAlreadyPaid: 0, remainingDays: i.paro.months * 30,
    } : undefined,
  });

  const fr = r.freelance;
  const kinds: Kind[] = emp.map((e, k) => (e && aut[k] ? 'both' : e ? 'emp' : paroM[k] && aut[k] ? 'autparo' : aut[k] ? 'aut' : paroM[k] ? 'paro' : 'none'));
  const paidParo = r.paro?.monthly ?? [];
  const paroNoAut = paidParo.filter((m) => !aut[m.month - 1]).length;
  const empCash = r.employeeGross - r.employeeSS - r.employerWithheldIrpf;
  const monthly = kinds.map((_, k) => {
    let v = 0;
    if (emp[k]) v += empCash * (i.emp.payments === 14 ? 12 / 14 : 1) / ne;
    if (aut[k] && fr) {
      const q = Math.floor(k / 3), n = aut.slice(q * 3, q * 3 + 3).filter(Boolean).length, qr = fr.quarters[q];
      v += revM[k] - costM[k] - r.retaFeeAnnual / na - (qr.retained + qr.modelo130) / n;
    }
    const p = paidParo.find((m) => m.month === k + 1);
    if (p) v += p.amount - (aut[k] ? 0 : r.paroSS / Math.max(1, paroNoAut));
    return v;
  });
  const extraMonths: number[] = [];
  if (ne > 0 && i.emp.payments === 14) {
    // dois pagamentos extras: junho e dezembro; se não estiver empregado nesses meses, a parte proporcional sai no último mês de emprego
    for (const m of [5, 11]) { const k = emp[m] ? m : ne - 1; monthly[k] += empCash / 14; if (!extraMonths.includes(k)) extraMonths.push(k); }
  }
  const lumpSum = r.paro?.lumpSum ?? 0; // fica fora do mês a mês: aparece como linha própria

  const gross = r.employeeGross + (r.paro?.gross ?? 0) + (fr ? fr.revenue - fr.expenses + fr.ssFee : 0);
  const ss = r.employeeSS + r.retaFeeAnnual + r.paroSS;

  // ---- avisos em linguagem simples
  if (r.beckhamLost) notes.push({ tone: 'alert', text: r.employeeGross > 0
    ? `Você perde a Lei Beckham ao virar autônomo. Quem se registra como autônomo sai do regime naquele mesmo ano e não pode voltar. Por isso o imposto deste cenário foi calculado pela tabela normal: ${f0(r.irpfTotal)} € no ano. Só com o emprego e a Lei Beckham, seria ${f0(r.irpfIfBeckhamKept ?? 0)} €.`
    : 'A Lei Beckham não vale para quem trabalha como autônomo. O imposto deste cenário foi calculado pela tabela normal, e quem sai do regime não pode voltar.' });
  if (i.paro.on && !lump && np === 0) notes.push({ tone: 'warn', text: 'O seguro-desemprego não entrou na conta: ele não pode ser recebido junto com um emprego, e o emprego já ocupa o ano todo.' });
  else if (i.paro.on && !lump && np < i.paro.months) notes.push({ tone: 'info', text: `Só ${np} ${np === 1 ? 'mês' : 'meses'} de seguro-desemprego ${np === 1 ? 'coube' : 'couberam'} neste ano (o resto fica para o ano seguinte).` });
  if (paidParo.length < np) notes.push({ tone: 'warn', text: `O seguro-desemprego junto com o trabalho de autônomo vale por no máximo 9 meses. Contei ${paidParo.length} ${paidParo.length === 1 ? 'mês' : 'meses'}.` });
  if (r.overlapMonths > 0) notes.push({ tone: 'info', text: `Em ${r.overlapMonths} ${r.overlapMonths === 1 ? 'mês' : 'meses'} você é empregado e autônomo ao mesmo tempo. Isso é permitido${r.pluriactividadRefund > 0 ? '; parte da previdência paga em dobro volta para você no ano seguinte' : ''}.` });
  if (ne + np + na < 12 && ne + np + na > 0) notes.push({ tone: 'info', text: `${12 - Math.min(12, ne + np + na)} ${12 - (ne + np + na) === 1 ? 'mês fica' : 'meses ficam'} sem renda neste cenário.` });
  if (na > 0 && ['CN', 'CE', 'ML'].includes(i.region)) notes.push({ tone: 'warn', text: 'Canárias, Ceuta e Melilla têm um imposto próprio no lugar do IVA. A parte de IVA desta simulação não vale para você.' });

  const reasons: string[] = [];
  let confidence: Output['confidence'] = 'alta';
  if (na > 0 || np > 0 || lump) confidence = 'media';
  if (na > 0 && i.aut.costMode === 'estimate') reasons.push('Os gastos do negócio são uma estimativa do simulador, não um número seu.');
  if (na > 0) reasons.push('O imposto do autônomo depende do que você realmente faturar e gastar.');
  if (na > 0 && r.difficultJustification.provisional) { confidence = confidence === 'alta' ? 'media' : confidence; reasons.push('Contei um desconto de 10% (até 3.000 €) sobre o lucro de autônomo, previsto num decreto de novembro de 2026 que o Congresso ainda não confirmou. Se não for confirmado, o imposto sobe algumas centenas de euros.'); }
  if (np > 0) reasons.push('Não considerei imposto retido pelo SEPE sobre o seguro-desemprego; ele é acertado na declaração.');
  if (lump) { notes.push({ tone: 'warn', text: 'Receber o seguro-desemprego de uma vez tem condições: o SEPE só paga o que você comprovar que vai investir no negócio, e o pedido precisa ser feito antes de se registrar como autônomo. Confirme no SEPE antes de contar com o valor.' }); confidence = 'indicativa'; reasons.push('O pagamento único do seguro-desemprego está simplificado: na prática o SEPE paga de uma vez só o que você comprovar como investimento.'); }
  if (r.beckhamLost) { confidence = 'indicativa'; reasons.push('Perder a Lei Beckham tem regras de transição que não simulei em detalhe.'); }
  if (i.beckham && !r.beckhamLost) reasons.push('Na Lei Beckham, rendas de fora da Espanha e de investimentos não entram nesta conta.');
  if (na > 0 && ['CN', 'CE', 'ML'].includes(i.region)) confidence = 'indicativa';
  const REGION_OK = ['MD', 'CT', 'AN', 'VC'];
  if (['PV', 'NC'].includes(i.region)) { confidence = 'indicativa'; reasons.push('País Basco e Navarra têm imposto de renda próprio, que o simulador não calcula. Usei a regra geral só como aproximação.'); }
  else if (i.region === 'VC') reasons.push('A tabela de imposto da Comunidade Valenciana é a de 2026, conferida na lei. Falta aplicar o mínimo pessoal da região, que muda o imposto em poucas dezenas de euros.');
  else if (REGION_OK.includes(i.region)) reasons.push('Para a sua região, o Ministério da Fazenda informa que a tabela de imposto de 2026 é igual à de 2025, que foi a que usei. Não li a lei regional.');
  else { if (confidence === 'alta') confidence = 'media'; reasons.push('Para a sua região usei a tabela de imposto de 2025 e não conferi a lei regional de 2026. O imposto pode variar algumas dezenas de euros.'); }
  if (r.employeeGross > 61214) { if (confidence === 'alta') confidence = 'media'; reasons.push('Acima de cerca de 61.000 € por ano existe uma contribuição extra pequena para a previdência (de 0,19% a 0,24% do que passa do teto). Não incluí.'); }
  if (ne > 0 && (ne < 12 || i.emp.contract === 'temporal')) reasons.push('Em contratos de menos de um ano a empresa desconta no mínimo 2% de imposto por mês. Isso muda o valor mês a mês, não o total do ano.');
  if (na > 0 && i.aut.firstTime) reasons.push('O valor da tarifa de estreante em 2026 (cerca de 89 € por mês) é uma estimativa: nenhuma norma publicada fixa esse número. O erro máximo é de uns 100 € por ano.');
  if (i.children > 0) reasons.push('Considerei que os filhos contam 100% para você e que não há outras deduções (aluguel, hipoteca, deficiência).');

  const names: Record<Kind, string> = { emp: 'com emprego', aut: 'como autônomo', both: 'com emprego e como autônomo', paro: 'com seguro-desemprego', autparo: 'como autônomo, com seguro-desemprego', none: 'sem renda' };
  const phases: Output['phases'] = [];
  for (const k of ['emp', 'both', 'paro', 'autparo', 'aut', 'none'] as Kind[]) {
    const idx = kinds.map((x, j) => (x === k ? j : -1)).filter((j) => j >= 0);
    if (!idx.length) continue;
    const normal = idx.filter((j) => !extraMonths.includes(j)), extra = idx.filter((j) => extraMonths.includes(j));
    const avg = (a: number[]) => a.reduce((t, j) => t + monthly[j], 0) / a.length;
    if (normal.length) phases.push({ label: extra.length ? `Mês normal, ${names[k]}` : `Meses ${names[k]}`, months: normal.length, value: avg(normal) });
    if (extra.length) phases.push({ label: `Mês com pagamento extra${extra.length === 2 && extra.includes(5) && extra.includes(11) ? ' (junho e dezembro)' : ''}`, months: extra.length, value: avg(extra) });
  }
  let year2: Output['year2']; let autDelta: number | undefined;
  if (depth === 0 && na > 0) {
    if (i.aut.firstTime) { const y = compute({ ...i, aut: { ...i.aut, firstTime: false } }, 1); year2 = { net: y.net, feeMonthly: y.retaFeeMonthly }; }
    if (ne > 0 || np > 0) autDelta = r.netAfterSettlement - compute({ ...i, aut: { ...i.aut, on: false } }, 1).net;
  }
  return {
    r, kinds, monthly, gross, ss, irpf: r.irpfTotal, net: r.netAfterSettlement, refund: r.pluriactividadRefund,
    afterYear: -r.rentaSettlement + r.pluriactividadRefund, iva: fr?.ivaToPayYear ?? 0,
    costsYear: costM.reduce((a, v) => a + v, 0), revenueYear: revM.reduce((a, v) => a + v, 0),
    retaFeeMonthly: na > 0 ? r.retaFeeAnnual / na : 0, nEmp: ne, nAut: na, nParo: paidParo.length,
    confidence, reasons, notes, phases, year2, autDelta, beckhamOff: r.beckhamLost, lumpSum, taxableWork: r.workNet, taxableActivity: r.activityNet,
    retentionRate: fr && fr.revenue > 0 ? fr.retainedTotal / Math.max(1, invoices.filter((x) => x.client === 'es_business').reduce((a, x) => a + x.net, 0)) : 0,
  };
}
