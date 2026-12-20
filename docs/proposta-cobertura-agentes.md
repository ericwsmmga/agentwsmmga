# Proposta: cobertura completa dos packs software e games

> Status: **fases 2 e 3 implementadas** (2026-12-20). Software: skills `software-security` e `software-devops`, 5 subagentes e melhorias no PO, Dev, Review e QA. Games: skills `games-audio`, `games-ui`, `games-techart` e `games-launch`, subagentes `integration-critic`, `audio-scout` e `asset-pipeline`, e melhorias em anim, art, playtest, audit e no fluxo do GD. Fase 4 (aba Decisões do painel) também implementada. Decisões na seção "Decisões". Depende de [proposta-modo-autonomo.md](proposta-modo-autonomo.md) (autonomia, refutação e plano em arquivo), que é a base de tudo aqui.

## O que temos hoje

| Pack | Skills (papéis que você chama) | Subagentes (trabalho isolado ou em paralelo) |
| --- | --- | --- |
| software | po, dev, db, review, qa, commit | **nenhum** |
| games | gd, systems, playtest, dev, review, qa, commit, art, anim, content, sprint, audit | researcher, design-critic, playtest-critic, asset-scout, visual-critic, content-ideator, polish-implementer, tech-auditor |

## O que a pesquisa mostrou

- **As skills mais instaladas são de processo, não de papel:** brainstorming, debugging sistemático, escrever planos e TDD (coleção Superpowers), e design de front-end (repositório oficial da Anthropic). Isso vira regra dentro das nossas personas, não persona nova.
- **As coleções de subagentes mais usadas** (VoltAgent, wshobson, lst97) têm sempre, para software, **auditor de segurança**, **DevOps/plataforma** e **arquiteto de backend**. São justamente as lacunas do nosso pack software.
- **Mais agentes não é melhor.** O maior template de games (Claude Code Game Studios, 49 agentes) é criticado por pôr todos numa mesma janela de contexto. Regra para nós: **poucas skills de papel e subagentes especializados**, cada um com o mínimo de ferramentas, e todo autor com alguém que o refute.
- **Debate entre agentes reduz alucinação** nos estudos que checam cada afirmação contra uma fonte e usam papéis diferentes (autor, cético, juiz). Também há estudos sobre quando o debate falha, e ele custa tempo e tokens. Por isso a refutação tem regra de evidência e limite de 2 rodadas, em vez de debate livre.
- **Segurança:** a OWASP tem uma folha de dicas de segurança de agentes de IA (injeção de prompt, envenenamento de memória, segredos em logs, cadeia de suprimentos, menor privilégio). Isso entra na persona de Segurança, além do OWASP Top 10 e do modelo de ameaças STRIDE.
- **3D para um jogo 2D:** o hate-raid é Phaser 3, 2D, para a Poki. O caminho usado na prática é **modelar ou gerar em 3D e renderizar em sprites** no Blender, em lote e sem interface (`blender --background --python`), com câmera e luz fixas, recorte automático e paleta limitada. Isso dá personagens e inimigos com volume, iluminação e animação consistentes, sem trocar de engine.
- **Geradores de modelo 3D e licenças (o ponto mais delicado):**
  - **TRELLIS.2** (Microsoft): licença MIT, roda local. É a opção aberta mais segura.
  - **Hunyuan3D** (Tencent): a licença não vale na União Europeia, no Reino Unido nem na Coreia do Sul, o que é um problema para um jogo publicado na Poki.
  - **Meshy e Tripo**: serviços pagos. No plano grátis, a saída tem restrições (CC BY ou uso não comercial). Servem para protótipo; para publicar, precisam de plano pago e da leitura dos termos.
  - **Blender MCP** (ahujasid, MIT): deixa o Claude operar o Blender e chamar esses geradores. Atenção: existe um fork que virou AGPL.
  - **Modelos prontos CC0:** Kenney e Quaternius têm modelos 3D CC0 que podem ser renderizados em sprites sem risco de licença.

## Proposta para o pack software

**Skills novas (papéis):**

| Skill | Faz | Refuta quem |
| --- | --- | --- |
| `software-security` | Modelo de ameaças (STRIDE + riscos de IA da OWASP), OWASP Top 10, segredos, dependências, autenticação e autorização, dados pessoais (LGPD) | O plano do Dev (parada 1) e o código (antes da parada 2) |
| `software-devops` | CI/CD, build e release, infraestrutura como código, ambientes, observabilidade (logs, métricas, alertas), deploy e rollback | O plano do Dev no que for build, deploy e operação |

**Subagentes novos (o pack software não tem nenhum hoje):**

| Subagente | Ferramentas | Para quê |
| --- | --- | --- |
| `wsmmga-software-plan-critic` | só leitura | Refutação adversarial do plano e da arquitetura (o design-critic do software) |
| `wsmmga-software-security-auditor` | leitura + comandos (sem editar) | Varre o código e as dependências (`npm audit`, segredos versionados, rotas sem autorização) e devolve achados com `arquivo:linha` |
| `wsmmga-software-researcher` | leitura + web | Pesquisa biblioteca, padrão ou API antes de decidir, sempre com link (vale a regra de evidência) |
| `wsmmga-software-test-runner` | leitura + comandos | Roda testes, lint e build e devolve só o resumo e as falhas (economiza o contexto da conversa principal) |
| `wsmmga-software-implementer` | edição, numa worktree própria | Implementa tarefas independentes em paralelo (no máximo 4), como o polish-implementer do games |

