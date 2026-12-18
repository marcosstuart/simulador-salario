import { RulesYear } from './schema';
import ss2026 from '../rules/2026/social-security.json';
import reta2026 from '../rules/2026/reta.json';
import tax2026 from '../rules/2026/tax-misc.json';
import un2026 from '../rules/2026/unemployment.json';
import ss27 from '../rules/2027/social-security.json';
import irpf27 from '../rules/2027/irpf.json';
import reta27 from '../rules/2027/reta.json';
import tax27 from '../rules/2027/tax-misc.json';
import un27 from '../rules/2027/unemployment.json';
import irpf2026 from '../rules/2026/irpf.json';
export * from './schema';

const registry: Record<number, unknown> = {
  2027: { socialSecurity: ss27, irpf: irpf27, reta: reta27, taxMisc: tax27, unemployment: un27 }, 2026: { socialSecurity: ss2026, irpf: irpf2026, reta: reta2026, taxMisc: tax2026, unemployment: un2026 } };

export function loadRules(year: number): RulesYear {
  const raw = registry[year];
  if (!raw) throw new Error(`No rules for ${year}`);
  return RulesYear.parse(raw);
}
