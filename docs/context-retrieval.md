# Recuperação de contexto (memórias dos agentes)

Este guia explica como as personas do agentwsmmga guardam conhecimento entre sessões e recuperam **apenas** o que precisam, sem receber o histórico inteiro das conversas anteriores.

> Versão atual: busca por palavras-chave com radical simples. Não há embeddings.

## Visão geral

```
memória (arquivo .md)  ──►  store (carrega, valida, calcula status)  ──►  context engineering (filtra, pontua, corta)  ──►  persona
```

1. **Memórias** são arquivos Markdown com frontmatter, um por informação.
2. O **store** carrega as memórias do repositório e as globais. Também calcula o status efetivo: uma memória substituída por uma decisão aprovada deixa de valer.
3. A **camada de context engineering** recebe quem pede, para qual repositório, com qual objetivo e quais tipos de informação. Com isso, monta um contexto pequeno, ordenado e com referência à origem.

## Onde as memórias ficam

| Escopo | Pasta | Uso |
| --- | --- | --- |
| Repositório | `<raiz do repo>/.agentwsmmga/memory/` | Decisões, regras e conhecimento deste projeto. Faça commit para compartilhar com o time. |
| Global | `~/.agentwsmmga/memory/` | Preferências que valem para todos os seus projetos. |

A raiz do repositório é encontrada subindo a partir da pasta atual até achar `.git`. A variável `AGENTWSMMGA_HOME` muda a pasta global (útil em testes).

## Formato de uma memória

```markdown
---
id: "dec-20261210-usar-postgresql-ec4f"
type: "decision"
status: "approved"
title: "Usar PostgreSQL como banco principal"
tags: ["banco", "postgres"]
agents: ["dev", "db"]
source: "docs/adr/001-banco.md"
created: "2026-12-10"
updated: "2026-12-10"
supersedes: []
superseded_by: ""
---

Banco relacional PostgreSQL 16 com migrações via Prisma.
```

| Campo | Significado |
| --- | --- |
| `type` | `decision` (decisão arquitetural), `business-rule` (regra de negócio), `preference` (preferência), `repo-knowledge` (conhecimento específico do repositório), `game-design` (pilares, fantasia do jogador, core loop, mecânicas aprovadas) ou `tuning` (números de balanceamento, curvas, custos). `repo-knowledge` e `tuning` não podem ser globais. |
| `status` | `approved`, `proposed`, `rejected` ou `superseded`. Uma memória nova nasce como `proposed`. |
| `agents` | Personas para as quais a memória vale (`po`, `dev`, `db`, `review`, `qa`, `commit`, `gd`, `systems`, `playtest`). Vazio = todas. |
| `source` | Origem da informação: arquivo, PR, issue ou reunião. Aparece sempre no contexto. |
| `supersedes` | IDs que esta memória substitui. Quando ela é aprovada, as antigas passam a `superseded`. |

O escopo não é gravado no arquivo: ele vem da pasta em que a memória está.

## Operações

### Buscar por palavras-chave
```bash
agentwsmmga memory search cancelamento pedido
agentwsmmga memory search banco --type decision
```

### Recuperar por tipo
```bash
agentwsmmga memory list --type decision          # decisões arquiteturais
agentwsmmga memory list --type business-rule     # regras de negócio
agentwsmmga memory list --type preference        # preferências (repo + globais)
agentwsmmga memory list --type repo-knowledge    # conhecimento do repositório
agentwsmmga memory list --type game-design       # design do jogo (pack games)
agentwsmmga memory list --type tuning            # tuning e balanceamento (pack games)
agentwsmmga memory list --pack games             # só do pack games (e as compartilhadas)
agentwsmmga memory list --pack shared            # só as compartilhadas
```

### Consultar decisões rejeitadas e substituídas
Por padrão elas ficam de fora. Para incluí-las:
```bash
agentwsmmga memory list --type decision --status rejected,superseded
agentwsmmga context --agent software-dev --goal "banco" --include-inactive
```

### Ler uma memória completa
```bash
agentwsmmga memory get dec-20261210-usar-postgresql-ec4f
```