**Melhorias nas skills atuais:**
- **Dev:** teste antes do código quando houver critério de aceite (TDD); protocolo de debugging sistemático (reproduzir, levantar hipóteses, isolar, corrigir, provar com teste); passa a orquestrar DB, Segurança, DevOps e Review no modo autônomo.
- **QA:** além de planejar, roda os testes (via test-runner) e nunca diz que verificou sem a saída do comando.
- **Review:** checklist de segurança mínimo e chamada da skill de Segurança quando houver autenticação, dados pessoais ou entrada externa.
- **PO:** brainstorming estruturado antes de fechar o requisito (alternativas, riscos, o que fica fora).

## Proposta para o pack games

**Skills novas:**

| Skill | Faz | Refuta quem |
| --- | --- | --- |
| `games-audio` | Efeitos sonoros, música, mixagem, feedback sonoro de cada ação, fontes CC0 (Freesound filtrado, packs CC0) e limites de peso para web | O pacote de anim e content (todo impacto tem som?) |
| `games-ui` | HUD, menus, legibilidade, toque no celular, tutorial e onboarding, acessibilidade em jogo | O pacote do GD (o jogador entende o que está acontecendo?) |
| `games-techart` (arte técnica e 3D) | Pipeline 3D → sprites (Blender sem interface), geração 3D com licença segura, atlas no formato do Phaser, orçamento de memória e peso, shaders e partículas | O art e o anim (cabe no orçamento? roda no celular?) |
| `games-launch` | Checklist da Poki, peso do build, thumbnails e página, métricas, plano de atualizações | O audit e o tech-auditor antes de publicar |

**Subagentes novos:**

| Subagente | Ferramentas | Para quê |
| --- | --- | --- |
| `wsmmga-games-asset-pipeline` | leitura + comandos + edição na sua worktree | Roda o Blender sem interface para renderizar modelos em sprite sheets e gera o atlas do Phaser |
| `wsmmga-games-audio-scout` | leitura + web | Busca sons e músicas CC0 por categoria, com link e licença (o asset-scout do áudio) |
| `wsmmga-games-integration-critic` | só leitura | A "checagem de integração" do modo autônomo: procura conflitos entre design, systems, arte, anim, áudio e UI |

**Melhorias nas skills atuais:**
- **Anim:** seção de animação 2D com esqueleto (rig) e de animação vinda do 3D (renderizada pelo techart), além do juice que já faz.
- **Art:** inclui modelos 3D CC0 (Kenney, Quaternius) como fonte e a bíblia visual passa a definir câmera, luz e paleta para os sprites renderizados.
- **Playtest:** usa os bots que o projeto já tem (`npm run balance`) como playtest automático, além do scorecard.
- **GD:** vira o orquestrador do modo autônomo (dispara tudo num passo e passa ao integration-critic).

## Ordem sugerida

1. **Base:** modo autônomo, refutação e plano em arquivo (sem isso, as personas novas só aumentam o número de perguntas).
2. **Software:** Segurança, DevOps e os subagentes (plan-critic, security-auditor, test-runner, researcher, implementer).
3. **Games:** áudio e UI (o que mais falta para o jogo parecer pronto), depois arte técnica e 3D com o pipeline em sprites, depois o lançamento.
4. **Painel:** aba Decisões, com as refutações e os padrões.

Cada fase é um PR próprio, com fixtures das personas e o critério "cada autor tem um refutador".

## Decisões

1. **Software:** entram as skills **Segurança** e **DevOps** e os cinco subagentes. **UX fica de fora** por agora.
2. **Games:** entram as quatro skills: **Áudio**, **UI de jogo**, **Arte técnica e 3D** e **Lançamento/Poki**, com os três subagentes.
3. **Modelos 3D:** só **modelos prontos CC0** (Kenney, Quaternius) e **geração local com TRELLIS.2** (MIT). Meshy, Tripo e Hunyuan3D ficam de fora. A persona confere a licença de cada asset e registra em `ASSET_CREDITS.md`.
4. **Ordem:** **base primeiro** (modo autônomo, refutação e plano em arquivo), depois software, games e painel, um PR por fase.

## Fontes

- Subagentes: [VoltAgent/awesome-claude-code-subagents](https://github.com/VoltAgent/awesome-claude-code-subagents), [lst97/claude-code-sub-agents](https://github.com/lst97/claude-code-sub-agents)
- Skills: [Superpowers ranqueadas](https://claudemarketplaces.com/blog/superpowers-claude-code), [skills mais instaladas](https://agentskillsmarketplace.dev/claude-code-skills/)
- Games: [Claude Code Game Studios](https://github.com/donchitos/claude-code-game-studios), [crítica dos 49 agentes numa janela de contexto](https://gameproductionalchemist.substack.com/p/claude-code-game-studios-49-agents)
- Debate e alucinação: [arXiv 2406.03075](https://arxiv.org/html/2406.03075v1), [Should we be going MAD?](https://arxiv.org/pdf/2311.17371), [quando o debate falha](https://arxiv.org/pdf/2510.20963)
- Segurança: [OWASP AI Agent Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/AI_Agent_Security_Cheat_Sheet.html)
- 3D: [geradores comparados](https://agentpedia.codes/blog/best-ai-3d-model-generators-meshy-tripo-hunyuan3d-2026), [Blender com Claude via MCP](https://www.aigamer.gg/guides/blender-ai-mcp-claude), [blender-sprite-render](https://github.com/coreway-labs/blender-sprite-render)
