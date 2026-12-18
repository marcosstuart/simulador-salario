import { describe, it, expect } from 'vitest';
import { compute, DEFAULTS, type Inputs } from '../../../apps/web/src/model';
const mk = (p: (i: Inputs) => void) => { const i: Inputs = JSON.parse(JSON.stringify(DEFAULTS)); p(i); return i; };
const cases: [string, Inputs][] = [
  ['emp100k', mk(() => {})],
  ['emp 28k 14 pagas', mk((i) => { i.emp.amount = 28000; i.emp.payments = 14; i.children = 2; i.region = 'AN'; })],
  ['emp 9m 1800 14p', mk((i) => { i.emp.mode = 'month'; i.emp.amount = 1800; i.emp.months = 9; i.emp.payments = 14; })],
  ['aut only', mk((i) => { i.emp.on = false; i.aut.on = true; i.aut.amount = 80000; i.aut.firstTime = false; })],
  ['6+6', mk((i) => { i.emp.mode = 'month'; i.emp.amount = 3000; i.emp.months = 6; i.aut.on = true; i.aut.mode = 'month'; i.aut.amount = 5000; i.aut.months = 6; i.aut.pctAbroad = 50; })],
  ['paro+aut', mk((i) => { i.emp.on = false; i.aut.on = true; i.aut.mode = 'month'; i.aut.amount = 2500; i.paro.on = true; i.paro.amount = 1200; i.paro.months = 8; })],
  ['lump', mk((i) => { i.emp.on = false; i.aut.on = true; i.aut.mode = 'month'; i.aut.amount = 2500; i.paro.on = true; i.paro.amount = 1200; i.paro.months = 8; i.paro.lump = true; })],
  ['beckham+aut', mk((i) => { i.beckham = true; i.emp.amount = 150000; i.aut.on = true; i.aut.amount = 30000; })],
];
describe('somas fecham', () => {
  for (const [name, i] of cases) it(name, () => {
    const o = compute(i);
    const sum = o.monthly.reduce((a, v) => a + v, 0) + o.lumpSum + o.afterYear;
    expect(sum).toBeCloseTo(o.net, 0);
    expect(o.gross - o.ss - o.irpf + o.refund).toBeCloseTo(o.net, 0);
  });
});