### Registrar e aprovar
```bash
agentwsmmga memory add --type decision --title "Migrações com Drizzle" \
  --body "PostgreSQL mantido; migrações passam para Drizzle." \
  --pack software --tags banco,migracao --agents software-dev,software-db --source "PR #12" \
  --supersedes dec-20261210-usar-postgresql-ec4f

agentwsmmga memory status <id> approved      # depois que o usuário aprovar
agentwsmmga memory status <id> rejected
```

Para uma preferência global, use `--global`. Todos os comandos aceitam `--repo <caminho>` e `--format json`.

### Packs

Cada memória tem um `pack`: `software`, `games` ou vazio (compartilhada por todos os packs). Sem `--pack`, `game-design` e `tuning` vão para `games` e os demais tipos ficam compartilhados. Use `--pack shared` para forçar uma memória compartilhada. Memórias antigas, sem o campo, continuam valendo como compartilhadas.

### Índice versionado

`.agentwsmmga/INDEX.md` é regerado a cada `memory add` e `memory status` (ou com `agentwsmmga memory index`). Ele traz uma linha por memória ativa, agrupada por pack e tipo, e serve como visão geral barata antes de buscar o detalhe. Versione `.agentwsmmga/` junto com o código.

## Context engineering

```bash
agentwsmmga context --agent <persona> --goal "<objetivo>" [--type <tipos>] [--pack <pack>] [--keywords a,b] [--include-inactive] [--limit n] [--format md|json]
```

Entradas:

| Entrada | Opção | Padrão |
| --- | --- | --- |
| Identificação do agente | `--agent` (`software-dev` ou `agent-wsmmga-software-dev`; o id antigo `dev` também é aceito) | obrigatório |
| Pack | `--pack` | pack da persona |
| Repositório atual | `--repo` | pasta atual |
| Objetivo da tarefa | `--goal` | vazio |
| Tipo de informação | `--type` | tipos do perfil da persona |

### O que cada persona recebe por padrão

| Persona | Tipos | Temas priorizados | Limite |
| --- | --- | --- | --- |
| `software-po` | regras de negócio, decisões, preferências | requisito, negócio, escopo, produto | 8 |
| `software-dev` | decisões, regras, conhecimento do repo, preferências | arquitetura, código, padrão, api, teste | 10 |
| `software-db` | decisões, regras, conhecimento do repo | banco, dados, schema, query, migração | 8 |
| `software-review` | decisões, regras, preferências, conhecimento do repo | padrão, segurança, arquitetura, teste | 10 |
| `software-qa` | regras, decisões, conhecimento do repo | teste, qualidade, regra, validação | 8 |
| `software-commit` | preferências, conhecimento do repo | git, branch, commit, release | 6 |
| `games-gd` | design do jogo, decisões, preferências | pilar, loop, mecânica, jogador, progressão, nível, narrativa | 8 |
| `games-systems` | tuning, design do jogo, decisões | economia, balanceamento, curva, recurso, dificuldade, recompensa | 8 |
| `games-playtest` | design do jogo, tuning, conhecimento do repo | feel, feedback, ritmo, input, confusão, diversão | 6 |
| `games-dev` | design do jogo, decisões, conhecimento do repo, preferências | engine, arquitetura, código, cena, performance | 10 |
| `games-review` | decisões, design do jogo, preferências, conhecimento do repo | padrão, performance, arquitetura, teste | 10 |
| `games-qa` | design do jogo, decisões, conhecimento do repo | teste, critério, borda, exploit | 8 |
| `games-commit` | preferências, conhecimento do repo | git, branch, commit, lfs, build | 6 |
| `games-art` | design do jogo, decisões, conhecimento do repo, preferências | arte, visual, paleta, asset, licença | 8 |
| `games-anim` | design do jogo, decisões, conhecimento do repo | animação, efeito, partícula, juice | 6 |
| `games-content` | design do jogo, tuning, decisões | conteúdo, inimigo, arma, evento, progressão | 8 |
| `games-sprint` | design do jogo, decisões, preferências | arte, animação, conteúdo, polimento | 6 |
| `games-audit` | design do jogo, decisões, conhecimento do repo, preferências | auditoria, melhoria, prioridade, lançamento | 8 |

