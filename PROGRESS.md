# PROGRESS

## Fases 1–3 (MVP do motor) — 17-dez-2026
- Monorepo npm workspaces: `@sim/rules` (Zod + JSON), `@sim/engine`.
- `rules/2026/social-security.json`: **confirmed** (Orden PJC/297/2026, BOE-A-2026-7296).
- `rules/2026/reta.json`: tramos, bases e tipos CC/CP/MEI **confirmados** na mesma Orden; cese (0,9%), FP (0,1%) e tarifa plana (80 €) ainda **provisional**.
- `rules/2026/irpf.json`: escala estatal (art. 63), mínimos (arts. 57-58), gastos (art. 19) e reducción (art. 20) **confirmados** na LIRPF consolidada do BOE. Escalas autonómicas e acréscimos familiares ainda não. Status segue provisional.
- Motor empregado (SS + IRPF geral) e RETA (tramo, cuota, tarifa plana, IRPF, modelo 130 aproximado).


## Falta
- Verificar IRPF (LIRPF/AEAT) e tarifa plana; criar golden tests com saídas oficiais.
- Escalas autonómicas (17 CCAA), agentes de pesquisa, `scripts/refresh-rules.ts`.
- Base mínima por grupo de cotização; UI (Vite/React/i18n); Fases 4–8.

## CCAA (17-dez-2026)
- 15 CCAA de régimen común carregadas do Manual AEAT Renta 2025 (ejercicio 2025) como **projected** para 2026.
- A página da AEAT tem erros de digitação nas colunas cuota/resto; usei só limites e tipos, conferidos por consistência.
- PV/NC (foral): não suportados, motor avisa. Ceuta/Melilla: escala estatal.
- Falta: conferir cada escala com a lei autonómica de 2026 (BOE/boletins regionais).

## Interface (17-dez-2026)
- `apps/web`: Vite + React + Tailwind v4 + Recharts + i18next (PT/ES/EN). Abas empregado e RETA, seleção de CCAA, gráfico, avisos de status.
- 100% no navegador, sem backend. Build estático em `apps/web/dist` (`npm run build -w @sim/web`).
- Verificado em Chromium: render, troca de idioma, aba RETA, aviso foral, sem erros de console.
- Pendente: avisos do motor ainda em texto fixo (não traduzidos); filhos <3 anos/ascendentes; Fases 4–8.

## Combinado + IVA (17-dez-2026)
- `rules/2026/tax-misc.json` (confirmed nos artigos citados): IVA 21/10%, retenção 15%/7% (RIRPF 95), 130 = 20% acumulado (RIRPF 110) e dispensa por 70% retido no ano anterior (art. 109), pluriactividad 17.323,68 € / 50% (Orden PJC/297/2026 + LGSS 313).
- `freelance.ts`: classificação por fatura (sujeita 21%; B2B exterior não sujeita art. 69; exportação isenta art. 21; entrega intracomunitária art. 25), retenção, 303 e 130 por trimestre, caixa cobrado.
- `combined.ts`: meses de empregado + meses de autônomo, retenção do empregador, reembolso de pluriactividad, acerto da Renta.
- UI: aba "Combinado + IVA" (PT/ES/EN). 37 testes verdes.
- NÃO verificado: tipo 4% (art. 91.Dos), prazos 303/130, OSS/B2C UE, regime de caixa (RECC), recargo de equivalencia, IGIC/Canarias, ISP em outras operações, tarifa plana 2026 (depende da LPGE).

## Fiscalista + SEPE (17-dez-2026) — 52 testes verdes
- Beckham (LIRPF 93; RIRPF 115-118): 24% até 600.000 €, 47% acima. Alta como autônomo exclui no ano inteiro; aviso e comparação "se mantivesse o Beckham".
- Redução de 20% no início de atividade (LIRPF 32.3), teto de base 100.000 €, não vale se >50% da receita vem do ex-empregador.
- Paro: LGSS 270 (70%/60%, teto 175/200/225% e piso 80/107% do IPREM+1/6), compatível com autônomo até 270 dias (SEPE) ou pagamento único (isento, 5 anos de atividade, LIRPF 7.n).
- Regras 2027 **projected** (cópia de 2026 + pluriactividad 18.138,72 € e tarifa plana do RDL 46/2026).
- Tarifa plana: 88,64 € (fiscalista) em vez de 80 € (BOE). Divergência sinalizada; 88,64 = 80 + 0,9%×960 é inferência.
- Não aplicável por padrão: redução de 2.000 € do art. 32.2 (exige cliente único, ≥70% retido, sem rendimentos do trabalho).
- Transcrição de aula de espanhol enviada por engano foi ignorada.
