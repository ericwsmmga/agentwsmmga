# Proposta: segurança e confiabilidade no agentwsmmga

> Status: **fases 0 e 1 implementadas** (2026-12-23); fases 2, 3 e 4 pendentes. Analisado sobre a v1.15.0 (`a6360a4`): as linhas citadas são dessa versão.
> Parte da fase 2 já entrou no texto das personas (critério de abuso no PO, portão antes da parada 2, integridade antes do lançamento). Falta o comando `plan gate` e o bloqueio no painel.

## Resumo

O time já tem segurança: a skill `software-security` (Trinity) e o subagente `wsmmga-software-security-auditor`, criados na 1.13.0. A recomendação é **não criar outra persona de segurança** e fechar cinco lacunas:

1. Não existe um **portão**: nada responde "posso subir?" com critério fixo e prova.
2. **Ninguém refuta o achado de segurança.** Quem encontra também confirma, o que contraria a regra "todo autor tem um refutador".
3. O **pack games não tem checagem de integridade** (save, travas, economia, placar).
4. **Skills de terceiros entram sem inspeção**, e esse virou um caminho real de ataque.
5. O conhecimento cabe num único `SKILL.md`, e a lista usada ainda segue a numeração antiga da OWASP.

## O que foi implementado

| Peça | O que faz |
| --- | --- |
| `software-security` (Trinity) + 6 referências | Portão com 12 verificações, prova obrigatória e veredito. Modos: completo, mudança, terceiros e incidente |
| `wsmmga-software-security-auditor` | Segue o dado da entrada ao dano, usa scanners se existirem, cobre CI e confiabilidade |
| `wsmmga-software-security-verifier` | Só leitura. Tenta derrubar cada achado |
| `games-qa` + referência `integridade.md` e `wsmmga-games-integrity-auditor` | Save, estados sem saída, economia, placar, SDK e segredos no pacote |
| Gerador com `references/` | Cada referência gerada tem um marcador na primeira linha. Só arquivo com o marcador é sobrescrito ou apagado; os do usuário ficam. Update, backup, rollback e `--clean` cobrem a pasta |

O portão nasceu como skill avulsa (`security-gate`) e foi absorvido pela Trinity. Quem instalou a avulsa pode apagá-la.

## O que a pesquisa mostrou

**Por que um portão.** A Veracode mediu em 2026 que cerca de 44% das tarefas de geração de código por IA produziram uma vulnerabilidade, embora quase todo o código compilasse [1]. "Funciona" e "é seguro" são verificações diferentes.

**O que mudou na referência do mercado.** A OWASP Top 10:2025 colocou cadeia de suprimentos em 3º lugar, criou a categoria de erros mal tratados e juntou SSRF ao controle de acesso, que segue em 1º [2]. Há ainda listas próprias para LLM e para agentes [3][4].

**O que copiar das skills de mercado** (li os arquivos dos repositórios):

| Fonte | Licença | Ideia aproveitada |
| --- | --- | --- |
| Anthropic, claude-code-security-review [5] | MIT | Segunda passada independente para filtrar falso positivo |
| Trail of Bits, skills [6] | CC BY-SA 4.0 | Refutação de achado (`fp-check`), busca de variantes da mesma causa, auditoria de agentes no CI |
| Sentry, skills [7] | Apache 2.0 | Só relatar com confiança alta; referências carregadas sob demanda; scanner de skills |
| agamm, claude-code-owasp [8] | MIT | Checklist por categoria, com a OWASP 2025 e as listas de IA |

Os textos entregues foram escritos do zero em português; das fontes vieram as ideias. Se for copiar trecho da Trail of Bits, a licença exige crédito e a mesma licença no derivado.

**Skills viraram alvo.** A Snyk analisou 3.984 skills públicas em fevereiro de 2026: 13,4% tinham problema crítico e 76 eram maliciosas, confirmadas por revisão humana [9]. Por isso a recomendação é ler e aproveitar a ideia, não instalar coleções inteiras.

**Dependências.** O pacote axios foi comprometido em março de 2026, e a CISA passou a recomendar `ignore-scripts=true` [10]. Esperar alguns dias antes de aceitar versão nova (`min-release-age`) é outra defesa barata, a partir do npm 11.10 [11].

**Jogos web.** Placar calculado no navegador não tem como ser totalmente confiável; o caminho é validar no servidor na medida do valor em jogo [12].

## Caso real: o portão aplicado ao próprio agentwsmmga

Revisão manual com `npm audit`, `zizmor` e `detect-secrets`, mais leitura do código sensível. Não foi uma auditoria completa.

