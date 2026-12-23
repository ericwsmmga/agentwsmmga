# Pack Games

O pack games gera um time completo de game development, separado do pack software: nomes, personas, perfis de contexto e memórias próprios. São 12 skills, em 3 grupos, e até 8 subagentes no Claude Code. Ele roda sozinho ou ao lado do pack software, com 4 objetivos:
- ser assertivo;
- não perder contexto entre sessões;
- salvar decisões de design reutilizáveis;
- gastar o mínimo de tokens.

```bash
agentwsmmga --env claude-code --pack games --name "Seu Nome" --tone direto
agentwsmmga --env claude-code,gemini --pack software,games --name "Seu Nome" --tone direto
```

Sem `--pack`, a CLI gera só o pack software. O nome antigo `--pack game` continua aceito. Ao gerar de novo, as skills e os subagentes com os nomes antigos (sem o pack no nome) são removidos.

## Personas

Cada skill tem um perfil de contexto próprio (`agentwsmmga context --agent games-<papel>`), com os tipos de memória abaixo.

### Design e balanceamento

| Skill | Papel | Contexto padrão |
| --- | --- | --- |
| `agent-wsmmga-games-gd` | Game Designer: conceito, pilares, core loop, especificação de sistemas, contrato de feature | design do jogo, decisões, preferências |
| `agent-wsmmga-games-systems` | Sistemas, Economia e Balanceamento: fontes e sumidouros, curvas, simulação em script | tuning, design do jogo, decisões |
| `agent-wsmmga-games-playtest` | Playtest e Game Feel: scorecard de 7 dimensões, síntese de playtest | design do jogo, tuning, conhecimento do repo |

### Implementação e entrega

| Skill | Papel | Contexto padrão |
| --- | --- | --- |
| `agent-wsmmga-games-dev` | Implementa a partir do contrato de feature, respeita a engine registrada em memória, mantém números fora do código e só conclui mudança visível depois de rodar o jogo | design do jogo, decisões, conhecimento do repo, preferências |
| `agent-wsmmga-games-review` | Revisão de código: contrato de feature, custo por frame, números fixos | decisões, design do jogo, preferências, conhecimento do repo |
| `agent-wsmmga-games-qa` | Validação: critérios de aceite, casos de borda, exploits | design do jogo, decisões, conhecimento do repo |
| `agent-wsmmga-games-commit` | Versionamento sem builds nem caches; inclui `design/` e `.agentwsmmga/` | preferências, conhecimento do repo |

### Arte, conteúdo e orquestração

| Skill | Papel | Contexto padrão |
| --- | --- | --- |
| `agent-wsmmga-games-art` | Diretor de Arte: bíblia visual, auditoria dos 10 pontos que denunciam protótipo, assets gratuitos com licença segura, padronização na paleta, integração pelo manifesto, peso do build | design do jogo, decisões, conhecimento do repo, preferências |
| `agent-wsmmga-games-anim` | Animação, VFX e Juice: efeitos por código primeiro (hit-stop, flash, partículas, screen shake), surgimento e morte, transições de UI, spritesheets, FPS antes × depois | design do jogo, decisões, conhecimento do repo |
| `agent-wsmmga-games-content` | Designer de Conteúdo: diagnóstico de rejogabilidade, escada de conteúdo, cartões, pacote de lançamento e pós-lançamento | design do jogo, tuning, decisões |
| `agent-wsmmga-games-sprint` | Sprint em paralelo: preparar → descobrir → decidir → implementar (até 4 worktrees) → integrar | design do jogo, decisões, preferências |
| `agent-wsmmga-games-audit` | Auditor e Orquestrador: diagnóstico em paralelo → relatório em `design/audits/` → autorização → implementação pelas outras skills → branch e PR (sem merge) | design do jogo, decisões, conhecimento do repo, preferências |

Os dois packs não compartilham personas: com `--pack software,games` são 18 skills, e cada uma só recebe as memórias do próprio pack e as compartilhadas.

## Qual skill chamar

| Você quer... | Chame |
| --- | --- |
| Começar um jogo, definir pilares e core loop, especificar um sistema | `agent-wsmmga-games-gd` |
| Ajustar números, economia, XP, dificuldade, drop rate | `agent-wsmmga-games-systems` |
| Avaliar uma build, um vídeo ou notas de playtest | `agent-wsmmga-games-playtest` |
| Implementar uma feature ou corrigir um bug do jogo | `agent-wsmmga-games-dev` |
| Revisar código, validar uma build ou commitar | `agent-wsmmga-games-review`, `-qa`, `-commit` |
| Deixar o jogo mais bonito, trocar assets, criar a bíblia visual | `agent-wsmmga-games-art` |
| Deixar o jogo mais vivo: efeitos, impacto, animações | `agent-wsmmga-games-anim` |
| Mais conteúdo e rejogabilidade, preparar o lançamento | `agent-wsmmga-games-content` |
| Melhorar arte, animação e conteúdo de uma vez, em paralelo | `agent-wsmmga-games-sprint` |
| "Audita o jogo": diagnóstico geral, melhorias priorizadas e um PR | `agent-wsmmga-games-audit` |

