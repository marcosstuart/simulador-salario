import { calcCombined, type CombinedResult, type Invoice, type Expense } from '@sim/engine';
import { t, monthsLabel, eur } from './i18n';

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
    ? t('Você perde a Lei Beckham ao virar autônomo. Quem se registra como autônomo sai do regime naquele mesmo ano e não pode voltar. Por isso o imposto deste cenário foi calculado pela tabela normal: {a} no ano. Só com o emprego e a Lei Beckham, seria {b}.', { a: eur(r.irpfTotal), b: eur(r.irpfIfBeckhamKept ?? 0) })
    : t('A Lei Beckham não vale para quem trabalha como autônomo. O imposto deste cenário foi calculado pela tabela normal, e quem sai do regime não pode voltar.') });
  if (i.paro.on && !lump && np === 0) notes.push({ tone: 'warn', text: t('O seguro-desemprego não entrou na conta: ele não pode ser recebido junto com um emprego, e o emprego já ocupa o ano todo.') });
  else if (i.paro.on && !lump && np < i.paro.months) notes.push({ tone: 'info', text: np === 1 ? t('Só 1 mês de seguro-desemprego coube neste ano (o resto fica para o ano seguinte).') : t('Só {n} meses de seguro-desemprego couberam neste ano (o resto fica para o ano seguinte).', { n: np }) });
  if (paidParo.length < np) notes.push({ tone: 'warn', text: t('O seguro-desemprego junto com o trabalho de autônomo vale por no máximo 9 meses. Contei {m}.', { m: monthsLabel(paidParo.length) }) });
  if (r.overlapMonths > 0) notes.push({ tone: 'info', text: t('Em {m} você é empregado e autônomo ao mesmo tempo. Isso é permitido', { m: monthsLabel(r.overlapMonths) }) + (r.pluriactividadRefund > 0 ? t('; parte da previdência paga em dobro volta para você no ano seguinte') : '') + '.' });
  if (ne + np + na < 12 && ne + np + na > 0) notes.push({ tone: 'info', text: 12 - (ne + np + na) === 1 ? t('1 mês fica sem renda neste cenário.') : t('{n} meses ficam sem renda neste cenário.', { n: 12 - Math.min(12, ne + np + na) }) });
  if (na > 0 && ['CN', 'CE', 'ML'].includes(i.region)) notes.push({ tone: 'warn', text: t('Canárias, Ceuta e Melilla têm um imposto próprio no lugar do IVA. A parte de IVA desta simulação não vale para você.') });

  const reasons: string[] = [];
  let confidence: Output['confidence'] = 'alta';
  if (na > 0 || np > 0 || lump) confidence = 'media';
  if (na > 0 && i.aut.costMode === 'estimate') reasons.push(t('Os gastos do negócio são uma estimativa do simulador, não um número seu.'));
  if (na > 0) reasons.push(t('O imposto do autônomo depende do que você realmente faturar e gastar.'));
  if (na > 0 && r.difficultJustification.provisional) { confidence = confidence === 'alta' ? 'media' : confidence; reasons.push(t('Contei um desconto de 10% (até 3.000 €) sobre o lucro de autônomo, previsto num decreto de novembro de 2026 que o Congresso ainda não confirmou. Se não for confirmado, o imposto sobe algumas centenas de euros.')); }
  if (np > 0) reasons.push(t('Não considerei imposto retido pelo SEPE sobre o seguro-desemprego; ele é acertado na declaração.'));
  if (lump) { notes.push({ tone: 'warn', text: t('Receber o seguro-desemprego de uma vez tem condições: o SEPE só paga o que você comprovar que vai investir no negócio, e o pedido precisa ser feito antes de se registrar como autônomo. Confirme no SEPE antes de contar com o valor.') }); confidence = 'indicativa'; reasons.push(t('O pagamento único do seguro-desemprego está simplificado: na prática o SEPE paga de uma vez só o que você comprovar como investimento.')); }
  if (r.beckhamLost) { confidence = 'media'; reasons.push(t('Quem sai da Lei Beckham perde o regime no ano inteiro (regulamento do imposto, art. 118), e foi assim que calculei. A lei abre exceção para atividade de empreendedor, empresas emergentes e pesquisa e inovação, que não simulei.')); }
  if (i.beckham && !r.beckhamLost) { if (confidence === 'alta') confidence = 'media'; reasons.push(t('Na Lei Beckham, rendas de fora da Espanha e de investimentos não entram nesta conta. Calculei 24% sobre o salário bruto, sem descontar a previdência: é o que o texto da lei indica, mas nenhuma frase diz isso com todas as letras. Confirme com um contador.')); }
  if (na > 0 && ['CN', 'CE', 'ML'].includes(i.region)) confidence = 'indicativa';
  if (['PV', 'NC'].includes(i.region)) { confidence = 'indicativa'; reasons.push(t('País Basco e Navarra têm imposto de renda próprio, que o simulador não calcula. Usei a regra geral só como aproximação.')); }
  else if (['CE', 'ML'].includes(i.region)) reasons.push(t('Contei a dedução de 60% do imposto que Ceuta e Melilla dão a quem mora lá, supondo que todo o seu rendimento é obtido na cidade. Se parte vier de fora, o imposto é maior.'));
  else if (i.region === 'IB') reasons.push(t('A tabela de imposto das Ilhas Baleares foi conferida com a lei regional de 2026. Os mínimos pessoais da região são cálculo meu a partir do aumento de 10% previsto na lei (diferença de poucos euros). Não considerei deduções regionais.'));
  else reasons.push(t('A tabela de imposto e o mínimo pessoal da sua região foram conferidos com a lei regional de 2026. Não considerei deduções regionais (aluguel, nascimento etc.).'));
  if (ne > 0 && i.emp.contract === 'temporal' && ne < 12) reasons.push(t('Em contrato de menos de um ano a empresa retém no mínimo 2% de imposto por mês (já contei). Se o imposto real for menor, a diferença volta na declaração; o total do ano não muda.'));
  if (na > 0 && i.aut.firstTime) reasons.push(t('O valor da tarifa de estreante em 2026 (cerca de 89 € por mês) é uma estimativa: nenhuma norma publicada fixa esse número. O erro máximo é de uns 100 € por ano.'));
  if (i.children > 0) reasons.push(t('Considerei que os filhos contam 100% para você e que não há outras deduções (aluguel, hipoteca, deficiência).'));

  const names: Record<Kind, string> = { emp: t('Meses com emprego'), aut: t('Meses como autônomo'), both: t('Meses com emprego e como autônomo'), paro: t('Meses com seguro-desemprego'), autparo: t('Meses como autônomo, com seguro-desemprego'), none: t('Meses sem renda') };
  const phases: Output['phases'] = [];
  for (const k of ['emp', 'both', 'paro', 'autparo', 'aut', 'none'] as Kind[]) {
    const idx = kinds.map((x, j) => (x === k ? j : -1)).filter((j) => j >= 0);
    if (!idx.length) continue;
    const normal = idx.filter((j) => !extraMonths.includes(j)), extra = idx.filter((j) => extraMonths.includes(j));
    const avg = (a: number[]) => a.reduce((t, j) => t + monthly[j], 0) / a.length;
    if (normal.length) phases.push({ label: extra.length ? t('Mês normal, {x}', { x: names[k].replace(/^Meses /, '').replace(/^Months /, '') }) : names[k], months: normal.length, value: avg(normal) });
    if (extra.length) phases.push({ label: extra.length === 2 && extra.includes(5) && extra.includes(11) ? t('Mês com pagamento extra (junho e dezembro)') : t('Mês com pagamento extra'), months: extra.length, value: avg(extra) });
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