**Veredito: SUBIR COM RESSALVAS.** Nenhuma falha crítica ou alta confirmada no que foi verificado.

| Gravidade | Achado | Onde | Correção |
| --- | --- | --- | --- |
| Média | O release publica **sem rodar os testes**. O CI roda em outro workflow, em paralelo, então uma versão quebrada pode sair e chegar pelo `update` | `.github/workflows/release.yml:27-33` | Rodar `npm test` antes do passo de release |
| Média | A ação que publica, com permissão de escrita no repositório, aponta para `@v4`, que nesse projeto é um **branch**, e baixa plugins sem versão. Se for comprometida, publica no seu nome | `release.yml:33` | Fixar no SHA e, depois, pôr o semantic-release e os plugins no lockfile |
| Baixa | O CI não declara permissões e usa as padrão do repositório | `ci.yml` | `permissions: contents: read` |
| Baixa (provável) | O painel não envia proteção contra ser aberto dentro de outro site, o que poderia induzir cliques em botões como "remover tudo". Falta testar num navegador | `src/server/app.ts` (`send`, `serveStatic`) | `Content-Security-Policy: frame-ancestors 'none'` e `X-Content-Type-Options: nosniff` |
| Baixa | Memórias `proposed` entram no contexto das personas. Num repositório de terceiros, um arquivo de memória pode plantar instrução | `src/context/engine.ts:63` | Tratar memória não aprovada como informação, nunca como regra |

**O que já está bem feito:** zero vulnerabilidades conhecidas nos pacotes da CLI e do painel; 110 de 110 testes passando; painel recusa outro site e outro host (403 nos dois testes); identificadores do inbox validados; versão do update validada antes de ir ao npm; captura remove segredos. Os "segredos" que o scanner apontou são exemplos falsos em `test/capture.test.js`.

**Não verificado:** proteção de branch e permissões padrão no GitHub, histórico antigo do git, front-end do painel em detalhe e regras do semgrep (sem acesso a elas no ambiente usado).

### Correção sugerida do CI (validada com `zizmor`)

```yaml
permissions:
  contents: read
jobs:
  build:
    steps:
      - uses: actions/checkout@11d5960a326750d5838078e36cf38b85af677262 # v4.4.0
        with:
          persist-credentials: false
      - uses: actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020 # v4.4.0
      - run: npm ci --ignore-scripts   # testado: 110/110 passam assim
      - run: npm audit --audit-level=high
      - run: npm test
```

Mantenha a matriz de versões do Node e o job `web`, com os mesmos ajustes. No `release.yml`: `npm test` antes do release e `cycjimmy/semantic-release-action@16ca923e6ccbb50770c415a0ccd43709a8c5f7a4 # v4.2.2`.

## Plano

### Fase 0: corrigir o próprio agentwsmmga (pequena)
- `release.yml` e `ci.yml` conforme acima; cabeçalhos do painel, com teste.
- Dependabot para npm e GitHub Actions, com alguns dias de espera.
- **Pronto quando:** `zizmor` não apontar ação sem SHA nem permissão ampla, e um teste vermelho impedir o release.

### Fase 1: levar o portão para o gerador (média)
- **Suporte a `references/`.** Hoje `generate.ts` grava só `SKILL.md`, e `removeOurSkill` só apaga pasta com esse único arquivo. Ajustar geração, remoção, `update`, backup e rollback, com uma lista dos arquivos gerados para nunca apagar arquivo do usuário.
- **Trinity absorve o portão:** as regras entram em `software-security`, com as referências, e a `security-gate` avulsa sai. O time continua com 8 personas.
- Atualizar o auditor; adicionar o verifier e o integrity-auditor em `subagents.ts`.
- **Pronto quando:** testes de geração, `--clean`, update e rollback cobrirem as referências e as fixtures estiverem atualizadas.

### Fase 2: encaixar no fluxo (média)

| Momento | O que acontece |
| --- | --- |
| Parada 1 | PO escreve ao menos um critério de abuso ("usuário B não vê pedido de A"); Trinity faz o modelo de ameaças |
| Implementação | Dev escreve o teste desse critério antes do código |
| Antes da parada 2 | auditor → verifier → **portão no modo mudança** |
| Release | portão completo; NÃO SUBIR devolve ao Dev |
| Games | integrity-auditor antes do `games-launch`; `games-qa` recebe os testes de save |

- Veredito no plano: `agentwsmmga plan gate <id> <subir|ressalvas|nao-subir>`, visível no painel. Risco aceito vira memória com dono e data de revisão.
- **Pronto quando:** um plano com NÃO SUBIR não chegar a `concluido` sem aceite registrado.

