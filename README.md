# agentwsmmga

Uma CLI interativa instalável globalmente que gera e configura automaticamente um time especializado de Agentes de IA (Personas) no seu projeto. 

Feito para funcionar com **Claude Code**, **Gemini**, **Codex** e **Antigravity** (inclusive pelas extensões do VS Code).

## 👑 Governança Principal (A Lei da Equipe)

Para garantir a qualidade, segurança e alinhamento do projeto, nossa equipe de agentes opera sob as seguintes regras inegociáveis:

1. **Humano no Comando:** A IA sugere, debate e implementa, mas a decisão final, especialmente em impasses, é sempre do usuário (o Humano).
2. **TDD Inviolável (Test-Driven Development):** O código de produção só entra se estiver coberto. O Dev tem a obrigação de manter a cobertura de testes sempre **acima de 80%**.
3. **Trilha Imutável de Decisões:** Todo debate, alteração de requisito ou mudança de arquitetura é documentado. Nenhuma decisão tomada e aprovada desaparece no vazio; mantemos um histórico claro do porquê cada caminho foi escolhido.

## 🕹 Cultura Pop e Comunicação (Anos 80/90/00)

O ambiente de desenvolvimento não precisa ser chato! Nossos agentes são programados para interagir entre si e com você de forma **amigável e divertida**. Sempre que possível, as interações contarão com referências e piadas da cultura pop dos anos 80, 90 e 2000. Prepare-se para ver um "You shall not pass!" em um Code Review ou um "Hasta la vista, bug!" do QA.

### 🎭 Nossas Personas (O Ecossistema)

Cada agente possui não apenas uma função técnica, mas também um "personagem" que dita seu tom e personalidade nas conversas. Embora tragam uma pitada de cultura pop para deixar o ambiente leve, eles são **diretos e focados**, sem enrolação ou jogar conversa fora.