Cada persona recebe só as memórias do próprio pack e as compartilhadas: o `software-dev` nunca vê a engine do jogo, e o `games-dev` nunca vê as regras de negócio do sistema web. `tuning` fica fora do `games-dev` e do `games-qa` de propósito: números mudam muito e só interessam a quem balanceia, avalia o feel ou cria conteúdo (`games-systems`, `games-playtest` e `games-content`).

Os perfis ficam em [`src/context/profiles.ts`](../src/context/profiles.ts).

### Como o contexto é montado

1. **Filtro de responsabilidade:** entram só os tipos pedidos (ou os do perfil) e as memórias do pack da persona ou compartilhadas. Memórias com `agents` que não incluem a persona ficam de fora.
2. **Filtro de status:** entram apenas `approved` e `proposed`, a menos que `--include-inactive` seja usado.
3. **Relevância:** com um objetivo informado, cada termo é comparado com tags (peso 4), título (3) e corpo (até 3). Os termos são normalizados (sem acento, sem stopwords) e casam por radical simples: "decisões" casa com "decisão". Memórias sem nenhum termo em comum são descartadas, exceto preferências.
4. **Ordenação:** aprovadas vêm antes de propostas. Dentro do mesmo status, contam a relevância, os temas do perfil, se a memória é marcada para a persona, se é do repositório (vale mais que a global) e se foi atualizada recentemente.
5. **Corte:** o resultado respeita o limite e um orçamento de caracteres por persona. Textos longos viram trechos, e o que ficou de fora é listado por id.
6. **Referências:** cada item traz id, arquivo, origem, data e relações de substituição.

**Nunca** se carrega o histórico inteiro: o comando lê os arquivos de memória e devolve só os itens selecionados.

## Como as personas consomem o contexto

As skills geradas pelo `agentwsmmga` já trazem a seção **Contexto Persistido**, que orienta cada persona a:

1. Rodar `agentwsmmga context --agent <pack>-<persona> --goal "<objetivo>"` no começo da tarefa, em vez de pedir o histórico, ou ler `.agentwsmmga/INDEX.md` para uma visão geral.
2. Usar `memory search --pack <pack>` ou `memory get` para aprofundar.
3. Tratar decisões aprovadas como prioritárias e citar o id de cada memória usada.
4. Consultar rejeitadas e substituídas só para entender por que um caminho foi descartado.
5. Registrar cada decisão estrutural durante a conversa, com `--pack` e a origem (`conversa AAAA-MM-DD: assunto`), como `proposed`; no fim da tarefa, listar as propostas e aprovar só com o aval do usuário.
6. Incluir `.agentwsmmga/` no commit da tarefa.
7. Nunca gravar segredos ou credenciais.

Exemplo do que uma persona recebe:

```markdown
# Contexto para agent-wsmmga-software-db (Especialista DB)

- Repositório: minha-loja
- Pack: software (memórias do pack e compartilhadas)
- Objetivo: criar tabela de cancelamento de pedidos
- Tipos consultados: Decisões arquiteturais, Regras de negócio, Conhecimento do repositório

## Decisões arquiteturais

### Migrações com Drizzle no lugar do Prisma [aprovada]

PostgreSQL mantido; migrações passam para Drizzle.

> id: `dec-20261210-migracoes-com-drizzle-9c9c` · arquivo: `.agentwsmmga/memory/dec-20261210-migracoes-com-drizzle-9c9c.md` · origem: PR #12 · substitui: dec-20261210-usar-postgresql-ec4f

## Regras de negócio

### Pedido só pode ser cancelado em até 24h [aprovada]
...
```

Para integrações (scripts, outras ferramentas), use `--format json`.

Quem gerou as skills antes desta versão precisa rodar `agentwsmmga` de novo: as skills passam a ter o pack no nome e a nova seção de Contexto Persistido. As skills com os nomes antigos são removidas na mesma hora.