## Fluxo

### Construção de uma feature

```
GD ──► Dev ──► Playtest ──► Systems ──► Review / QA ──► Commit
 ▲                │            │
 └────────────────┴────────────┘  (problemas de design voltam ao GD)
```

1. **GD:** registra pilares e core loop, especifica o sistema e entrega um contrato de feature ao Dev.
2. **Dev:** implementa o contrato, roda o jogo e registra screenshot ou gravação da mudança visível.
3. **Playtest:** avalia a sessão com o scorecard de 7 dimensões e sintetiza os problemas.
4. **Systems:** ajusta números com simulação em script e registra os aprovados como `tuning`.
5. **Review e QA:** revisam o código e validam contra o contrato de feature.
6. **Commit:** organiza a branch e os commits.

### Polimento e conteúdo

```
Art ─────┐
Anim ────┼──► Sprint (até 4 implementações em paralelo, cada uma numa worktree) ──► Playtest (antes × depois)
Content ─┘
   └──► Systems valida todo conteúdo novo antes de dar como pronto
```

- **Art** cria ou segue a bíblia visual, audita o visual e propõe assets em tabela; nada é baixado sem a sua aprovação.
- **Anim** começa pelo juice feito só com código e entrega cada efeito como uma tarefa pequena e independente.
- **Content** entrega cartões e um pacote de lançamento; cada item gera os pedidos de arte e de efeitos.
- **Sprint** junta tudo num plano de uma página, roda as tarefas independentes em paralelo e integra uma branch por vez.

### Auditoria contínua

Peça "audita o jogo" ou chame `agent-wsmmga-games-audit`:

1. Lê as regras do projeto e a última auditoria em `design/audits/`; se houver uma, audita só o que mudou e as áreas com nota baixa.
2. Diagnostica em paralelo com os críticos de design, feel e visual, o gerador de conteúdo e o auditor técnico.
3. Entrega um relatório de uma página com notas por área (Design, Game feel, Visual, Conteúdo, Técnico, Publicação) e até 10 melhorias por impacto × esforço, separando o que bloqueia o lançamento.
4. Pede autorização em rodadas de até 4 itens.
5. Implementa o aprovado pelas skills certas (GD, Systems, Art, Anim, Content) e por implementadores em paralelo.
6. Entrega a branch `feat/melhorias-<data>` com PR aberto: pedido × realizado, notas antes × depois, prints e pendências. O merge fica com você.

## Estrutura nos projetos de jogo

As personas mantêm a documentação versionada junto do código:

```
design/
  concept.md           # pitch de 1 frase, fantasia do jogador, público, referências (GD)
  pillars.md           # 3 pilares + pergunta-teste de cada (GD)
  core-loop.md         # loop em 3 linhas + loops de sessão e meta (GD)
  systems-index.md     # sistemas, dependências e ordem de design (GD)
  gdd/<sistema>.md     # um arquivo por sistema (GD)
  sim/                 # scripts de simulação de balanceamento (Systems)
  playtests/<data>.md  # scorecards e notas de playtest (Playtest)
  audits/<data>.md     # relatórios de auditoria (Audit)
  open.md              # itens [ABERTO] (GD)
docs/
  ART_GUIDELINES.md    # bíblia visual: câmera, estilo, paleta, contorno, luz (Art)
  ASSET_CREDITS.md     # arquivo, autor, link e licença de cada asset (Art)
public/assets/<categoria>/  # assets em kebab-case, registrados no manifesto (Art)
.agentwsmmga/
  memory/              # decisões, uma por arquivo
  INDEX.md             # índice das memórias ativas
```

Os caminhos de `docs/` e `public/assets/` são o padrão de um jogo web (ex.: Phaser). Se o projeto já tiver outra convenção, as personas seguem a do projeto.

O contrato de feature (objetivo, regras, critérios de aceite, números, arquivos prováveis e o que NÃO fazer) é o que passa do GD para o Dev, nunca o histórico da conversa.

Os arquivos de `design/` são a fonte completa. A memória guarda só o essencial de cada decisão, com `--source` apontando para o arquivo. Assim o contexto de cada persona continua pequeno, e o detalhe é lido só quando necessário.