O gerador cria as skills dos packs escolhidos. Cada pack é um time completo e separado, com o pack no nome da skill (`agent-wsmmga-<pack>-<papel>`): **software** (8 personas, padrão) e **games** (16 personas; veja [Pack Games](#-pack-games)). Com os dois packs são 24 skills, e um pack nunca mistura personas, contexto ou memórias com o outro. No **Codex (app ou extensão do VS Code)**, digite `/skills` para listar e invoque com `$agent-wsmmga-software-po`. No **Claude Code** (CLI, app ou extensão do VS Code), invoque com `/agent-wsmmga-software-po` ou peça em linguagem natural. No **Gemini CLI / Gemini Code Assist**, confira com `/skills list`; o Gemini ativa a skill pela descrição. No **Antigravity**, as skills são ativadas pela descrição.

Pack **software**:

*   **`agent-wsmmga-software-po` (Product Owner - Professor Xavier):** Extrai requisitos de negócio, cria histórias de usuário e estabelece critérios de aceite.
*   **`agent-wsmmga-software-dev` (Dev Senior - Neo):** Implementa requisitos com clareza arquitetural, segurança e foco em testes.
*   **`agent-wsmmga-software-db` (Especialista BD - A Oráculo):** Modela dados, consultas e decisões de persistência.
*   **`agent-wsmmga-software-security` (Segurança - Trinity):** Modelo de ameaças (STRIDE e riscos de IA), OWASP Top 10, segredos, dependências e dados pessoais (LGPD). Antes de subir, roda o **portão**: 12 verificações com evidência e o veredito SUBIR, SUBIR COM RESSALVAS ou NÃO SUBIR. Também orienta em caso de chave vazada e inspeciona skill ou MCP de terceiros. Achados críticos e altos bloqueiam a entrega; nunca ataca sistemas de terceiros ou de produção.
*   **`agent-wsmmga-software-devops` (DevOps e Plataforma - Scotty):** CI/CD, release, ambientes, deploy e rollback, observabilidade e infraestrutura como código. Deploy e mudança de infraestrutura real sempre pedem o seu ok.
*   **`agent-wsmmga-software-review` (Revisor de Código - Gandalf):** Revisa alterações contra os requisitos, segurança e padrões do projeto.
*   **`agent-wsmmga-software-qa` (Qualidade - Exterminador T-800):** Planeja validações para fluxos principais, alternativos e cenários de borda.
*   **`agent-wsmmga-software-commit` (Especialista de Versionamento - Dr. Emmett Brown):** Organiza branches e commits de acordo com os padrões definidos pelo projeto.

No Claude Code, o pack software também gera 6 subagentes em `.claude/agents/`, cada um com o mínimo de ferramentas:

| Subagente | Ferramentas | Para quê |
| --- | --- | --- |
| `wsmmga-software-plan-critic` | só leitura | Refuta o plano e a arquitetura antes da parada 1 |
| `wsmmga-software-security-auditor` | leitura + comandos | Varre acesso, injeção, segredos, dependências, CI e confiabilidade, seguindo o dado da entrada até o dano |
| `wsmmga-software-security-verifier` | só leitura | Tenta derrubar cada achado do auditor: confirmado, descartado ou inconclusivo |
| `wsmmga-software-researcher` | leitura + web | Compara bibliotecas, padrões e APIs, sempre com link |
| `wsmmga-software-test-runner` | leitura + comandos | Roda testes, lint e build e devolve só o resumo e as falhas |
| `wsmmga-software-implementer` | edição, numa worktree própria | Implementa tarefas independentes em paralelo |

*(Estes nomes são sugestões e a dinâmica pode ser adaptada conforme a cultura do seu time!)*

## 🏗 Stack Tecnológica & Estrutura

Para suportar essa inteligência e entregar uma CLI rápida e universal, utilizamos a seguinte stack:

*   **Linguagem Core:** TypeScript (com tipagem estrita para segurança e manutenibilidade).
*   **Ambiente de Execução:** Node.js.
*   **Formato de Distribuição:** CLI (Command Line Interface) instalada globalmente no sistema operacional.
*   **Ambientes suportados:** Claude Code (CLI, app e extensão do VS Code), Gemini CLI / Gemini Code Assist, Codex (app e extensão do VS Code) e Antigravity.
*   **Painel local:** React + Vite + Tailwind em `web/`, com build em `dist/web`, servido pela própria CLI (`agentwsmmga ui`) com `node:http`, sem dependências extras.
*   **Memória:** arquivos Markdown com frontmatter em `.agentwsmmga/`, versionados com o código, e busca por palavras-chave, sem embeddings nem banco.

A estrutura gerada contém uma skill `SKILL.md` por agente. Personas com mais conhecimento (Segurança e QA de Jogos) levam também uma pasta `references/`, aberta só quando a tarefa pede. Codex e Antigravity usam `.agents/skills/`; Claude Code usa `.claude/skills/`; Gemini usa `.gemini/skills/`. Assim, as personas ficam disponíveis no ambiente selecionado sem instalação adicional dentro da IDE.

## 🚀 Como Utilizar (O Workflow)

A ferramenta foi projetada para atuar como uma biblioteca (CLI) global no seu computador, mantendo sua máquina organizada.

### 1. Instalação e Execução

Você pode executar o gerador de duas formas.

**Opção A: Executar via npx (Recomendado)**
Não precisa instalar nada globalmente, basta rodar o comando abaixo no diretório do seu projeto:
```bash
npx github:ericwsmmga/agentwsmmga
```

**Opção B: Instalação Global (NPM)**
Se preferir ter o comando sempre disponível no seu terminal:
```bash
# Instalar globalmente
npm install -g https://codeload.github.com/ericwsmmga/agentwsmmga/tar.gz/refs/heads/main

# Executar
agentwsmmga
```

> Use a URL do tarball (e não `git+https://`): no npm 11 a instalação global via `git+` pode criar um link para uma pasta temporária, que é apagada e deixa o comando `agentwsmmga` quebrado.

### ♻️ Atualizando a CLI
Um comando atualiza a CLI pelo GitHub e gera as skills de novo, mantendo o nome, o tom, os packs e os ambientes de cada instalação (lidos das próprias skills, então um pack não pega o nome do outro):
```bash
agentwsmmga update
```
Ele mostra a versão nova e as novidades do CHANGELOG e **pergunta antes** de instalar. Instala a tag da versão que você aprovou (não o que estiver no `main`). Antes de mexer nas skills, faz backup em `~/.agentwsmmga/backups/` (os 5 mais recentes; se nada mudar, o backup é descartado) e, no fim, lista o que foi alterado, criado e removido.

```bash
agentwsmmga update --check          # só mostra versões, novidades e instalações encontradas
agentwsmmga update --skills-only    # não atualiza a CLI; só gera as skills de novo
agentwsmmga update --rollback       # volta as skills ao último backup
agentwsmmga update --yes            # sem perguntas (scripts e agentes que já pediram o ok)
```
O global entra sempre; projetos entram pela pasta atual ou por `--dir pasta1,pasta2`. Se algum projeto que você usou nos últimos 30 dias (pelos logs do Claude Code, os mesmos do painel) tiver skills do agentwsmmga e ficar de fora, o update avisa e mostra o `--dir` para incluir. No projeto, Codex e Antigravity aparecem juntos (`antigravity/codex`) porque usam a mesma pasta `.agents/skills`. Para atualizar só a CLI à mão:
```bash
npm install -g https://codeload.github.com/ericwsmmga/agentwsmmga/tar.gz/refs/heads/main
```

> Quem mantém este repositório tem a skill `agentwsmmga-maintainer` (em `.claude/skills/`, só neste repo): testa o build, sobe o painel numa porta livre, compara o `dist` com a instalação global e chama o `update`.

### 🗑️ Removendo a CLI (Instalação Global)
Caso não queira mais utilizar a ferramenta instalada globalmente, basta rodar:
```bash
npm uninstall -g agentwsmmga
```


### 2. Configurando um Projeto (Setup Inicial)

Vá para a pasta raiz de qualquer projeto que você queira implementar a governança da equipe e execute:

```bash
agentwsmmga
```

A CLI perguntará quais ambientes você usa, se as skills serão instaladas no projeto ou globalmente (no seu diretório de usuário, valendo para todos os projetos), quais packs de personas quer (software e/ou games), seu nome e o tom de voz desejado. Em seguida, criará as skills no diretório compatível com cada ambiente selecionado. Para usar o Codex, selecione **Codex (app ou extensão do VS Code)**; no Codex, liste com `/skills` e invoque uma skill usando `$agent-wsmmga-software-po` (ou o nome de outra persona).

As pastas `.claude/skills`, `.gemini/skills` e/ou `.agents/skills` serão geradas na raiz do projeto (ou em `~/` no modo global), conforme os ambientes selecionados.

Também é possível rodar sem perguntas, útil em scripts:

```bash
agentwsmmga --env claude-code,gemini --scope project --name "Seu Nome" --tone direto

# pack games (ou --pack software,games para os dois)
agentwsmmga --env claude-code --pack games --name "Seu Nome" --tone direto
```

#### Uso automático no projeto (Claude Code)

Para não precisar digitar `/agent-wsmmga-...`, crie a regra na pasta do projeto:

```bash
agentwsmmga rule install --pack software    # ou games, ou software,games
agentwsmmga rule status                     # existe? está em dia?
agentwsmmga rule remove
```

Ela diz ao Claude Code qual agente chamar para cada tipo de pedido: ideia nova vai para o PO (ou GD), código vai para o Dev, revisão vai para o Review. Pergunta rápida e comando simples continuam sem agente, e ajuste pequeno não passa pelo plano nem pelas paradas. O que você pedir na hora vale mais que a regra.

A mesma regra cuida das decisões do projeto, com ou sem agente: antes de trabalhar, o Claude lê o `.agentwsmmga/INDEX.md`; quando você fecha uma decisão importante, ele a registra como **proposta** e, no fim da tarefa, pergunta quais aprovar.

A regra fica em `.claude/rules/agentwsmmga.md`; o `CLAUDE.md` e o `AGENTS.md` do projeto não são alterados. Inclua o arquivo no commit para ela valer também nas worktrees. O `agentwsmmga update` rodado no projeto (ou com `--dir`) mantém a regra em dia, e remover as skills do projeto pelo painel também a remove. É uma instrução, não uma trava: o Claude decide pela leitura do pedido, e a aba Atividade mostra quantos chats usaram agente.

Ao gerar de novo, a CLI remove as skills com os nomes antigos (sem o pack, ex.: `agent-wsmmga-dev`) de todas as pastas de ambiente daquele destino (`.claude`, `.gemini`, `.agents`), mas só as que ela mesma criou.

Para reinstalar do zero (por exemplo, para tirar um pack ou um ambiente que você não usa mais), use `--clean`: a CLI remove tudo o que ela gerou naquele destino, em todos os ambientes, e gera só o que foi pedido:

```bash
agentwsmmga --env claude-code --scope global --pack software,games --name "Seu Nome" --tone direto --clean
```

### 3. Memória e Contexto dos Agentes

As decisões importantes do projeto (arquitetura, stack ou engine, critérios, regras de negócio, padrões, pilares de design) ficam salvas **dentro do projeto**, em `.agentwsmmga/memory/`, um arquivo Markdown por decisão, e são **versionadas no git junto com o código**. Preferências pessoais podem ir para `~/.agentwsmmga/memory/` (`--global`).

- **Registradas durante a conversa:** as skills orientam a persona a registrar cada decisão estrutural na hora em que o usuário a toma, como `proposed`. No fim da tarefa, ela lista as propostas e pergunta quais aprovar. Nada é aprovado sem você.
- **Separadas por pack:** cada memória tem um `pack` (`software`, `games` ou compartilhada). A persona de um pack só recebe as memórias dele e as compartilhadas.
- **Baratas de consultar:** `.agentwsmmga/INDEX.md` traz uma linha por memória ativa, agrupada por pack e tipo. No início da tarefa, a persona pede só o contexto da sua responsabilidade, com limite de itens e de caracteres:

```bash
agentwsmmga context --agent software-db --goal "criar tabela de cancelamento de pedidos"
agentwsmmga memory search cancelamento --pack software
agentwsmmga memory add --pack software --type decision --title "Usar PostgreSQL" --body "..." --source "conversa 2026-12-16: banco"
agentwsmmga memory index    # regera o INDEX.md
```

Decisões aprovadas têm prioridade; rejeitadas e substituídas só aparecem com `--include-inactive`; todo item traz a origem. Veja o guia completo em [docs/context-retrieval.md](docs/context-retrieval.md).

### 4. Painel local

```bash
agentwsmmga ui            # abre http://127.0.0.1:4545
```

Um painel em React, leve e só local, para acompanhar os agentes da sua máquina:

- **Atividade:** cada conversa como uma árvore chat → skill → subagente, com status, última ação e a worktree de cada subagente. Dá para separar por projeto e ver numa **sala isométrica em pixel art**, com os agentes como personagens trabalhando, ou na **visão profissional**, em lista. Os dados vêm dos logs locais do Claude Code e são só lidos.
- **Agentes instalados:** skills e subagentes por pack, ambiente e escopo (global ou projeto), com aviso de nomes antigos e botões para limpar os nomes antigos, **remover tudo** de um local ou **reinstalar** do zero.
- **Memórias:** busca e filtros por pack e status, com botões para aprovar ou rejeitar as propostas.
- **Gerar packs:** gera ou reinstala packs no global ou num projeto, sem terminal, com a opção de reinstalação limpa.

O servidor escuta só em `127.0.0.1` e recusa requisições de outros sites. Detalhes em [docs/painel.md](docs/painel.md).

**Captura de sessões (opcional, desligada por padrão):** `agentwsmmga capture on` e `agentwsmmga capture install` ligam hooks no Claude Code que guardam só metadados das sessões num journal local e identificam candidatos a memória quando você pede ("lembra disso", "a partir de agora…"). Você revisa na caixa de entrada da aba Memórias; nada é aprovado sozinho e nada sai da máquina. Detalhes em [docs/captura.md](docs/captura.md).

### 5. Fluxo de Trabalho (Orquestrando a Equipe)

O segredo do sucesso do ecossistema é o fluxo de trabalho imutável. Para o time gerar o melhor resultado possível, orquestre a chamada desses agentes na ordem certa:

![Fluxo de Desenvolvimento](assets/fluxo-desenvolvimento.png)


#### O Passo a Passo no Dia a Dia:

1. **Ideação (PO - Xavier):** Você descreve o problema ou a feature que deseja criar. O PO analisa, quebra em histórias menores e devolve a documentação oficial.
2. **Construção (Dev - Neo):** Você pega a história do PO e entrega para o Dev. Ele escreve os testes antes (TDD) e depois a implementação.
3. **Decisões de Dados (DB - Oráculo):** Se a tarefa do Dev envolver persistência, banco ou estado, o Dev **precisa** consultar o Especialista de DB. Eles debatem. Em caso de impasse, **você** decide.
4. **Inspeção (Review - Gandalf):** Terminado o código, o Reviewer entra verificando se a arquitetura foi seguida, se não há furos de segurança e se atende exatamente ao que o PO pediu.
5. **Certificação (QA - T-800):** O código teoricamente está perfeito? O QA vai tentar quebrar de todas as formas possíveis e garantir que a cobertura de testes é real.
6. **Entrega (Commit - Doc Brown):** Tudo passou? Chame o Especialista de Versionamento. Ele vai gerar as mensagens de commit semânticas (`feat:`, `fix:`, `chore:`), organizar a branch no padrão e registrar a mudança na linha do tempo imutável.

#### Modo autônomo (padrão)

As personas trabalham em **modo autônomo**: decidem pela própria recomendação, passam a demanda umas para as outras **na mesma conversa** e só param em dois pontos:

1. **Parada 1, plano e arquitetura** (antes de qualquer código): o plano, a arquitetura, as decisões que tomaram sozinhas (com o motivo, a alternativa descartada e quem recomendou), as refutações e as pendências. Se discordar de algo, é só dizer; nada é implementado antes do seu ok.
2. **Parada 2, testes** (depois de implementar e revisar): o que foi feito e a pergunta se segue para os testes.

Em toda passagem há **refutação**: quem recebe questiona antes de aceitar (até 5 objeções, no máximo 2 rodadas), verificando a fonte em vez de só argumentar. Toda afirmação de fato cita a fonte (`arquivo:linha`, doc, memória, comando, link); o que não tiver fonte é marcado como suposição e não vira decisão. Apagar dados, dependência nova, download de asset, segredos e mudança de decisão aprovada nunca são decididos sozinhos: vão como pendência para a parada 1.

A demanda vive num **plano em arquivo**, versionado com o código, que cada persona lê em vez do histórico da conversa:
```bash
agentwsmmga plan new --title "Login com Google" --pack software   # cria .agentwsmmga/plans/<id>.md
agentwsmmga plan list                                              # planos e a fase de cada um
agentwsmmga plan get <id>
agentwsmmga plan phase <id> parada-1                               # refinamento, parada-1, implementacao, revisao, parada-2, testes, concluido
```
As decisões automáticas viram memórias `proposed` com as tags `auto` e `plan:<id>` (`memory add ... --auto --plan <id>`), e o seu ok na parada 1 aprova todas de uma vez (`agentwsmmga memory approve --plan <id>`). Prefere o jeito antigo, perguntando a cada passo? Gere com `--autonomia guiada` (ou escolha "Guiado" no painel). O `agentwsmmga update` mantém o modo de cada instalação. Detalhes em [docs/proposta-modo-autonomo.md](docs/proposta-modo-autonomo.md).

#### Aba Decisões do painel

No painel (`agentwsmmga ui`), a aba **Decisões** junta o que as personas decidiram e o que já vale como regra:

- **Planos:** cada plano com as fases (refinamento, parada 1, implementação, revisão, parada 2, testes, concluído), quem conduz, os vereditos e o botão **Aprovar propostas**, que é o ok da parada 1 em lote.
- **Decisões:** filtros por plano, persona, pack, origem (🤖 automática × 👤 sua) e status. Cada uma tem **Aprovar**, **Rejeitar** e **Substituir**: a sua versão entra aprovada e a da persona vira substituída, o que conta como mudança de rumo na taxa de acerto.
- **Padrões do projeto:** decisões, regras de negócio, preferências e design aprovados, agrupados por tema, com a data e a origem.
- **Conflitos:** decisão automática pendente no mesmo assunto de um padrão aprovado aparece em destaque. A semelhança aponta o mesmo assunto, não prova contradição: confira antes de aprovar.

#### Taxa de acerto das personas

Quando você responde a uma parada, a persona registra o seu veredito: *aprovado* (ok sem refutação nem mudança), *ajustado* (ok, mas mudando o percurso, a estrutura ou alguma decisão) ou *rejeitado* (refazer). As decisões automáticas também contam: aprovada, reprovada ou trocada depois (substituída). Juntando as duas fontes, o agentwsmmga calcula quanto das recomendações de cada persona você aceitou de primeira:

```bash
agentwsmmga plan verdict <id> parada-1 ajustado --nota "trocar a fila por Redis"   # as personas rodam isto sozinhas
agentwsmmga stats                                                                  # taxa geral e por persona (--format json)
```

No painel (`agentwsmmga ui`), a aba **Acerto** mostra a taxa de acerto, quantas paradas foram aprovadas de primeira, quantas decisões automáticas foram aprovadas, o total de aprovados, ajustados e rejeitados, uma barra por persona e os últimos vereditos. Só o primeiro veredito de cada parada entra no percentual; as rodadas seguintes aparecem marcadas como "nova rodada". Decisões que ainda aguardam você ficam fora da conta.

## 🎮 Pack Games

Para projetos de jogo, use `--pack games` (ou marque **games** no assistente). É um time completo, separado do pack software, com foco em ser assertivo, não perder contexto entre sessões, salvar decisões de design reutilizáveis e gastar o mínimo de tokens.

| Skill | Papel |
| --- | --- |
| `agent-wsmmga-games-gd` | **Game Designer:** conceito, pilares, core loop, especificação de sistemas e contrato de feature. |
| `agent-wsmmga-games-systems` | **Sistemas, Economia e Balanceamento:** tabelas e simulação em script. |
| `agent-wsmmga-games-playtest` | **Playtest e Game Feel:** scorecard de 7 dimensões e síntese de playtest. |
| `agent-wsmmga-games-dev` | **Dev de Jogos:** implementa a partir do contrato de feature, na engine registrada em memória, e só conclui mudança visível depois de rodar o jogo. |
| `agent-wsmmga-games-review` | **Review:** contrato de feature, custo por frame, números fixos no código. |
| `agent-wsmmga-games-qa` | **QA:** critérios de aceite, casos de borda, exploits e integridade (save, travas, economia, placar). |
| `agent-wsmmga-games-commit` | **Commit:** sem builds nem caches; inclui `design/` e `.agentwsmmga/`. |
| `agent-wsmmga-games-art` | **Diretor de Arte:** bíblia visual, auditoria, assets gratuitos com licença segura (CC0 primeiro), padronização na paleta e créditos em `docs/ASSET_CREDITS.md`. |
| `agent-wsmmga-games-anim` | **Animação, VFX e Juice:** efeitos de impacto, morte e coleta, transições de UI e spritesheets, com foco em clareza e desempenho. |
| `agent-wsmmga-games-content` | **Designer de Conteúdo:** inimigos, armas e evoluções, eventos, progressão e desafios, com pacote de lançamento por impacto × custo. |
| `agent-wsmmga-games-audio` | **Áudio:** mapa de áudio (todo impacto tem som), música por clima, mixagem por canal e sons CC0 leves para web. |
| `agent-wsmmga-games-ui` | **UI e UX de jogo:** HUD, menus, toque no celular, onboarding jogando e acessibilidade. |
| `agent-wsmmga-games-techart` | **Arte técnica e 3D:** modelos CC0 (Kenney, Quaternius) ou gerados localmente com TRELLIS.2 (MIT), renderizados em sprites pelo Blender sem interface, atlas do Phaser e orçamento de peso. |
| `agent-wsmmga-games-sprint` | **Sprint em paralelo:** orquestra arte, animação e conteúdo com subagentes, cada implementação numa worktree própria. |
| `agent-wsmmga-games-audit` | **Auditor e Orquestrador:** audita design, feel, visual, conteúdo, técnico e publicação em paralelo, propõe melhorias, pede autorização, coordena as outras skills e entrega uma branch com PR aberto (o merge é seu). |
| `agent-wsmmga-games-launch` | **Lançamento:** checklist da plataforma (Poki), peso e carga do build, SDK, página e thumbnails, métricas e plano de atualizações. Publicar é sempre seu. |

**Fluxos:**
- **Feature:** GD → Dev → Playtest → Systems → Review/QA → Commit.
- **Polimento e conteúdo:** Art, Anim e Content propõem; o Sprint roda até 4 implementações em paralelo, cada uma numa worktree; o Playtest compara antes × depois.
- **Auditoria:** peça "audita o jogo" ao `agent-wsmmga-games-audit`. Ele dá nota por área, propõe até 10 melhorias, pede autorização, coordena as outras skills e entrega uma branch com PR aberto. O merge é seu.

**Não sabe qual chamar?** Começar ou especificar → `gd`; números → `systems`; avaliar build → `playtest`; implementar → `dev`; deixar bonito → `art`; deixar vivo → `anim`; som → `audio`; interface e tutorial → `ui`; 3D e sprites → `techart`; publicar → `launch`; mais conteúdo → `content`; tudo de uma vez → `sprint`; diagnóstico geral → `audit`.

**Memória de design:** `game-design` (pilares, core loop, mecânicas aprovadas) e `tuning` (números, curvas, custos; só no repositório) já nascem no pack games. O Systems, o Playtest e o Content recebem tuning; o Dev e o QA de jogos não. Nos projetos de jogo, as personas também mantêm `design/` (pilares, GDD, simulações, playtests, auditorias), a bíblia visual e os créditos de assets.

```bash
agentwsmmga context --agent games-gd --goal "sistema de crafting"
agentwsmmga memory add --type game-design --title "Pilar: exploração recompensada" --body "..." --source "design/pillars.md"
agentwsmmga memory add --pack games --type decision --title "Engine Godot 4" --body "..." --source "conversa 2026-12-16: engine"
```

**Subagentes no Claude Code:** com claude-code + games, a CLI também gera em `.claude/agents/` os subagentes `wsmmga-games-researcher` e `wsmmga-games-asset-scout` (haiku), `wsmmga-games-design-critic`, `wsmmga-games-playtest-critic`, `wsmmga-games-visual-critic` e `wsmmga-games-content-ideator` (sonnet, só leitura), `wsmmga-games-tech-auditor` (sonnet, roda as verificações sem editar), `wsmmga-games-integrity-auditor` (sonnet, sem editar: save corrompido, travas, economia que duplica, placar burlável e falha de SDK), `wsmmga-games-polish-implementer` (sonnet, edita numa worktree própria), `wsmmga-games-integration-critic` (sonnet, só leitura: conflitos entre design, números, visual, animação, áudio e UI antes da parada 1), `wsmmga-games-audio-scout` (haiku, busca sons CC0 sem baixar) e `wsmmga-games-asset-pipeline` (sonnet, renderiza modelos 3D em sprites com o Blender numa worktree própria). As skills delegam pesquisa, crítica e implementações independentes a eles; nos outros ambientes, fazem essa etapa na própria conversa, de forma resumida.

Guia completo: [docs/game-pack.md](docs/game-pack.md).

**Um pack novo** (ex.: viagens) segue o mesmo molde: o id em `src/packs.ts`, as personas em `src/personas/<pack>.ts` e os perfis de contexto em `src/context/profiles.ts`.

## 🤝 O Papel do Desenvolvedor (Você)

Neste ecossistema, o seu papel como humano muda de um "digitador de código" para um **Arquiteto Diretor**. 

Você é o maestro dessa orquestra. Embora a IA crie o código, você detém o poder de veto. Você resolve conflitos entre agentes, fornece contexto de negócio que a máquina não possui e direciona a arquitetura de longo prazo. A equipe obedece a você, e o projeto cresce sob a sua visão.

## 📄 Licença

Distribuído sob a licença ISC. Veja o arquivo [LICENSE](LICENSE).
