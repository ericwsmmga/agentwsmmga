# Proposta: modo autônomo (menos perguntas, dois pontos de parada)

> Status: **base implementada** (2026-12-20): diretivas de autonomia e refutação nas personas (`src/personas/shared.ts`), planos (`src/plans/`, `agentwsmmga plan`), `memory add --auto --plan` e `memory approve --plan`, `--autonomia guiada` na geração, no painel e no update. Aba **Decisões** do painel implementada (fase 4). Decisões do usuário na seção "Decisões".

## Problema

Hoje cada persona pergunta a cada passo ("(Recomendado)" e espera), registra decisões como `proposed` e, ao terminar, manda o usuário abrir uma conversa nova com a próxima persona (Diretiva de Transição). Para uma demanda passar de PO → Dev → DB → Review → QA, o usuário precisa responder dezenas de perguntas e trocar de conversa quatro vezes, mesmo quando só aceitaria a recomendação.

## Ideia

As personas **adotam sozinhas a própria recomendação** e passam a demanda para a próxima, na mesma conversa. O usuário entra só em **dois pontos de parada**:

1. **Plano e arquitetura** (antes de escrever código): "Tomei estas decisões sozinho, com base nestas recomendações. Esse é o plano e essa é a arquitetura. Se discordar de algo, me fale." Nada é implementado antes do ok.
2. **Testes** (depois de implementar): "Implementação pronta. Quer seguir para os testes?"

Fora isso, ele pode interromper e mudar o caminho a qualquer momento; a persona refaz o plano a partir dali.

## Regras que valem para todas as personas

- **Decisão automática = recomendação com motivo.** Cada uma vai para o plano com: o que foi decidido, por quê, a alternativa descartada e quem recomendou (persona ou subagente).
- **Continua parando sempre para:** apagar dados, dependência nova, download de asset, mudança de regra de jogo já aprovada, segredos e credenciais, conflito com memória `approved`, e qualquer coisa que as regras do projeto mandem perguntar. Nesses casos a persona não decide: o item vai para o ponto de parada como **pendente**.
- **Memória:** decisões automáticas nascem `proposed` com a tag `auto` e a origem (sessão + persona). O "ok" do ponto 1 aprova todas de uma vez; o que o usuário mudar é corrigido antes (com `--supersedes`). Assim a regra "nunca aprove sozinho" continua valendo: quem aprova é o ok do usuário, só que em lote.
- **Plano em arquivo:** o plano fica num arquivo (`.agentwsmmga/plans/<data>-<assunto>.md`) com decisões, arquitetura, tarefas e o estado de cada fase. A troca de persona lê o arquivo em vez de depender do histórico da conversa, o que resolve o motivo da Diretiva de Transição (contexto organizado) sem obrigar a abrir conversa nova.

## Refutação entre personas (contraditório)

Autonomia sem contraditório vira uma persona confirmando o que a outra inventou. Por isso, **toda passagem de demanda tem uma rodada de refutação**: quem recebe questiona antes de aceitar.

| Quem entrega | Quem refuta | O que questiona |
| --- | --- | --- |
| PO (requisitos) | Dev | Por que esse requisito; o critério de aceite é testável; casos de borda; custo × valor |
| Dev (plano técnico) | DB, Segurança, Review | Modelo de dados e migração; superfície de ataque; aderência aos padrões e decisões aprovadas |
| Dev (código) | Review, QA | Defeitos, regressões, lacunas de teste; se o código cumpre cada critério |
| GD (pacote de design) | design-critic, Systems, Playtest | Conflito com os pilares; números que quebram o loop; o que não dá para sentir em jogo |
| Subagente (pesquisa, assets, ideias) | Quem chamou | Fonte, licença e se o que foi citado existe mesmo |

Como funciona:

