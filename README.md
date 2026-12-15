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

O gerador cria as skills dos packs escolhidos: **software** (6 personas, padrão) e/ou **game** (7 personas: Game Designer, Sistemas, Playtest + Dev, Review, QA e Commit; veja [Pack Game Development](#-pack-game-development)). Com os dois packs são 9 skills, sem duplicar as compartilhadas. No **Codex (app ou extensão do VS Code)**, digite `/skills` para listar as skills e invoque uma persona com `$agent-wsmmga-po`, `$agent-wsmmga-dev`, `$agent-wsmmga-db`, `$agent-wsmmga-review`, `$agent-wsmmga-qa` ou `$agent-wsmmga-commit`. No **Claude Code** (CLI, app ou extensão do VS Code), invoque com `/agent-wsmmga-po` ou peça em linguagem natural. No **Gemini CLI / Gemini Code Assist**, confira com `/skills list`; o Gemini ativa a skill pela descrição. No **Antigravity**, as skills são ativadas pela descrição.

*   **`agent-wsmmga-po` (Product Owner - Professor Xavier):** Extrai requisitos de negócio, cria histórias de usuário e estabelece critérios de aceite.
*   **`agent-wsmmga-dev` (Dev Senior - Neo):** Implementa requisitos com clareza arquitetural, segurança e foco em testes.
*   **`agent-wsmmga-db` (Especialista BD - A Oráculo):** Modela dados, consultas e decisões de persistência.
*   **`agent-wsmmga-review` (Revisor de Código - Gandalf):** Revisa alterações contra os requisitos, segurança e padrões do projeto.
*   **`agent-wsmmga-qa` (Qualidade - Exterminador T-800):** Planeja validações para fluxos principais, alternativos e cenários de borda.
*   **`agent-wsmmga-commit` (Especialista de Versionamento - Dr. Emmett Brown):** Organiza branches e commits de acordo com os padrões definidos pelo projeto.

*(Estes nomes são sugestões e a dinâmica pode ser adaptada conforme a cultura do seu time!)*

## 🏗 Stack Tecnológica & Estrutura

Para suportar essa inteligência e entregar uma CLI rápida e universal, utilizamos a seguinte stack:

*   **Linguagem Core:** TypeScript (com tipagem estrita para segurança e manutenibilidade).
*   **Ambiente de Execução:** Node.js.
*   **Formato de Distribuição:** CLI (Command Line Interface) instalada globalmente no sistema operacional.
*   **Ambientes suportados:** Claude Code (CLI, app e extensão do VS Code), Gemini CLI / Gemini Code Assist, Codex (app e extensão do VS Code) e Antigravity.

A estrutura gerada contém uma skill `SKILL.md` por agente. Codex e Antigravity usam `.agents/skills/`; Claude Code usa `.claude/skills/`; Gemini usa `.gemini/skills/`. Assim, as personas ficam disponíveis no ambiente selecionado sem instalação adicional dentro da IDE.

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
Se você usou a instalação global e quer atualizar para a última versão disponível no GitHub:
```bash
npm install -g https://codeload.github.com/ericwsmmga/agentwsmmga/tar.gz/refs/heads/main
```
Ou apenas use `agentwsmmga -v` para que o próprio CLI verifique se há atualizações!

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

A CLI perguntará quais ambientes você usa, se as skills serão instaladas no projeto ou globalmente (no seu diretório de usuário, valendo para todos os projetos), quais packs de personas quer (software e/ou game), seu nome e o tom de voz desejado. Em seguida, criará as skills no diretório compatível com cada ambiente selecionado. Para usar o Codex, selecione **Codex (app ou extensão do VS Code)**; no Codex, liste com `/skills` e invoque uma skill usando `$agent-wsmmga-po` (ou o nome de outra persona).

As pastas `.claude/skills`, `.gemini/skills` e/ou `.agents/skills` serão geradas na raiz do projeto (ou em `~/` no modo global), conforme os ambientes selecionados.

Também é possível rodar sem perguntas, útil em scripts:

```bash
agentwsmmga --env claude-code,gemini --scope project --name "Seu Nome" --tone direto

# pack de game (ou --pack software,game para os dois)
agentwsmmga --env claude-code --pack game --name "Seu Nome" --tone direto
```

### 3. Memória e Contexto dos Agentes

As personas guardam decisões arquiteturais, regras de negócio, preferências e conhecimento do repositório em `.agentwsmmga/memory/` (no projeto) e `~/.agentwsmmga/memory/` (preferências globais). No início de uma tarefa, cada persona pede só o contexto da sua responsabilidade, sem carregar o histórico das sessões anteriores:

```bash
agentwsmmga context --agent db --goal "criar tabela de cancelamento de pedidos"
agentwsmmga memory search cancelamento
agentwsmmga memory add --type decision --title "Usar PostgreSQL" --body "..." --source "docs/adr/001.md"
```

Decisões aprovadas têm prioridade; rejeitadas e substituídas só aparecem com `--include-inactive`; todo item traz a origem. Veja o guia completo em [docs/context-retrieval.md](docs/context-retrieval.md).

### 4. Fluxo de Trabalho (Orquestrando a Equipe)

O segredo do sucesso do ecossistema é o fluxo de trabalho imutável. Para o time gerar o melhor resultado possível, orquestre a chamada desses agentes na ordem certa:

![Fluxo de Desenvolvimento](assets/fluxo-desenvolvimento.png)


#### O Passo a Passo no Dia a Dia:

1. **Ideação (PO - Xavier):** Você descreve o problema ou a feature que deseja criar. O PO analisa, quebra em histórias menores e devolve a documentação oficial.
2. **Construção (Dev - Neo):** Você pega a história do PO e entrega para o Dev. Ele escreve os testes antes (TDD) e depois a implementação.
3. **Decisões de Dados (DB - Oráculo):** Se a tarefa do Dev envolver persistência, banco ou estado, o Dev **precisa** consultar o Especialista de DB. Eles debatem. Em caso de impasse, **você** decide.
4. **Inspeção (Review - Gandalf):** Terminado o código, o Reviewer entra verificando se a arquitetura foi seguida, se não há furos de segurança e se atende exatamente ao que o PO pediu.
5. **Certificação (QA - T-800):** O código teoricamente está perfeito? O QA vai tentar quebrar de todas as formas possíveis e garantir que a cobertura de testes é real.
6. **Entrega (Commit - Doc Brown):** Tudo passou? Chame o Especialista de Versionamento. Ele vai gerar as mensagens de commit semânticas (`feat:`, `fix:`, `chore:`), organizar a branch no padrão e registrar a mudança na linha do tempo imutável.

## 🎮 Pack Game Development

Para projetos de jogo, use `--pack game` (ou marque **Game Development** no assistente). O foco é ser assertivo, não perder contexto entre sessões, salvar decisões de design reutilizáveis e gastar o mínimo de tokens.

| Skill | Papel |
| --- | --- |
| `agent-wsmmga-gd` | **Game Designer:** pilares, fantasia do jogador, core loop, especificação de sistemas e contrato de feature. |
| `agent-wsmmga-systems` | **Sistemas e Economia:** balanceamento com simulação em script. |
| `agent-wsmmga-playtest` | **Playtest e Game Feel:** scorecard de 7 dimensões e síntese de playtest. |
| `agent-wsmmga-dev`, `-review`, `-qa`, `-commit` | Reaproveitados do pack software. No pack game, o Dev implementa a partir do contrato de feature, respeita a engine registrada em memória e só conclui mudança visível depois de rodar o jogo. |

**Fluxo:** GD → Dev → Playtest → Systems → Review/QA → Commit.

**Memória de design:** dois tipos novos, `game-design` (pilares, core loop, mecânicas aprovadas) e `tuning` (números, curvas, custos; só no repositório). Cada persona recebe só o que precisa: o Systems recebe tuning, o Dev e o QA não.

```bash
agentwsmmga context --agent gd --goal "sistema de crafting"
agentwsmmga memory add --type game-design --title "Pilar: exploração recompensada" --body "..." --source "design/pillars.md"
agentwsmmga memory add --type tuning --title "Curva de XP" --body "xp(n) = 100 * n^1.5" --source "sim/xp.py"
```

**Subagentes no Claude Code:** com claude-code + game, a CLI também gera em `.claude/agents/` os subagentes `wsmmga-game-researcher` (haiku), `wsmmga-design-critic` e `wsmmga-playtest-critic` (sonnet), com ferramentas restritas. O GD e o Playtest delegam pesquisa e crítica a eles; nos outros ambientes, fazem essa etapa na própria conversa, de forma resumida.

Guia completo: [docs/game-pack.md](docs/game-pack.md).

## 🤝 O Papel do Desenvolvedor (Você)

Neste ecossistema, o seu papel como humano muda de um "digitador de código" para um **Arquiteto Diretor**. 

Você é o maestro dessa orquestra. Embora a IA crie o código, você detém o poder de veto. Você resolve conflitos entre agentes, fornece contexto de negócio que a máquina não possui e direciona a arquitetura de longo prazo. A equipe obedece a você, e o projeto cresce sob a sua visão.
