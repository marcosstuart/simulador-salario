import { EN, EN_DYNAMIC } from './en';

export type Lang = 'en' | 'pt';
const KEY = 'salario-es-lang';

function initial(): Lang {
  try { const s = localStorage.getItem(KEY); if (s === 'pt' || s === 'en') return s; } catch { /* sem armazenamento */ }
  return 'en';
}
let current: Lang = initial();
export const getLang = (): Lang => current;
export function setLang(l: Lang) {
  current = l;
  try { localStorage.setItem(KEY, l); } catch { /* ok */ }
  if (typeof document !== 'undefined') {
    document.documentElement.lang = l === 'pt' ? 'pt-BR' : 'en';
    document.title = t('Simulador de Salário Líquido — Espanha');
  }
}

/** O texto em português é a chave. Em inglês, procura em EN; se faltar, mostra o português (nunca quebra). {x} é trocado por vars.x. */
export function t(pt: string, vars?: Record<string, string | number>): string {
  let s = current === 'pt' ? pt : (EN[pt] ?? pt);
  if (vars) s = s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''));
  return s;
}

const nf = { en: new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }), pt: new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 }) };
export const n0 = (n: number) => nf[current].format(Math.abs(n) < 0.5 ? 0 : Math.round(n));
export const eur = (n: number) => (current === 'en' ? `${n < -0.5 ? '−' : ''}€${n0(Math.abs(n))}` : `${n0(n)} €`);
export const monthsLabel = (n: number) => (n === 1 ? t('{n} mês', { n }) : t('{n} meses', { n }));

/** Notas técnicas vindas do motor (para o contador): traduz as que conhece; as que não conhece ficam no original. */
export function techText(w: string): string {
  if (current === 'pt') return w;
  if (EN[w]) return EN[w];
  for (const [re, f] of EN_DYNAMIC) { const m = re.exec(w); if (m) return f(m); }
  return w;
}
