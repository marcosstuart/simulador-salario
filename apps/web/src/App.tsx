import React, { useEffect, useMemo, useState } from 'react';
import { compute, DEFAULTS, type Client, type Inputs, type Output } from './model';
import { t, n0, eur, monthsLabel, getLang, setLang, techText, type Lang } from './i18n';

const REGIONS: [string, string][] = [
  ['MD', 'Madrid'], ['CT', 'Catalunha'], ['AN', 'Andaluzia'], ['VC', 'Comunidade Valenciana'], ['GA', 'Galiza'], ['IB', 'Ilhas Baleares'],
  ['CN', 'Canárias'], ['AR', 'Aragão'], ['AS', 'Astúrias'], ['CB', 'Cantábria'], ['CM', 'Castela-La Mancha'], ['CL', 'Castela e Leão'],
  ['EX', 'Extremadura'], ['MC', 'Múrcia'], ['RI', 'La Rioja'], ['CE', 'Ceuta'], ['ML', 'Melilla'],
]; // o nome em português é a chave de tradução
const MONTHS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
type Unit = 'month' | 'year';
interface Sc { id: number; name: string; inputs: Inputs }

// ---------- peças pequenas
function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} className="switch" onClick={() => onChange(!on)} />;
}
function Seg<T extends string>({ value, onChange, opts, label }: { value: T; onChange: (v: T) => void; opts: [T, string][]; label: string }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {opts.map(([v, l]) => <button type="button" key={v} aria-pressed={value === v} onClick={() => onChange(v)}>{l}</button>)}
    </div>
  );
}
function Stepper({ value, onChange, min, max, unit, label }: { value: number; onChange: (n: number) => void; min: number; max: number; unit: (n: number) => string; label: string }) {
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button type="button" aria-label={t('Menos: {label}', { label })} disabled={value <= min} onClick={() => onChange(Math.max(min, value - 1))}>−</button>
      <span className="val num">{unit(value)}</span>
      <button type="button" aria-label={t('Mais: {label}', { label })} disabled={value >= max} onClick={() => onChange(Math.min(max, value + 1))}>+</button>
    </div>
  );
}
function Money({ id, value, onChange, unit, small }: { id: string; value: number; onChange: (n: number) => void; unit: string; small?: boolean }) {
  return (
    <div className={`money${small ? ' sm' : ''}`}>
      <input id={id} inputMode="numeric" autoComplete="off" className="num" placeholder="0" value={value ? n0(value) : ''}
        onChange={(e) => onChange(Math.min(99999999, Number(e.target.value.replace(/\D/g, '')) || 0))} onFocus={(e) => e.target.select()} />
      <span className="unit">{unit}</span>
    </div>
  );
}
/** Pergunta com "?" que abre uma explicação curta, em linguagem simples. */
function Help({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return { open, button: <button type="button" className="q" aria-expanded={open} aria-controls={id} aria-label={t('O que é: {label}', { label })} onClick={() => setOpen(!open)}>?</button>, panel: open ? <div id={id} className="hint">{children}</div> : null };
}
function Field({ id, cap, help, children }: { id: string; cap: string; help?: React.ReactNode; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="field">
      <div className="cap"><label htmlFor={id}>{cap}</label>
        {help && <button type="button" className="q" aria-expanded={open} aria-label={t('O que é: {label}', { label: cap })} onClick={() => setOpen(!open)}>?</button>}</div>
      {children}
      {open && <div className="small muted">{help}</div>}
    </div>
  );
}

// ---------- entradas
function Editor({ v, set, o }: { v: Inputs; set: (i: Inputs) => void; o: Output }) {
  const emp = (p: Partial<Inputs['emp']>) => set({ ...v, emp: { ...v.emp, ...p } });
  const aut = (p: Partial<Inputs['aut']>) => set({ ...v, aut: { ...v.aut, ...p } });
  const paro = (p: Partial<Inputs['paro']>) => set({ ...v, paro: { ...v.paro, ...p } });
  const beck = Help({ id: 'h-beckham', label: t('Lei Beckham'), children: <>{t('Regime especial para quem se mudou para a Espanha a trabalho e pediu a adesão: paga 24% fixo de imposto sobre o salário (até 600.000 €), sem as deduções normais. Vale no ano da mudança e nos 5 seguintes.')} <b>{t('Não combina com ser autônomo comum')}</b> {t('(a lei só abre exceção para atividade de empreendedor, empresas emergentes e pesquisa e inovação, que o simulador não trata). Se você não pediu, deixe desligado.')}</> });
  const reg = Help({ id: 'h-region', label: t('Onde você mora'), children: <>{t('Cada região da Espanha cobra uma parte do imposto de renda com tabela própria, então o resultado muda um pouco. País Basco e Navarra têm sistema à parte e não estão aqui.')}</> });
  const kids = Help({ id: 'h-kids', label: t('Filhos'), children: <>{t('Filhos menores de 25 anos que moram com você e ganham pouco reduzem seu imposto.')}</> });
  const [empMore, setEmpMore] = useState(false);
  const [autMore, setAutMore] = useState(false);
  const invTotal = v.aut.invoices.reduce((a, x) => a + x.n * x.net, 0);

  const switchEmp = (m: 'year' | 'month') => {
    if (m === v.emp.mode) return;
    emp({ mode: m, amount: m === 'year' ? Math.round(v.emp.amount * v.emp.payments) : Math.round((v.emp.amount / v.emp.payments) * 100) / 100 });
  };
  const switchAut = (m: 'year' | 'month' | 'invoice') => {
    if (m === v.aut.mode) return;
    const year = v.aut.mode === 'year' ? v.aut.amount : v.aut.mode === 'month' ? v.aut.amount * v.aut.months : invTotal;
    aut({ mode: m, amount: m === 'invoice' ? v.aut.amount : (m === 'year' ? Math.round(year) : Math.round((year / Math.max(1, v.aut.months)) * 100) / 100) });
  };

  return (
    <div className="stack">
      <div>
        <div className="group-title">{t('Sobre você')}</div>
        <div className="group">
          <div className="row"><span className="label"><label htmlFor="region">{t('Onde você mora')}</label>{reg.button}</span>
            <select id="region" className="plain" value={v.region} onChange={(e) => set({ ...v, region: e.target.value })}>{REGIONS.map(([c, n]) => <option key={c} value={c}>{t(n)}</option>)}</select></div>
          {reg.panel}
          <div className="row"><span className="label">{t('Filhos que dependem de você')}{kids.button}</span>
            <Stepper label={t('Filhos')} value={v.children} min={0} max={6} onChange={(n) => set({ ...v, children: n })} unit={(n) => String(n)} /></div>
          {kids.panel}
          <div className="row"><span className="label">{t('Lei Beckham')}{beck.button}{o.beckhamOff && <span className="small" style={{ color: 'var(--alert-ink)' }}>{t('sem efeito com autônomo')}</span>}</span>
            <Switch label={t('Lei Beckham')} on={v.beckham} onChange={(b) => set({ ...v, beckham: b })} /></div>
          {beck.panel}
        </div>
      </div>

      <div>
        <div className="group-title">{t('O que você espera ganhar')}</div>
        <div className="stack" style={{ gap: 12 }}>
          {/* Emprego */}
          <div className="group">
            <div className="row"><span className="label"><b>{t('Emprego')}</b><span className="muted small">{t('contrato com uma empresa')}</span></span>
              <Switch label={t('Emprego')} on={v.emp.on} onChange={(b) => emp({ on: b })} /></div>
            {v.emp.on && (
              <div className="sub">
                <div className="line"><Seg label={t('Período do salário')} value={v.emp.mode} onChange={switchEmp} opts={[['year', t('Por ano')], ['month', t('Por mês')]]} /></div>
                <Field id="emp-amount" cap={v.emp.mode === 'year' ? t('Salário bruto por ano') : t('Salário bruto por mês')} help={<>{t('Bruto é o valor do contrato, antes de qualquer desconto. Eu calculo os descontos.')}</>}>
                  <Money id="emp-amount" value={v.emp.amount} onChange={(n) => emp({ amount: n })} unit={v.emp.mode === 'year' ? t('€ / ano') : t('€ / mês')} />
                </Field>
                {v.emp.amount === 100000 && v.emp.mode === 'year' && <p className="small muted">{t('Valor de exemplo. Toque no número e troque pelo seu.')}</p>}
                <div className="line"><span>{t('Em quantos pagamentos por ano')}</span><Seg label={t('Pagamentos por ano')} value={String(v.emp.payments) as '12' | '14'} onChange={(p) => emp({ payments: Number(p) as 12 | 14 })} opts={[['12', '12'], ['14', '14']]} /></div>
                <p className="small muted">{v.emp.mode === 'month' ? t('Se o contrato fala em 14 pagamentos, o valor por mês é o de cada pagamento. Total no ano: {total}.', { total: eur(v.emp.amount * v.emp.payments) }) : t('Muitas empresas na Espanha pagam em 14 vezes: os 12 meses e dois extras, em junho e dezembro. Veja no contrato.')}</p>
                {v.emp.mode === 'month' && <div className="line"><span>{t('Durante quantos meses do ano')}</span><Stepper label={t('Meses de emprego')} value={v.emp.months} min={1} max={12} onChange={(n) => emp({ months: n })} unit={monthsLabel} /></div>}
                {v.emp.mode === 'month' && v.emp.months < 12 ? (
                  <div className="field"><div className="cap">{t('O contrato já tem data para acabar?')}</div>
                    <Seg label={t('Contrato')} value={v.emp.contract} onChange={(c) => emp({ contract: c })} opts={[['temporal', t('Sim, é temporário')], ['indefinido', t('Não, é fixo')]]} />
                    <span className="small muted">{v.emp.contract === 'temporal' ? t('A empresa desconta o imposto pelo que vai pagar nesses meses.') : t('A empresa desconta o imposto como se você fosse ficar o ano todo; o que sobrar volta na declaração.')}</span></div>
                ) : (<>
                  <button type="button" className="link" aria-expanded={empMore} onClick={() => setEmpMore(!empMore)}>{empMore ? t('Menos opções') : t('Contrato fixo ou temporário')}</button>
                  {empMore && <div className="line"><span>{t('Contrato')}</span><Seg label={t('Contrato')} value={v.emp.contract} onChange={(c) => emp({ contract: c })} opts={[['indefinido', t('Fixo')], ['temporal', t('Temporário')]]} /></div>}
                </>)}
              </div>)}
          </div>

          {/* Autônomo */}
          <div className="group">
            <div className="row"><span className="label"><b>{t('Autônomo')}</b><span className="muted small">{t('trabalho por conta própria')}</span></span>
              <Switch label={t('Autônomo')} on={v.aut.on} onChange={(b) => aut({ on: b })} /></div>
            {v.aut.on && (
              <div className="sub">
                <div className="line"><Seg label={t('Como informar o faturamento')} value={v.aut.mode} onChange={switchAut} opts={[['year', t('Por ano')], ['month', t('Por mês')], ['invoice', t('Por nota')]]} /></div>
                {v.aut.mode !== 'invoice' ? (
                  <Field id="aut-amount" cap={v.aut.mode === 'year' ? t('Quanto você fatura por ano') : t('Quanto você fatura por mês')} help={<>{t('É o valor que você cobra dos clientes,')} <b>{t('sem o IVA')}</b> {t('(o imposto de 21% que vai por cima da nota e não é seu).')}</>}>
                    <Money id="aut-amount" value={v.aut.amount} onChange={(n) => aut({ amount: n })} unit={v.aut.mode === 'year' ? t('€ / ano') : t('€ / mês')} />
                    {v.aut.amount === 100000 && v.aut.mode === 'year' && <span className="small muted">{t('Valor de exemplo. Toque no número e troque pelo seu.')}</span>}
                  </Field>
                ) : (
                  <div className="field">
                    <div className="cap">{t('Suas notas no ano, em valores aproximados e sem IVA')}</div>
                    {v.aut.invoices.map((x, k) => {
                      const upd = (p: Partial<typeof x>) => aut({ invoices: v.aut.invoices.map((y, j) => (j === k ? { ...y, ...p } : y)) });
                      return (
                        <div className="inv" key={k}>
                          <input aria-label={t('Quantidade de notas')} inputMode="numeric" className="num" value={x.n} onChange={(e) => upd({ n: Math.min(999, Number(e.target.value.replace(/\D/g, '')) || 0) })} />
                          <div className="line" style={{ flexWrap: 'nowrap' }}><span className="muted small">{t('notas de')}</span>
                            <input aria-label={t('Valor de cada nota em euros')} inputMode="numeric" className="num" value={n0(x.net)} onChange={(e) => upd({ net: Number(e.target.value.replace(/\D/g, '')) || 0 })} /><span className="muted small">€</span></div>
                          <span className="muted small">{t('para')}</span>
                          <div className="line" style={{ flexWrap: 'nowrap' }}>
                            <select aria-label={t('Tipo de cliente')} value={x.client} onChange={(e) => upd({ client: e.target.value as Client })}>
                              <option value="es">{t('Empresa (Espanha)')}</option><option value="pv">{t('Pessoa (Espanha)')}</option><option value="ab">{t('Cliente de fora')}</option></select>
                            {v.aut.invoices.length > 1 && <button type="button" className="link" aria-label={t('Remover esta linha')} onClick={() => aut({ invoices: v.aut.invoices.filter((_, j) => j !== k) })}>{t('Remover')}</button>}
                          </div>
                        </div>);
                    })}
                    <div className="line"><button type="button" className="link" onClick={() => aut({ invoices: [...v.aut.invoices, { n: 1, net: 1000, client: 'es' }] })}>{t('Adicionar outro tipo de nota')}</button>
                      <span className="num small muted">{t('Total: {total} / ano', { total: eur(invTotal) })}</span></div>
                  </div>
                )}
                {v.aut.mode === 'month' && <div className="line"><span>{t('Durante quantos meses do ano')}</span><Stepper label={t('Meses como autônomo')} value={v.aut.months} min={1} max={12} onChange={(n) => aut({ months: n })} unit={monthsLabel} /></div>}
                {v.aut.mode !== 'invoice' && (
                  <div className="field"><div className="cap">{t('Onde estão seus clientes')}</div>
                    <Seg label={t('Onde estão seus clientes')} value={v.aut.pctAbroad >= 100 ? 'out' : v.aut.pctAbroad > 0 ? 'half' : 'es'} onChange={(c) => aut({ pctAbroad: c === 'out' ? 100 : c === 'half' ? 50 : 0, pctPrivate: c === 'out' ? 0 : Math.min(v.aut.pctPrivate, c === 'half' ? 50 : 100) })} opts={[['es', t('Na Espanha')], ['half', t('Metade fora')], ['out', t('Fora da Espanha')]]} />
                    <span className="small muted">{t('Clientes de fora da Espanha não pagam IVA. O que sobra para você é o mesmo; muda só o IVA a repassar.')}</span></div>)}
                <div className="field"><div className="cap">{t('Você foi autônomo na Espanha nos últimos 2 anos?')}</div>
                  <Seg label={t('Foi autônomo na Espanha nos últimos 2 anos')} value={v.aut.firstTime ? 'no' : 'yes'} onChange={(c) => aut({ firstTime: c === 'no' })} opts={[['no', t('Não, é a primeira vez')], ['yes', t('Sim')]]} />
                  <span className="small muted">{v.aut.firstTime ? t('Estreante paga só {fee} por mês de previdência no primeiro ano e tem 20% de desconto no imposto sobre o lucro.', { fee: eur(o.retaFeeMonthly) }) + (o.year2 ? ' ' + t('Depois disso a previdência sobe para cerca de {fee} por mês.', { fee: eur(o.year2.feeMonthly) }) : '') : t('Previdência de autônomo: {fee} por mês, calculada pelo seu lucro.', { fee: eur(o.retaFeeMonthly) })}</span></div>
                <div className="line"><span>{t('Gastos do negócio:')} <b className="num">{eur(o.costsYear)}</b> {t('no ano')}{v.aut.costMode === 'estimate' ? <span className="muted"> {t('(estimativa do simulador)')}</span> : null}</span></div>
                <p className="small muted">{t('Em regra, quem fatura por conta própria de forma habitual precisa se registrar como autônomo, mesmo tendo emprego.')}</p>
                <button type="button" className="link" aria-expanded={autMore} onClick={() => setAutMore(!autMore)}>{autMore ? t('Menos opções') : t('Informar meus gastos')}</button>
                {autMore && (<>
                  <div className="field"><div className="cap">{t('Gastos do negócio')}</div>
                    <Seg label={t('Gastos do negócio')} value={v.aut.costMode} onChange={(m) => aut({ costMode: m, costAmount: m === 'estimate' ? v.aut.costAmount : Math.round(v.aut.costMode === 'estimate' || v.aut.costAmount === 0 ? (m === 'year' ? o.costsYear : o.costsYear / Math.max(1, o.nAut)) : v.aut.costMode === m ? v.aut.costAmount : m === 'year' ? v.aut.costAmount * o.nAut : v.aut.costAmount / Math.max(1, o.nAut)) })} opts={[['estimate', t('Estimar')], ['month', t('Sei por mês')], ['year', t('Sei por ano')]]} /></div>
                  {v.aut.costMode === 'estimate' ? (
                    <select className="box" aria-label={t('Nível de gastos')} value={v.aut.costLevel} onChange={(e) => aut({ costLevel: Number(e.target.value) as 10 | 20 | 35 })}>
                      <option value={10}>{t('Poucos: trabalho no computador, de casa (10% do que fatura)')}</option>
                      <option value={20}>{t('Médios: escritório, equipamento, ferramentas (20%)')}</option>
                      <option value={35}>{t('Muitos: material, subcontratados, viagens (35%)')}</option></select>
                  ) : (
                    <Field id="aut-cost" cap={v.aut.costMode === 'month' ? t('Gastos por mês, sem IVA') : t('Gastos por ano, sem IVA')}>
                      <Money small id="aut-cost" value={v.aut.costAmount} onChange={(n) => aut({ costAmount: n })} unit={v.aut.costMode === 'month' ? t('€ / mês') : t('€ / ano')} /></Field>
                  )}
                  <p className="small muted">{t('Contam como gasto, com nota no seu nome: contador, programas e assinaturas, computador, internet e celular (a parte do trabalho), coworking, cursos da área, seguro profissional. Não contam: comida, roupa, lazer, multas. A previdência de autônomo e um desconto automático de 5% do lucro (até 2.000 €) já estão na conta.')}</p>
                  {v.aut.mode !== 'invoice' && v.aut.pctAbroad < 100 && (
                    <div className="field"><div className="cap">{t('Dos clientes na Espanha, quantos são pessoas físicas (não empresas)')}</div>
                      <Seg label={t('Clientes pessoas físicas')} value={v.aut.pctPrivate >= 100 - v.aut.pctAbroad ? 'all' : v.aut.pctPrivate > 0 ? 'half' : 'none'} onChange={(c) => aut({ pctPrivate: c === 'all' ? 100 - v.aut.pctAbroad : c === 'half' ? (100 - v.aut.pctAbroad) / 2 : 0 })} opts={[['none', t('Nenhum')], ['half', t('Metade')], ['all', t('Todos')]]} />
                      <span className="small muted">{t('Empresas na Espanha seguram na fonte uma parte do pagamento (7% nos três primeiros anos de atividade, 15% depois) como adiantamento do seu imposto. Pessoas físicas não seguram nada.')}</span></div>)}
                </>)}
              </div>)}
          </div>

          {/* Paro */}
          <div className="group">
            <div className="row"><span className="label"><b>{t('Seguro-desemprego')}</b><span className="muted small">{t('o “paro”')}</span></span>
              <Switch label={t('Seguro-desemprego')} on={v.paro.on} onChange={(b) => paro({ on: b })} /></div>
            {v.paro.on && (
              <div className="sub">
                <Field id="paro-amount" cap={t('Quanto você recebe por mês')} help={<>{t('Está na carta do SEPE (o órgão do desemprego). Se ainda não tem: são cerca de 70% do seu último salário bruto mensal nos primeiros 6 meses e 60% depois, com teto perto de 1.225 € sem filhos, 1.400 € com um filho e 1.575 € com dois ou mais.')}</>}>
                  <Money id="paro-amount" value={v.paro.amount} onChange={(n) => paro({ amount: n })} unit={t('€ / mês')} />
                </Field>
                <div className="line"><span>{t('Durante quantos meses')}</span><Stepper label={t('Meses de seguro-desemprego')} value={v.paro.months} min={1} max={24} onChange={(n) => paro({ months: n })} unit={monthsLabel} /></div>
                {v.emp.on && (v.emp.mode === 'year' || v.emp.months >= 12) && !v.paro.lump && (
                  <div className="note warn">
                    <span>{t('Seu emprego ocupa o ano inteiro, e o seguro-desemprego não é pago junto com um emprego. Por isso ele não entra na conta.')}</span>
                    <button type="button" className="link" onClick={() => {
                      const m = Math.max(1, 12 - Math.min(v.paro.months, 11));
                      set({ ...v,
                        emp: { ...v.emp, mode: 'month', months: m, amount: v.emp.mode === 'year' ? Math.round(v.emp.amount / v.emp.payments) : v.emp.amount },
                      });
                    }}>{t('Trabalhar só {m} e receber o seguro-desemprego no resto do ano', { m: monthsLabel(12 - Math.min(v.paro.months, 11)) })}</button>
                  </div>)}
                {v.aut.on && (<>
                  <div className="line"><span>{t('Receber tudo de uma vez para abrir o negócio')}</span><Switch label={t('Receber o seguro-desemprego de uma vez')} on={v.paro.lump} onChange={(b) => paro({ lump: b })} /></div>
                  <p className="small muted">{t('Desligado: você continua recebendo todo mês mesmo sendo autônomo, por até 9 meses. Ligado: o chamado pagamento único, sem imposto, que precisa ser pedido antes de se registrar como autônomo.')}</p>
                </>)}
              </div>)}
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------- resultado
const PT_NOTE: [RegExp, string][] = [
  [/^(socialSecurity|irpf|reta|taxMisc|tax-misc|unemployment) rules for \d+ are (provisional|projected)$/, ''],
  [/^Regional scale/, ''],
];
function techNotes(o: Output) {
  const raw = [...o.r.warnings, ...o.r.notes, ...(o.r.freelance?.notes ?? [])];
  const kept = raw.filter((w) => !PT_NOTE.some(([re]) => re.test(w))).map(techText);
  if (kept.length < raw.length) kept.unshift(t('Parte das regras de 2026 está marcada como provisória: valores conferidos nas fontes oficiais, mas com itens ainda por confirmar (veja os pontos acima).'));
  return [...new Set(kept)];
}
function Result({ o, unit, setUnit }: { o: Output; unit: Unit; setUnit: (u: Unit) => void }) {
  const total = Math.max(1, o.gross);
  const pc = (x: number) => `${Math.max(0, Math.min(100, (x / total) * 100))}%`;
  const max = Math.max(1, ...o.monthly);
  const confLabel = { alta: t('Confiança alta'), media: t('Confiança média'), indicativa: t('Só indicativo') }[o.confidence];
  const fr = o.r.freelance;
  const empty = o.gross <= 0;
  const paid = o.phases.filter((p) => p.value > 0.5);
  const flat = paid.length <= 1;
  const profit = fr ? fr.revenue - o.costsYear : 0;
  const m130 = fr ? fr.quarters.reduce((a, q) => a + q.modelo130, 0) : 0;
  return (
    <div className="stack result" aria-live="polite">
      <div className="card hero">
        <div className="line"><span className="muted">{unit === 'month' ? t('Cai na sua conta') : t('Você fica com, no ano')}</span><Seg label={t('Mostrar valores')} value={unit} onChange={setUnit} opts={[['month', t('Por mês')], ['year', t('Por ano')]]} /></div>
        {empty ? <p className="muted">{t('Digite quanto você espera ganhar. O resultado aparece aqui na hora.')}</p> : unit === 'year' ? (
          <div><div className="big num" data-testid="net">{eur(o.net)}<small>{t('/ ano')}</small></div>
            <div className="muted">{t('Depois de previdência e imposto, já com o acerto da declaração.')}</div></div>
        ) : flat ? (
          <div><div className="big num" data-testid="net">{eur(paid[0]?.value ?? 0)}<small>{t('/ mês')}</small></div>
            <div className="muted">{paid[0] && paid[0].months < 12 ? t('Em cada um dos {n} meses com renda.', { n: paid[0].months }) : t('Todo mês, depois de previdência e imposto.')}</div></div>
        ) : (
          <div className="legend" data-testid="phases">
            {paid.map((p) => <div className="lr" key={p.label}><span className="k">{p.label} <span className="muted small">{monthsLabel(p.months)}</span></span><span className="num" style={{ fontSize: 24, fontWeight: 700, letterSpacing: '-0.02em' }}>{eur(p.value)}</span></div>)}
          </div>
        )}
        {!empty && (
          <div className="legend">
            {o.lumpSum > 0 && <div className="lr"><span className="k">{t('Seguro-desemprego recebido de uma vez, no início')}</span><span className="num">+ {eur(o.lumpSum)}</span></div>}
            {Math.abs(o.afterYear) >= 1 && <div className="lr"><span className="k">{o.afterYear > 0 ? t('Volta para você na declaração de imposto do ano seguinte') : t('Você paga na declaração de imposto do ano seguinte')}</span><span className="num">{o.afterYear > 0 ? '+' : '−'} {eur(Math.abs(o.afterYear))}</span></div>}
            {unit === 'month' && <div className="lr total"><span className="k">{t('Total que fica com você no ano')}</span><span className="num" data-testid="net-year">{eur(o.net)}</span></div>}
            {unit === 'month' && (o.lumpSum > 0 || Math.abs(o.afterYear) >= 1 || !flat) && <div className="lr"><span className="k">{t('Média por mês, já com tudo isso')}</span><span className="num">{eur(o.net / 12)}</span></div>}
            {unit === 'year' && <div className="lr"><span className="k">{t('Média por mês')}</span><span className="num">{eur(o.net / 12)}</span></div>}
          </div>)}
        {!empty && Math.abs(o.afterYear) >= 1 && <p className="small muted">{o.afterYear > 0
          ? (o.nAut > 0 && o.nEmp === 0
            ? t('Como autônomo você adianta imposto durante o ano: uma parte do lucro a cada 3 meses, ou um desconto que o cliente espanhol já faz na nota. Isso já está descontado do valor mensal acima, então não precisa separar mais nada para o imposto de renda. O adiantamento ficou acima do devido e a diferença volta entre abril e junho do ano seguinte: não conte com ela no dia a dia.')
            : t('O imposto descontado durante o ano é uma estimativa e ficou acima do devido. A diferença volta entre abril e junho do ano seguinte: não conte com ela no dia a dia.'))
          : t('O imposto descontado durante o ano não cobre tudo. Separe cerca de {v} por mês para pagar a diferença entre abril e junho do ano seguinte.', { v: eur(-o.afterYear / Math.max(1, o.kinds.filter((k) => k !== 'none').length)) })}</p>}
      </div>

      {!empty && o.revenueYear > 0 && o.autDelta !== undefined && (
        <div className={`note ${o.autDelta >= 0 ? 'info' : 'alert'}`} data-testid="delta">
          {o.autDelta >= 0
            ? <>{t('O trabalho como autônomo acrescenta')} <b className="num">{eur(o.autDelta)}</b> {t('por ano ao que você teria sem ele ({m} por mês).', { m: eur(o.autDelta / 12) })}</>
            : <>{t('Com o trabalho como autônomo você fica com')} <b className="num">{t('{v} a menos', { v: eur(-o.autDelta) })}</b> {t('por ano do que sem ele.')}</>}
        </div>)}
      {!empty && o.notes.map((n) => <div key={n.text} className={`note ${n.tone}`} role={n.tone === 'alert' ? 'alert' : undefined}>{n.text}</div>)}

      {!empty && o.revenueYear > 0 && o.year2 && (
        <div className="note warn" data-testid="year2">{t('A partir do segundo ano, sem os descontos de estreante, este mesmo cenário deixaria')} <b className="num">{eur(o.year2.net)}</b> {t('no ano:')} {o.year2.net < o.net ? t('{v} a menos que no primeiro', { v: eur(Math.abs(o.year2.net - o.net)) }) : t('{v} a mais que no primeiro', { v: eur(Math.abs(o.year2.net - o.net)) })} {t('(média de {m} por mês). Para decidir, olhe este número.', { m: eur(o.year2.net / 12) })}</div>)}
      {fr && o.iva > 0 && (
        <div className="note warn"><b>{t('Separe {v} de IVA no ano.', { v: eur(o.iva) })}</b> {t('É o imposto de 21% que você cobra por cima das notas dos clientes na Espanha, menos o IVA das suas compras. Passa pela sua conta e você repassa ao governo a cada 3 meses. Não é seu e não está nos valores acima.')}</div>)}

      {!empty && (
        <div className="card">
          <h3 style={{ fontSize: 17 }}>{t('A conta do ano')}</h3>
          <div className="bar" role="img" aria-label={t('De cada 100 € ganhos, você fica com {n}', { n: Math.round((o.net / total) * 100) })}>
            <i style={{ width: pc(o.net), background: 'var(--keep)' }} /><i style={{ width: pc(o.ss), background: 'var(--ss)' }} /><i style={{ width: pc(o.irpf), background: 'var(--tax)' }} />
          </div>
          <div className="legend">
            {o.r.employeeGross > 0 && <div className="lr"><span className="k">{t('Salário bruto')}</span><span className="num">{eur(o.r.employeeGross)}</span></div>}
            {fr && <div className="lr"><span className="k">{t('Lucro como autônomo')} <span className="muted small">{t('{a} faturados − {b} de gastos', { a: n0(fr.revenue), b: n0(o.costsYear) })}</span></span><span className="num">{eur(profit)}</span></div>}
            {o.r.paro && o.r.paro.gross > 0 && <div className="lr"><span className="k">{t('Seguro-desemprego')}</span><span className="num">{eur(o.r.paro.gross)}</span></div>}
            <div className="lr"><span className="k"><i className="dot" style={{ background: 'var(--ss)' }} />{t('Previdência')} <span className="muted small">{t('aposentadoria, saúde, desemprego')}</span></span><span className="num">− {eur(o.ss)}</span></div>
            <div className="lr"><span className="k"><i className="dot" style={{ background: 'var(--tax)' }} />{t('Imposto de renda')}</span><span className="num">− {eur(o.irpf)}</span></div>
            {o.refund > 0 && <div className="lr"><span className="k">{t('Previdência devolvida por ter dois trabalhos')}</span><span className="num">+ {eur(o.refund)}</span></div>}
            <div className="lr total"><span className="k"><i className="dot" style={{ background: 'var(--keep)' }} />{t('Você fica com {n}%', { n: Math.round((o.net / total) * 100) })}</span><span className="num">{eur(o.net)}</span></div>
          </div>
          {(!flat || o.monthly.some((v) => Math.abs(v - o.monthly[0]) > 1)) && (<div>
            <p className="small muted" style={{ marginBottom: 8 }}>{t('Mês a mês, o que cai na conta')}</p>
            <div className="months" role="img" aria-label={t('Gráfico do valor que cai na conta em cada mês')}>
              {o.monthly.map((v, k) => <div key={k} title={eur(v)}><i className={v > 0 ? '' : 'z'} style={{ height: `${Math.max(2, (v / max) * 100)}%` }} /></div>)}
            </div>
            <div className="mlabels" aria-hidden="true">{MONTHS.map((m, k) => <span key={k}>{m}</span>)}</div>
            {new Set(o.kinds.filter((k) => k !== 'none')).size > 1 && <p className="small muted" style={{ marginTop: 8 }}>{t('A ordem é só um exemplo (emprego primeiro, autônomo no fim). O total do ano não muda com a ordem.')}</p>}
          </div>)}
        </div>)}

      {!empty && (
      <div className="card">
        <div className="line"><h3 style={{ fontSize: 17 }}>{t('Dá para confiar neste número?')}</h3><span className={`pill ${o.confidence}`}>{confLabel}</span></div>
        <p className="small muted">{o.confidence === 'alta' ? t('A conta de salário segue as tabelas oficiais de 2026. O valor real costuma ficar próximo.') : o.confidence === 'media' ? t('Bom para comparar caminhos e decidir. O valor final depende dos pontos abaixo.') : t('Use para ter ordem de grandeza. Antes de decidir, confirme com um contador os pontos abaixo.')}</p>
        <ul className="plain">{o.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
        <details>
          <summary>{t('Ver a conta completa')}</summary>
          <div className="scroll"><table><tbody>
            {o.r.employeeGross > 0 && <tr><td>{t('Salário bruto')} ({monthsLabel(o.nEmp)})</td><td className="num">{eur(o.r.employeeGross)}</td></tr>}
            {o.r.employeeGross > 0 && <tr><td>{t('Previdência descontada do salário')}</td><td className="num">− {eur(o.r.employeeSS)}</td></tr>}
            {o.r.employeeGross > 0 && <tr><td>{t('Imposto que a empresa já desconta do salário')}</td><td className="num">− {eur(o.r.employerWithheldIrpf)}</td></tr>}
            {fr && <tr><td>{t('Faturamento como autônomo')} ({monthsLabel(o.nAut)})</td><td className="num">{eur(fr.revenue)}</td></tr>}
            {fr && <tr><td>{t('Gastos do negócio')}</td><td className="num">− {eur(o.costsYear)}</td></tr>}
            {fr && <tr><td>{t('Previdência de autônomo')} ({t('{fee} por mês', { fee: eur(o.retaFeeMonthly) })}{o.r.retaMonthlyBase > 0 ? t('; base de {b}', { b: eur(o.r.retaMonthlyBase) }) : ''})</td><td className="num">− {eur(o.r.retaFeeAnnual)}</td></tr>}
            {fr && <tr><td>{t('Imposto que os clientes empresa seguram na fonte')}{o.retentionRate > 0 ? ' ' + t('({n}% das notas)', { n: Math.round(o.retentionRate * 100) }) : ''}</td><td className="num">− {eur(fr.retainedTotal)}</td></tr>}
            {fr && <tr><td>{t('Adiantamentos de imposto que você paga a cada 3 meses')}</td><td className="num">− {eur(m130)}</td></tr>}
            {o.r.paro && o.r.paro.gross > 0 && <tr><td>{t('Seguro-desemprego')}{o.lumpSum > 0 ? ' ' + t('(de uma vez, sem imposto)') : ` (${monthsLabel(o.nParo)})`}</td><td className="num">{eur(o.r.paro.gross)}</td></tr>}
            {o.r.paroSS > 0 && <tr><td>{t('Previdência descontada do seguro-desemprego')}</td><td className="num">− {eur(o.r.paroSS)}</td></tr>}
            <tr><td><b>{t('Entrou na conta durante o ano')}</b></td><td className="num"><b>{eur(o.r.netCash)}</b></td></tr>
            {!o.r.beckhamApplied && o.taxableWork > 0 && <tr><td>{t('Parte do salário que paga imposto, depois das reduções')}</td><td className="num">{eur(o.taxableWork)}</td></tr>}
            {!o.r.beckhamApplied && fr && <tr><td>{t('Parte do lucro que paga imposto, depois das reduções')}</td><td className="num">{eur(o.taxableActivity)}</td></tr>}
            <tr><td>{t('Imposto de renda do ano')}{o.r.beckhamApplied ? ' ' + t('(Lei Beckham: 24% do salário)') : t(', pela tabela nacional e regional, menos o mínimo pessoal e dos filhos')}</td><td className="num">{eur(o.irpf)}</td></tr>
            <tr><td>{t('Imposto já pago durante o ano')}</td><td className="num">− {eur(o.r.irpfAlreadyPaid)}</td></tr>
            <tr><td>{o.r.rentaSettlement >= 0 ? t('Falta pagar na declaração anual') : t('Volta para você na declaração anual')}</td><td className="num">{o.r.rentaSettlement >= 0 ? '−' : '+'} {eur(Math.abs(o.r.rentaSettlement))}</td></tr>
            {o.refund > 0 && <tr><td>{t('Previdência devolvida (dois trabalhos)')}</td><td className="num">+ {eur(o.refund)}</td></tr>}
            <tr><td><b>{t('Você fica com, no ano')}</b></td><td className="num"><b>{eur(o.net)}</b></td></tr>
          </tbody></table></div>
          {fr && (<>
            <p className="small muted" style={{ margin: '14px 0 6px' }}>{t('O que você paga ao governo a cada 3 meses, como autônomo')}</p>
            <div className="scroll"><table>
              <thead><tr><th>{t('Trimestre')}</th><th>{t('IVA a repassar')}</th><th>{t('Adiantamento de imposto')}</th><th>{t('Pagar até')}</th></tr></thead>
              <tbody>{fr.quarters.map((q) => <tr key={q.quarter}><td>{getLang() === 'en' ? `Q${q.quarter}` : `${q.quarter}º`}</td><td className="num">{eur(q.modelo303)}</td><td className="num">{eur(q.modelo130)}</td><td>{q.due303}</td></tr>)}</tbody>
            </table></div>
            <p className="small muted" style={{ marginTop: 8 }}>{t('O adiantamento é 20% do lucro acumulado, menos o que os clientes já seguraram. Quem fatura quase só para empresas costuma não pagar nada aqui.')}</p>
          </>)}
          <details style={{ marginTop: 14 }}>
            <summary>{t('Notas técnicas para o seu contador')}</summary>
            <ul className="plain">{techNotes(o).map((w) => <li key={w}>{w}</li>)}</ul>
          </details>
        </details>
      </div>
      )}
    </div>
  );
}

// ---------- comparação
function Compare({ list, outs, unit, setUnit }: { list: Sc[]; outs: Record<number, Output>; unit: Unit; setUnit: (u: Unit) => void }) {
  const d = unit === 'month' ? 12 : 1;
  const best = Math.max(...list.map((s) => outs[s.id].net));
  const ranked = [...list].sort((a, b) => outs[b.id].net - outs[a.id].net);
  const diff = outs[ranked[0].id].net - outs[ranked[ranked.length - 1].id].net;
  const rows: [string, (o: Output) => string, boolean][] = [
    [d === 12 ? t('Você fica com (média do ano)') : t('Você fica com'), (o) => eur(o.net / d), true],
    [t('Ganho antes de previdência e imposto'), (o) => eur(o.gross / d), false],
    [t('Previdência'), (o) => `− ${eur(o.ss / d)}`, false],
    [t('Imposto de renda'), (o) => `− ${eur(o.irpf / d)}`, false],
    [t('De cada 100 € ganhos, ficam'), (o) => eur(o.gross > 0 ? Math.round((o.net / o.gross) * 100) : 0), false],
    [t('A partir do 2º ano'), (o) => (o.year2 ? eur(o.year2.net / d) : t('igual')), false],
    [t('IVA a separar no ano (não é seu)'), (o) => eur(o.iva), false],
    [t('Lei Beckham'), (o) => (o.r.beckhamApplied ? t('Vale') : o.beckhamOff ? t('Perdida') : t('Não')), false],
    [t('Confiança'), (o) => ({ alta: t('Alta'), media: t('Média'), indicativa: t('Indicativa') })[o.confidence], false],
  ];
  return (
    <div className="card" data-testid="compare">
      <div className="line"><h2 style={{ fontSize: 22 }}>{t('Seus cenários lado a lado')}</h2><Seg label={t('Mostrar valores')} value={unit} onChange={setUnit} opts={[['month', t('Por mês')], ['year', t('Por ano')]]} /></div>
      <p>{diff < 1 ? t('Os cenários dão praticamente o mesmo resultado.') : <><b>{dispName(ranked[0].name)}</b> {t('deixa mais dinheiro:')} <b className="num">{eur(diff)}</b> {t('a mais por ano que')} {dispName(ranked[ranked.length - 1].name)} (<span className="num">{t('{m} por mês', { m: eur(diff / 12) })}</span>).</>}</p>
      <div className="scroll"><table>
        <thead><tr><th></th>{list.map((s) => <th key={s.id}>{dispName(s.name)}</th>)}</tr></thead>
        <tbody>{rows.map(([l, f, hl]) => <tr key={l}><td>{l}</td>{list.map((s) => <td key={s.id} className={`num${hl && outs[s.id].net === best ? ' best' : ''}`}>{f(outs[s.id])}</td>)}</tr>)}</tbody>
      </table></div>
      {list.some((x) => outs[x.id].year2) && <p className="small muted">{t('Atenção: a vantagem de um cenário de autônomo no primeiro ano inclui descontos de estreante. A linha do 2º ano mostra o valor sem eles.')}</p>}
      <p className="small muted">{t('Dinheiro não é tudo: empregado tem férias pagas, seguro-desemprego e indenização; autônomo não tem, e a renda varia. Leve isso em conta junto com os números.')}</p>
    </div>
  );
}

// ---------- app
const KEY = 'salario-es-v2';
function load(): { list: Sc[]; active: number | 'compare'; unit: Unit } | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (!s || !Array.isArray(s.list) || !s.list.length) return null;
    s.list = s.list.map((x: Sc) => ({ ...x, inputs: { ...DEFAULTS, ...x.inputs, emp: { ...DEFAULTS.emp, ...x.inputs.emp }, aut: { ...DEFAULTS.aut, ...x.inputs.aut }, paro: { ...DEFAULTS.paro, ...x.inputs.paro } } }));
    return s;
  } catch { return null; }
}
const LETTERS = ['A', 'B', 'C', 'D'];
/** Nomes padrão dos cenários ficam guardados em português e aparecem no idioma atual; nomes digitados pela pessoa não mudam. */
const dispName = (n: string) => { const m = /^Cenário (\w+)$/.exec(n); return m ? t('Cenário {x}', { x: m[1] }) : n; };

const FIRST: Inputs = { ...DEFAULTS, emp: { ...DEFAULTS.emp, amount: 0 } };

export function App() {
  const [lang, setL] = useState<Lang>(getLang());
  const saved = useMemo(load, []);
  const [list, setList] = useState<Sc[]>(saved?.list ?? [{ id: 1, name: 'Cenário A', inputs: FIRST }]);
  const [active, setActive] = useState<number | 'compare'>(saved?.active ?? 1);
  const [unit, setUnit] = useState<Unit>(saved?.unit ?? 'month');
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify({ list, active, unit })); } catch { /* sem armazenamento: segue sem salvar */ } }, [list, active, unit]);

  const outs = useMemo(() => Object.fromEntries(list.map((s) => [s.id, compute(s.inputs)])) as Record<number, Output>, [list, lang]);
  const cur = list.find((s) => s.id === active) ?? (active === 'compare' ? undefined : list[0]);
  const nextId = Math.max(...list.map((s) => s.id)) + 1;
  const add = () => {
    if (list.length >= 4) return;
    const base = cur ?? list[0];
    const used = new Set(list.map((s) => s.name));
    const name = LETTERS.map((l) => `Cenário ${l}`).find((n) => !used.has(n)) ?? `Cenário ${nextId}`;
    setList([...list, { id: nextId, name, inputs: JSON.parse(JSON.stringify(base.inputs)) }]); setActive(nextId);
  };
  const remove = (id: number) => { const l = list.filter((s) => s.id !== id); setList(l); setActive(l[0].id); };
  const reset = () => { try { localStorage.removeItem(KEY); } catch { /* ok */ } setList([{ id: 1, name: 'Cenário A', inputs: FIRST }]); setActive(1); };

  const pick = (l: Lang) => { setLang(l); setL(l); };
  return (
    <main className="page">
      <header className="top">
        <div className="titlebar">
          <h1>{t('Salário líquido na Espanha')}</h1>
          <div className="lang" role="group" aria-label={t('Idioma')}>
            <button type="button" aria-pressed={lang === 'en'} onClick={() => pick('en')}>EN</button>
            <button type="button" aria-pressed={lang === 'pt'} onClick={() => pick('pt')}>PT</button>
          </div>
        </div>
        <nav className="chips" aria-label={t('Cenários')}>
          {list.map((s) => <button type="button" key={s.id} className="chip" aria-pressed={active === s.id} onClick={() => setActive(s.id)}>{dispName(s.name)}</button>)}
          {list.length < 4 && <button type="button" className="chip ghost" onClick={add}>{list.length === 1 ? t('Comparar com outro cenário') : t('Novo cenário')}</button>}
          {list.length > 1 && <button type="button" className="chip ghost" aria-pressed={active === 'compare'} onClick={() => setActive('compare')}>{t('Comparar')}</button>}
        </nav>
      </header>

      {active === 'compare' || !cur ? <Compare list={list} outs={outs} unit={unit} setUnit={setUnit} /> : (<>
        {outs[cur.id].gross > 0 && <div className="mini" aria-hidden="true"><span className="muted small">{t('Fica com você no ano')}</span><span><b className="num">{eur(outs[cur.id].net)}</b></span></div>}
        {list.length > 1 && (
          <div className="line">
            <input className="name" aria-label={t('Nome deste cenário')} value={dispName(cur.name)} maxLength={24} onChange={(e) => setList(list.map((s) => (s.id === cur.id ? { ...s, name: e.target.value } : s)))} />
            <button type="button" className="link" onClick={() => remove(cur.id)}>{t('Excluir este cenário')}</button>
          </div>)}
        {list.length > 1 && <p className="small muted">{t('Este cenário começou como cópia do anterior. Mude só o que quer testar e toque em Comparar.')}</p>}
        <div className="cols">
          <Editor key={cur.id} v={cur.inputs} o={outs[cur.id]} set={(i) => setList(list.map((s) => (s.id === cur.id ? { ...s, inputs: i } : s)))} />
          <Result o={outs[cur.id]} unit={unit} setUnit={setUnit} />
        </div>
      </>)}

      <p className="foot">{t('Simulação com as regras de 2026, feita no seu aparelho: nada do que você digita é enviado. Serve para decidir com noção de grandeza e não substitui um contador.')} <button type="button" className="link" style={{ fontSize: 12 }} onClick={reset}>{t('Recomeçar do zero')}</button></p>
    </main>
  );
}