## Memória de design

| Tipo | Guarda | Escopo |
| --- | --- | --- |
| `game-design` | Pilares, fantasia do jogador, core loop, mecânicas aprovadas | repositório ou global |
| `tuning` | Números de balanceamento, curvas, custos | só repositório (é volátil) |

```bash
agentwsmmga memory add --type game-design --title "Pilar: exploração recompensada" \
  --body "Todo desvio do caminho principal dá recompensa." --tags pilar --source "design/pillars.md"

agentwsmmga memory add --type tuning --title "Curva de XP" \
  --body "xp(n) = 100 * n^1.5, validada até o nível 30." --tags curva,progressao --source "design/sim/xp.py"

agentwsmmga context --agent games-systems --goal "balancear economia de ouro"
```

Regras:
- **Aprovação:** memórias nascem como `proposed`; só o usuário aprova (`memory status <id> approved`).
- **Tuning:** fica fora do contexto do Dev e do QA para economizar tokens. Quem recebe números é o Systems, o Playtest e o Content.
- **Pack:** `game-design` e `tuning` já nascem no pack games. Decisões de jogo de outros tipos (engine, padrão de código) vão com `--pack games`, para não aparecerem no contexto do pack software.
- **Histórico de decisões:** uma decisão de design trocada usa `--supersedes` e mantém o motivo no histórico; consulte com `--include-inactive`.

## Subagentes no Claude Code

Quando `claude-code` e o pack `games` são escolhidos juntos, a CLI gera em `.claude/agents/` (ou `~/.claude/agents/` no escopo global):

| Subagente | Modelo | Ferramentas | Uso | Quem chama |
| --- | --- | --- | --- | --- |
| `wsmmga-games-researcher` | haiku | Read, Grep, Glob, WebSearch, WebFetch | Pesquisa de jogos comparáveis e referências | GD |
| `wsmmga-games-design-critic` | sonnet | Read, Grep, Glob | Crítica adversarial de especificações e contratos de feature | GD, Audit |
| `wsmmga-games-playtest-critic` | sonnet | Read, Grep, Glob | Scorecard de game feel a partir de prints, logs ou notas | Playtest, Audit |
| `wsmmga-games-asset-scout` | haiku | Read, Grep, Glob, WebSearch, WebFetch | Assets gratuitos de uma categoria com link e licença, sem baixar nada | Art, Sprint |
| `wsmmga-games-visual-critic` | sonnet | Read, Grep, Glob | Os 10 problemas visuais mais graves a partir de prints | Art, Sprint, Audit |
| `wsmmga-games-content-ideator` | sonnet | Read, Grep, Glob | 4 a 6 cartões de conteúdo de uma categoria | Content, Sprint, Audit |
| `wsmmga-games-polish-implementer` | sonnet | Read, Grep, Glob, Edit, Write, Bash | Uma tarefa de polimento ou conteúdo numa worktree própria (`isolation: worktree`), sem push nem merge | Sprint, Audit |
| `wsmmga-games-tech-auditor` | sonnet | Read, Grep, Glob, Bash | Testes, build, peso, desempenho, arquitetura e checklist de publicação, sem editar | Audit |
| `wsmmga-games-integrity-auditor` | sonnet | Read, Grep, Glob, Bash | Save corrompido, estados sem saída, economia, placar, segredos no pacote e falha de SDK, sem editar | QA, Launch |

Subagentes começam sem ver a conversa. Por isso, as skills sempre passam no pedido os pilares, o core loop, a bíblia visual (resumo) e os arquivos relevantes. Isso mantém a conversa principal enxuta. Nos outros ambientes (Gemini, Codex, Antigravity), essa etapa é feita na própria conversa, de forma resumida.

## Assets gratuitos: regras da persona de arte

- Ordem de busca: Kenney (CC0), coleções CC0 do itch.io e do OpenGameArt, Poly Haven e ambientCG (texturas), Freesound filtrado por CC0, packs CC0 de música.
- Aceita CC0, CC-BY e licença comercial explícita. Rejeita NC, ND, "uso pessoal", sem licença, sprites extraídos de outros jogos, fan art e imitação de personagens ou marcas.
- Todo asset é registrado em `docs/ASSET_CREDITS.md` do jogo, e o usuário aprova antes de qualquer download.

## Acompanhar no painel

`agentwsmmga ui` mostra quais skills e subagentes do pack games foram chamados, em qual projeto e quais sessões estão rodando agora, além das memórias de cada jogo, com botões para aprovar ou rejeitar. Veja [painel.md](painel.md).
