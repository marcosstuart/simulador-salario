import { z } from 'zod';

export const Status = z.enum(['confirmed', 'provisional', 'projected']);
export type Status = z.infer<typeof Status>;

/** Every rule file carries provenance. No source => rejected. */
const Meta = z.object({
  year: z.number().int(),
  status: Status,
  source: z.string().url().or(z.literal('PENDING_VERIFICATION')),
  sourceNote: z.string().min(1),
  retrievedAt: z.string().nullable(),
});

const Bracket = z.object({ upTo: z.number().positive().nullable(), rate: z.number().min(0).max(1) });
export const Scale = z.array(Bracket).min(1).refine(
  (b) => b.every((x, i) => (i === b.length - 1 ? x.upTo === null : x.upTo !== null && (i === 0 || x.upTo! > b[i - 1].upTo!))),
  'brackets must ascend and the last one must be open-ended (upTo: null)',
);

export const SocialSecurityRules = Meta.extend({
  monthlyBaseMin: z.number().positive(),
  monthlyBaseMax: z.number().positive(),
  worker: z.object({
    contingenciasComunes: z.number(), mei: z.number(), formacionProfesional: z.number(),
    desempleoIndefinido: z.number(), desempleoTemporal: z.number(),
  }),
  // Cotização adicional de solidaridad (LGSS art. 19 bis): parte do TRABALHADOR sobre a retribuição mensal acima de monthlyBaseMax; upTo = limite superior absoluto da faixa.
  solidarityWorker: z.array(z.object({ upTo: z.number().nullable(), rate: z.number() })).min(1),
});

export const IrpfRules = Meta.extend({
  stateScale: Scale,
  regionalScales: z.record(z.string(), Scale),
  regionalScalesYear: z.number().int().optional(),
  regionalScalesStatus: Status.optional(),
  regionalScalesSource: z.string().url().optional(),
  personalMinimum: z.number(),
  // LIRPF art. 68.4: residentes em Ceuta e Melilla deduzem este percentual da cuota (estatal + regional) sobre rendas obtidas lá.
  ceutaMelillaDeduction: z.number().optional(),
  // Mínimo pessoal/por descendentes PRÓPRIO da comunidade, só para a parte regional (LIRPF art. 56.3). Sem entrada = usa o do Estado.
  regionalMinimums: z.record(z.string(), z.object({ personal: z.number(), descendants: z.array(z.number()).min(1) })).optional(),
  descendantsMinimum: z.array(z.number()).min(1),
  otherExpenses: z.number(),
  workIncomeReduction: z.object({
    threshold1: z.number(), threshold2: z.number(), threshold3: z.number(),
    max: z.number(), slope1: z.number(), floorAt2: z.number(), slope2: z.number(),
  }),
  // LIRPF DA 61ª (redação RDL 5/2026 art. 28): dedução na cuota para salários baixos
  workIncomeDeduction: z.object({ max: z.number(), threshold1: z.number(), threshold2: z.number(), slope: z.number(), otherIncomeMax: z.number() }).optional(),
});

export const RetaTramo = z.object({ upToNetYield: z.number().nullable(), baseMin: z.number(), baseMax: z.number() });
export const RetaRules = Meta.extend({
  rates: z.object({ contingenciasComunes: z.number(), contingenciasProfesionales: z.number(), mei: z.number(), ceseActividad: z.number(), formacionProfesional: z.number() }),
  tramos: z.array(RetaTramo),
  tarifaPlana: z.object({ monthlyFee: z.number(), months: z.number().int() }),
  withholdingNewAutonomo: z.number(),
});

export const TaxMiscRules = Meta.extend({
  iva: z.object({ general: z.number(), reduced: z.number(), superReduced: z.number() }),
  withholding: z.object({ professional: z.number(), professionalNew: z.number(), newActivityYears: z.number(),
    // RIRPF art. 86.2: retenção mínima do trabalho em contratos de duração inferior a 1 ano (1% em Ceuta e Melilla, com a dedução do art. 68.4 LIRPF)
    shortContractMin: z.number(), shortContractMinCeutaMelilla: z.number() }),
  paymentOnAccount: z.object({ rate: z.number(), exemptIfPriorYearRetainedShare: z.number() }),
  pluriactividad: z.object({ threshold: z.number(), refundShare: z.number(), capShareOfRetaCC: z.number() }),
  beckham: z.object({ rate: z.number(), threshold: z.number(), rateAbove: z.number(), extraYears: z.number(), withholdingWork: z.number() }),
  startActivity: z.object({ reduction: z.number(), cap: z.number(), maxFormerEmployerShare: z.number() }),
  // Gastos de difícil justificação (estimación directa simplificada): % do rendimento e teto anual em €.
  difficultJustification: z.object({ rate: z.number(), cap: z.number(), provisional: z.boolean() }),
  employerContingenciasComunes: z.number(),
  filingDeadlines: z.record(z.string(), z.string()),
});

export const UnemploymentRules = Meta.extend({
  iprem: z.object({ monthly: z.number(), extraPaymentsUplift: z.number() }),
  share: z.object({ first: z.number(), after: z.number(), firstDays: z.number() }),
  maxPctByChildren: z.array(z.number()).length(3), minPctByChildren: z.array(z.number()).length(3),
  compatibilityMaxDays: z.number(), pagoUnicoMinPendingMonths: z.number(), pagoUnicoLockYears: z.number(),
});

export const RulesYear = z.object({ socialSecurity: SocialSecurityRules, irpf: IrpfRules, reta: RetaRules.optional(), taxMisc: TaxMiscRules.optional(), unemployment: UnemploymentRules.optional() });
export type RulesYear = z.infer<typeof RulesYear>;
