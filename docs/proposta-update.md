# Proposta: `agentwsmmga update` e skill de mantenedor

> Status: **implementada** (2026-12-17): `src/update/core.ts`, `src/cli/update-commands.ts`, `.claude/skills/agentwsmmga-maintainer/`, testes em `test/update.test.js`.
> Diferenças em relação ao plano: o update também aceita `--check` (só leitura, com `--format json`) para a skill perguntar antes; depois do `npm install -g`, as skills são geradas pelo binário recém-instalado, porque o processo atual ainda tem as personas antigas.
> Decisões: comando na CLI para todo usuário + skill de mantenedor versionada só neste repo; o update **pergunta antes** de instalar uma versão nova.

## Problema

Hoje, atualizar dá três passos manuais (README, "Atualizando a CLI"): `npm install -g <tarball>`, gerar as skills de novo com `--name` e `--tone` e conferir se deu certo. Quando um agente segue esse roteiro, ele precisa adivinhar o nome e o tom. Na sessão de 2026-12-17 isso trocou o nome das skills de games ("Eric" → "Eric Marques") sem ninguém pedir; a troca só foi pega comparando com um backup feito à mão.

Testar o build local também é manual: `npm test`, subir o painel, comparar `dist/` com a instalação global e não derrubar um painel que já estava rodando.

## Solução em duas camadas

1. **Comando determinístico `agentwsmmga update`**, distribuído para todo usuário. Faz os passos mecânicos sempre do mesmo jeito.
2. **Skill de mantenedor** em `.claude/skills/agentwsmmga-maintainer/` (versionada neste repo, não gerada pela CLI). Testa o build local, chama o `update` e explica o resultado. Não refaz os passos do comando.

## Histórias e critérios de aceite

### US1: atualizar sem perder minhas configurações
Como usuário, quero atualizar a CLI e as skills com um comando, sem ter que lembrar nome, tom, packs e ambientes.

- [ ] `agentwsmmga update` compara a versão instalada com a do GitHub (reaproveita `checkVersion`).
- [ ] Com versão nova, mostra a versão atual, a nova e as notas do CHANGELOG entre elas, e **pede confirmação** antes de instalar. `--yes` pula a pergunta (para CI e scripts).
- [ ] Instala pelo tarball da **tag da versão aprovada** (`codeload.github.com/.../tar.gz/refs/tags/v<versão>`), nunca o `main` (que pode estar à frente da última versão) nem `git+https://`.
- [ ] Gera as skills de novo **para cada instalação encontrada** (ambiente × escopo × pack, como o `scanInstalled` do painel já lista), reaproveitando o nome e o tom lidos do `SKILL.md` instalado **daquele pack**. Packs com nomes diferentes continuam diferentes.
- [ ] Sem versão nova, ainda oferece gerar as skills de novo (`--skills-only`), porque a instalação pode ter sido feita por outro caminho.
- [ ] Critério principal: depois do update, o diff dos `SKILL.md` não mostra mudança na seção "Contexto do Usuário".

### US2: poder voltar atrás
Como usuário, quero desfazer um update que deu errado.

- [ ] Antes de mexer, copia as skills e os subagentes afetados para `~/.agentwsmmga/backups/<data-hora>/`.
- [ ] `agentwsmmga update --rollback` restaura o último backup (as skills; a versão da CLI é reinstalada pelo usuário, com o comando mostrado na tela).
- [ ] Guarda só os 5 backups mais recentes; um update que não muda nada não guarda backup.

### US3: relatório do que mudou
- [ ] No fim, lista as skills e os subagentes alterados, criados e removidos (nomes antigos), e o caminho do backup.
- [ ] `--format json` para a skill e o painel consumirem.

### US4: validar o build local (skill de mantenedor)
Como mantenedor, quero checar o repo antes de publicar ou depois de um merge.

- [ ] Roda `npm test` e mostra quantos passaram e falharam.
- [ ] Sobe o painel numa **porta livre** (nunca derruba processo que ela não abriu), confere `/api/meta` e o console sem erro, e desliga só o que subiu.
- [ ] Compara `dist/` do repo com a instalação global e diz se a global está atrás, igual ou à frente.
- [ ] Se a global estiver atrás, chama `agentwsmmga update` (que pergunta antes).
- [ ] Termina com um relatório ✅/❌ por etapa.

## Melhorias depois da revisão (2026-12-17)
- Aviso das instalações de projeto que ficaram de fora: o update cruza os projetos vistos nos logs do Claude Code (30 dias, os mesmos do painel) e mostra o `--dir` para incluí-los; no `--check --format json`, vêm em `leftOut`.
- Ambientes que dividem a mesma pasta de skills saem juntos (`antigravity/codex` no projeto); o que é gerado não muda.
- Windows: o npm é chamado como `npm.cmd` com shell, porque o Node (desde 18.20/20.12) não roda `.cmd` sem shell. Os argumentos são constantes e a versão do GitHub só passa se for `x.y.z`.
- A pasta home vista por um symlink não vira mais um "projeto" no `scanInstalled` (afeta também o painel).

## Fora do escopo
- Atualizar sozinho em segundo plano.
- Publicar no npm (o release segue pelo semantic-release, `npmPublish: false`).
- Rollback da versão da CLI em si (o comando mostra como reinstalar uma tag).

## Riscos
- **Ler nome e tom do `SKILL.md`** depende do texto "Nome:" e "Tom de voz:" da persona. Mitigação: um teste que gera a skill e lê de volta; se não achar, pergunta como hoje.
- **`npm install -g` pode pedir permissão** em instalações fora do Homebrew. Mitigação: mostrar o erro e o comando para o usuário rodar.
