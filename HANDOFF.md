# Estado do projeto (18-dez-2026)

Leia este arquivo primeiro. PROGRESS.md, DECISIONS.md e ASSUMPTIONS.md são anteriores à auditoria e à nova interface: em caso de conflito, vale este.

## O que é
Simulador de salário líquido na Espanha, só no navegador. Público: pessoa leiga em contabilidade espanhola que quer um número indicativo para decidir. Interface em português do Brasil, sem jargão.

## Estrutura
- `packages/rules`: regras por ano em JSON (2026, 2027) + esquemas Zod. Nada de valor legal fixo no código.
- `packages/engine`: cálculo (`employee`, `reta`, `freelance`, `paro`, `combined`). 62 testes.
- `apps/web`: React + Vite. `src/model.ts` (lógica da tela, pura), `src/App.tsx` (interface), `src/index.css` (estilo próprio, tokens, modo escuro).

## Comandos
- Testes: `npx vitest run` (raiz). Tipos: `npx tsc -p . --noEmit` (raiz e `apps/web`).
- Build: `cd apps/web && npx vite build`. Prévia: `npx vite preview --port 4173`.

## Página publicada (artefato privado no claude.ai)
- Slug `710a39a9-d314-4cd2-96f3-2d60bb508546`. Atualizar com `publish_files`, `mode: replace`, arquivos `index.html` + css/js de `apps/web/dist/assets`. Ler a versão atual com `get_artifact` antes.

## Decisões de interface (pedidas pelo dono)
- Abre com uma pergunta: de onde vem o dinheiro (emprego / por conta própria / seguro-desemprego). Campos vazios.
- Uma caixa por fonte de renda, valor por ano, por mês ou por nota. Meses só quando é "por mês".
- Região, filhos e Lei Beckham em cima. Beckham é incompatível com autônomo e a tela avisa.
- Resultado por mês e por ano. Até 4 cenários, com comparação lado a lado.
- Gastos do negócio estimados (10/20/35% é estimativa minha, não é regra).
- Ordem dos meses fixa: emprego, depois seguro-desemprego, depois autônomo.

## Pendências fiscais (da auditoria)
- Gastos de difícil justificação 10%/3.000 € (RDL 43/2026): convalidação não confirmada.
- Pagamento único do seguro-desemprego: simplificado.
- 2027 copia 2026 (projeção); sem a dedução da DA 61ª.
- Retenção mínima de 2% para contratos de menos de um ano: não modelada.
- Tabelas regionais são as de 2025.
- Tarifa plana: 80 € + MEI (≈ 88,6 €); conferir num recibo real.

## Pendências de uso (2 rodadas com usuários simulados, confiança 2–3 de 5)
- Muitos avisos coloridos e tela longa no celular.
- IVA, previdência e "declaração" sem explicação curta na tela.
- Falta um atalho "com e sem a renda extra" lado a lado.
- A tela inicial com pergunta ainda não foi testada.
- Roteiro e ferramenta dos testes não estão no repositório (eram temporários).

## Regras de trabalho
- Responder ao dono em português, curto e direto.
- Não mudar regra fiscal sem conferir a fonte oficial (BOE, AEAT, Seguridad Social, SEPE).
- Só fazer commit, push ou atualizar a página quando pedido.