- **Objeções com gravidade:** até 5 por rodada, cada uma marcada como *bloqueia*, *importante* ou *dúvida*.
- **Resposta obrigatória:** o autor aceita e corrige, ou refuta com evidência. "Porque sim" não vale.
- **No máximo 2 rodadas.** O que sobrar vira **divergência** na parada 1, com os dois lados e a recomendação de quem decide.
- **Quem refuta verifica, não só argumenta:** abre pelo menos um arquivo, doc ou fonte citada e confirma (ou derruba) o que foi dito.
- **Regra de evidência (contra alucinação):** toda afirmação de fato cita a fonte (`arquivo:linha`, doc, id de memória, comando com a saída, URL). Sem fonte, é marcada **suposição** e não pode virar decisão automática antes de ser verificada.
- **Saída de subagente nunca entra no plano direto.** Quem chamou confere: abre os arquivos citados, confirma links e licenças, e descarta o que não se sustenta. O verificador nunca é o próprio autor.
- **Tudo fica registrado** na seção "Refutação" do plano (objeção, resposta, resultado), e o painel mostra.

## Fluxo do pack software

```
 pedido ─► PO (refina, decide pelo recomendado, critérios de aceite)
              │ passa direto, mesma conversa
              ▼
           Dev (plano técnico) ──consulta──► DB (se houver dados)
              │                  ──consulta──► Review (revisão do plano, opcional)
              ▼
   ⏸ PARADA 1: plano + arquitetura + decisões automáticas + pendências
              │ ok (ou ajustes → refaz o plano)
              ▼
           Dev implementa ─► DB (migrações, índices) ─► Review do código (corrige os bloqueios)
              ▼
   ⏸ PARADA 2: "Quer seguir para os testes?" → QA (ou o próprio Dev roda os testes)
              ▼
           Commit / PR (continua pedindo ok, como hoje)
```

## Fluxo do pack games

O Game Designer (skill `agent-wsmmga-games-gd`) vira o **orquestrador**. Ele precisa ser a skill da conversa principal, não um subagente: no Claude Code, subagente não chama outro subagente.

```
 pedido ─► GD (pilares e core loop)
              │ em paralelo, num único passo:
              ├─► wsmmga-games-researcher     (referências)
              ├─► wsmmga-games-content-ideator (conteúdo, por categoria)
              ├─► visão de systems, art e anim (as skills geram as propostas delas)
              ▼
           Checagem de integração: wsmmga-games-design-critic recebe o pacote inteiro
           e procura conflitos entre as partes (ex.: efeito de animação que fere a
           bíblia visual, números do systems que quebram o pilar, conteúdo sem asset)
              ▼
   ⏸ PARADA 1: contrato de feature + arquitetura + decisões automáticas + conflitos resolvidos
              │ ok
              ▼
           games-dev implementa (tarefas independentes em paralelo com
           wsmmga-games-polish-implementer, no máximo 4, cada um na sua worktree)
              ▼
   ⏸ PARADA 2: "Quer seguir para playtest e QA?"
```

Fora do Claude Code (Codex, Gemini, Antigravity), as etapas "em paralelo" rodam em sequência na própria conversa, de forma resumida, como as skills de games já fazem hoje.

## Painel: aba Decisões

Para conferir o que as personas decidiram sozinhas e manter os padrões do projeto:

- **Planos:** cada plano com as fases (refinamento, parada 1, implementação, parada 2, testes) e em qual está.
- **Decisões:** lista filtrável por plano, persona, pack e origem (`auto` × usuário), com o motivo e a alternativa descartada. Botões para aprovar, rejeitar ou substituir (vira `memory status` e `--supersedes`).
- **Padrões:** as memórias que valem como regra do projeto (decisões arquiteturais, regras de negócio, preferências), agrupadas por tema, com quando e de onde vieram.
- Destaque para decisões automáticas que conflitam com um padrão `approved`.

## Como entra no código (resumo para o Dev)

- `src/personas/shared.ts`: uma diretiva de autonomia (regras acima) que substitui a Diretiva de Transição e a parte de "perguntar em rodadas" quando o modo está ligado.
- `src/personas/software.ts` e `games.ts`: PO passa para o Dev; o Dev conduz DB e Review e para nos dois pontos; GD orquestra os subagentes e a checagem de integração.
- Formato do plano em `.agentwsmmga/plans/` e um comando para listar e ler planos (`agentwsmmga plan list|get`), usado pelas personas e pelo painel.
- `src/memory`: tag `auto` e aprovação em lote por plano (`agentwsmmga memory approve --plan <id>`).
- `web/`: aba Decisões; `src/server/app.ts`: rotas de planos.
- Testes de fixture das personas (texto gerado) e dos comandos novos.

