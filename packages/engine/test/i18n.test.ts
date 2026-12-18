import { describe, it, expect, beforeAll } from 'vitest';
import app from '../../../apps/web/src/App.tsx?raw';
import model from '../../../apps/web/src/model.ts?raw';
import i18n from '../../../apps/web/src/i18n.ts?raw';
import { EN } from '../../../apps/web/src/en';
import { t, setLang, techText, monthsLabel, eur } from '../../../apps/web/src/i18n';
import { compute, DEFAULTS, type Inputs } from '../../../apps/web/src/model';

const SRC = [app, model, i18n].join('\n');
const vars = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');

describe('tradução', () => {
  beforeAll(() => setLang('en'));

  it('toda chamada t(...) e todo nome de região tem tradução em inglês', () => {
    const keys = new Set<string>();
    for (const m of SRC.matchAll(/\bt\(\s*'((?:[^'\\]|\\.)*)'/g)) keys.add(m[1].replace(/\\'/g, "'"));
    for (const m of SRC.matchAll(/\['[A-Z]{2}', '((?:[^'\\]|\\.)*)'\]/g)) if (/[a-z]{3}/.test(m[1])) keys.add(m[1]);
    const missing = [...keys].filter((k) => !(k in EN));
    expect(missing).toEqual([]);
  });

  it('a tradução usa os mesmos {campos} do original', () => {
    const bad = Object.entries(EN).filter(([k, v]) => vars(k) !== vars(v)).map(([k]) => k);
    expect(bad).toEqual([]);
  });

  it('formata dinheiro e meses nos dois idiomas', () => {
    expect(eur(1234)).toBe('€1,234');
    expect(monthsLabel(1)).toBe('1 month');
    expect(monthsLabel(6)).toBe('6 months');
    setLang('pt');
    expect(eur(1234)).toBe('1.234 €');
    expect(monthsLabel(1)).toBe('1 mês');
    expect(t('Por mês')).toBe('Por mês');
    setLang('en');
    expect(t('Por mês')).toBe('Per month');
  });

  it('notas do motor mostradas ao contador estão traduzidas em vários cenários', () => {
    const mk = (p: (i: Inputs) => void) => { const i: Inputs = JSON.parse(JSON.stringify(DEFAULTS)); p(i); return i; };
    const cases = [
      mk(() => {}),
      mk((i) => { i.emp.on = false; i.aut.on = true; i.aut.mode = 'month'; i.aut.amount = 2500; i.paro.on = true; i.paro.amount = 1200; i.paro.months = 8; }),
      mk((i) => { i.emp.on = false; i.aut.on = true; i.aut.mode = 'month'; i.aut.amount = 2500; i.paro.on = true; i.paro.amount = 1200; i.paro.months = 8; i.paro.lump = true; }),
      mk((i) => { i.beckham = true; i.emp.amount = 150000; i.aut.on = true; i.aut.amount = 30000; }),
      mk((i) => { i.emp.amount = 15000; }),
      mk((i) => { i.region = 'CE'; i.aut.on = true; i.aut.invoices = [{ n: 2, net: 5000, client: 'ab' }, { n: 2, net: 5000, client: 'pv' }, { n: 1, net: 5000, client: 'es' }]; i.aut.mode = 'invoice'; }),
      mk((i) => { i.region = 'PV'; i.aut.on = true; }),
    ];
    const left: string[] = [];
    for (const i of cases) {
      const o = compute(i);
      const raw = [...o.r.warnings, ...o.r.notes, ...(o.r.freelance?.notes ?? [])]
        .filter((w) => !/ rules for \d+ are /.test(w) && !/^Regional scale/.test(w));
      for (const w of raw) if (techText(w) === w) left.push(w);
    }
    expect([...new Set(left)]).toEqual([]);
  });
});