### Fase 3: inspecionar o que vem de fora (média)
- `agentwsmmga scan <pasta>`: verificação local de skill, hook e MCP (caracteres invisíveis, `curl | sh`, leitura de credenciais, ferramentas demais). Ela aponta; a decisão é do modo **terceiros**.
- Aviso no painel para skills instaladas que não vieram do agentwsmmga.

### Fase 4: medir se funciona (pequena, contínua)
- Projeto de teste com falhas plantadas (acesso a registro alheio, injeção, segredo falso, erro que libera, save corrompido) **e** trechos seguros que parecem inseguros.
- Medir falhas encontradas, alarmes falsos e tokens por execução. Sem isso, não dá para saber se uma mudança no texto melhorou a persona.

## Outras melhorias que apareceram na pesquisa

| Ideia | Por quê | Quando |
| --- | --- | --- |
| Plugin oficial `security-guidance` da Anthropic | Revisa enquanto o Claude escreve. A checagem por edição não usa modelo; as revisões por turno e por commit **consomem uso** [13] | Testar em um projeto antes de adotar |
| Mais referências por persona (DB, DevOps, QA) | O suporte a `references/` da fase 1 permite aprofundar sem inflar o contexto | Depois da fase 1 |
| Bloqueio real por hook | Texto orienta, hook impede: ler `.env`, `git push --force`, deploy | Fase 2 ou 3 |
| Subagente com `maxTurns` | O Claude Code aceita limite de turnos por subagente [14], mas o corte devolve resultado parcial: definir o número só depois de medir | Fase 4 |
| Busca de variantes no Review | Um bug corrigido costuma ter irmãos | Fase 2 |

**O que não recomendo:** persona de "hacker" que ataca sistemas, instalar dezenas de skills de segurança, ou rodar o portão completo a cada mudança pequena.

## Decisões

Aprovadas pelo usuário em 2026-12-23, exceto a 4, que fica para um PR separado.

| # | Decisão | Recomendação |
| --- | --- | --- |
| 1 | Persona nova ou evoluir a Trinity? | **Evoluir.** Dois agentes para o mesmo assunto geram conflito |
| 2 | O portão bloqueia ou só avisa? | **Bloqueia em crítica e alta**, com aceite registrado para o resto |
| 3 | Persona de segurança no pack games? | **Não.** O subagente basta enquanto os jogos não tiverem servidor, conta ou compra |
| 4 | Semantic-release no lockfile (dependências novas)? | **Sim**, em PR separado |
| 5 | Ordem | **0 → 1 → 2 → 4 → 3** |

## Limites

O portão reduz o risco das falhas comuns; não prova que um sistema é seguro. Com pagamento próprio, dados de saúde, dados de crianças ou muitos usuários, contrate um teste de invasão antes de lançar.

## Fontes

1. [Veracode, 2026 GenAI Code Security Report](https://www.veracode.com/blog/2026-genai-code-security-report-ai-risk)
2. [OWASP Top 10:2025](https://top10.owasp.org/2025/0x00_2025-Introduction/)
3. [OWASP GenAI LLM Top 10 2026](https://genai.owasp.org/resource/owasp-genai-llm-top-10-2026/) (nomes lidos na skill [8])
4. [OWASP Top 10 for Agentic Applications 2026](https://genai.owasp.org/top-10-for-agentic-applications-2026/)
5. [anthropics/claude-code-security-review](https://github.com/anthropics/claude-code-security-review)
6. [trailofbits/skills](https://github.com/trailofbits/skills)
7. [getsentry/skills](https://github.com/getsentry/skills)
8. [agamm/claude-code-owasp](https://github.com/agamm/claude-code-owasp)
9. [Snyk, ToxicSkills](https://snyk.io/blog/toxicskills-malicious-ai-agent-skills-clawhub/)
10. [CISA, comprometimento do axios](https://www.cisa.gov/news-events/alerts/2026/04/20/supply-chain-compromise-impacts-axios-node-package-manager)
11. [OpenReplay, defesa simples para npm](https://blog.openreplay.com/npm-supply-chain-defense/)
12. [Playgama, placar em jogos HTML5](https://playgama.com/blog/business-faqs/how-to-prevent-cheating-on-client-side-leaderboards-in-html5/)
13. [Claude Code, security-guidance](https://code.claude.com/docs/en/security-guidance)
14. [Claude Code, subagentes](https://code.claude.com/docs/en/sub-agents)
15. [GitHub, uso seguro do Actions](https://docs.github.com/en/actions/reference/security/secure-use)