## Decisões

1. **Ativação:** é o **padrão** das skills geradas. Quem quiser o modo antigo (perguntar a cada passo) gera com `--autonomia guiada`.
2. **Review do código:** roda sozinho depois da implementação; o Dev corrige os bloqueios e mostra as sugestões na parada 2.
3. **Conversa:** **uma só**, com o plano em `.agentwsmmga/plans/`; cada persona lê o arquivo, não o histórico.
4. **Memória:** decisões automáticas nascem `proposed` com a tag `auto`; o ok da parada 1 aprova todas em lote, e o que o usuário mudar é corrigido antes.

## Critérios de aceite

- [x] Skills geradas sem flag seguem o modo autônomo; com `--autonomia guiada`, o texto é o de antes mais a linha `- Modo: guiado`, que permite ao `update` manter o modo (fixtures dos dois).
- [x] PO passa a demanda ao Dev na mesma conversa, sem pedir conversa nova; nenhuma persona pede conversa nova no modo autônomo.
- [x] Antes de qualquer código, aparece a parada 1 com: plano, arquitetura, decisões automáticas (o quê, por quê, alternativa descartada, quem recomendou) e pendências.
- [x] Itens da lista "continua parando sempre" nunca são decididos sozinhos: aparecem como pendentes.
- [x] Depois de implementar, o Review roda, os bloqueios são corrigidos e só então aparece a parada 2 perguntando se segue para os testes.
- [x] O plano é gravado em `.agentwsmmga/plans/` e `agentwsmmga plan list|get` o mostra.
- [x] Decisões automáticas nascem `proposed` com a tag `auto`; `agentwsmmga memory approve --plan <id>` aprova as do plano em lote.
- [x] No pack games, o GD dispara os subagentes num único passo e passa o pacote ao `wsmmga-games-design-critic` para a checagem de integração antes da parada 1.
- [x] Painel: aba Decisões com planos e fases, decisões filtráveis (aprovar, rejeitar, substituir) e padrões do projeto, com destaque para conflitos com padrões aprovados.
- [x] Toda passagem de demanda tem a rodada de refutação da tabela acima, registrada no plano; no máximo 2 rodadas, e o que sobrar aparece como divergência na parada 1.
- [x] Afirmações sem fonte aparecem como "suposição" e nunca viram decisão automática sem verificação.
- [x] Saídas de subagente passam pela verificação de quem chamou antes de entrar no plano.
- [x] README e docs atualizados.

## Conflito com decisão aprovada

`dec-20261216-contexto-separado-por-pack-e-registrado-f0ee` diz que as skills registram como proposta e "pedem aprovação no fim". Com o modo autônomo, a aprovação passa a ser em lote na parada 1. Esta proposta altera só esse trecho; o restante daquela decisão (contexto separado por pack) continua valendo. Por isso a memória nova não usa `--supersedes`, e sim cita a antiga.

## Taxa de acerto das personas (implementada)

Para saber se as recomendações das personas acertam ou se o usuário vive refutando, o modo autônomo registra só o que interessa, de forma determinística e versionada com o código (sem ler o texto da conversa):

- **Veredito nas paradas:** a persona roda `agentwsmmga plan verdict <id> <parada-1|parada-2> <aprovado|ajustado|rejeitado> --nota "..."` assim que o usuário responde. O veredito vai para o frontmatter do plano (`verdicts`), a nota para a seção "Vereditos do usuário", e um evento `plan.verdict` entra na captura (aba Atividade).
- **Autoria:** `plan new --by <persona>` grava quem conduz o plano; `memory add --auto --by <persona>` grava quem propôs cada decisão (tag `by:<persona>`). Sem `--by`, a decisão herda o autor do plano.
- **Cálculo** (`agentwsmmga stats`, `GET /api/accuracy`, aba **Acerto** do painel): acerto = aprovado sem mudança ÷ respondido. Decisões: `approved` acerta; `rejected` e `superseded` (mudança de rumo) erram; `proposed` fica fora. Paradas: só o primeiro veredito de cada parada conta; *ajustado* e *rejeitado* erram.

