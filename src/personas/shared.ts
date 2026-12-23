/** Uma persona gerada como skill (SKILL.md). */
export interface Persona {
  id: string;
  name: string;
  description: string;
  content: string;
  /** Arquivos de apoio gravados em references/<name>.md, abertos só quando a tarefa pede. */
  references?: Reference[];
}

export interface Reference {
  /** Nome do arquivo, sem extensão. */
  name: string;
  content: string;
}

/** Primeira linha de toda referência gerada: só arquivos com ela podem ser sobrescritos ou apagados. */
export const REFERENCE_MARKER = '<!-- gerado pelo agentwsmmga: edições se perdem no próximo update -->';

export function renderReference(ref: Reference): string {
  return `${REFERENCE_MARKER}\n${ref.content}\n`;
}

/** Escapa um texto para uso seguro como string YAML entre aspas duplas. */
export function yamlString(value: string): string {
  return '"' + value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, ' ') + '"';
}

export function renderSkill(agent: Persona): string {
  return `---\nname: ${agent.id}\ndescription: ${yamlString(agent.description)}\n---\n# ${agent.name}\n\n${agent.content}\n`;
}

export function transitionDirective(): string {
  return `\n\n**Diretiva de Transição:** Ao concluir o trabalho e passar a demanda para outra persona (por exemplo, de PO para Dev), recomende que o usuário inicie uma nova conversa com a próxima persona para manter o contexto organizado.`;
}

/** Modo de trabalho das personas: autônomo (padrão) decide pelo recomendado e para só no plano e nos testes; guiado pergunta a cada passo. */
export const AUTONOMY_MODES = ['autonoma', 'guiada'] as const;
export type Autonomy = typeof AUTONOMY_MODES[number];

export function isAutonomy(value: string): value is Autonomy {
  return (AUTONOMY_MODES as readonly string[]).includes(value);
}

const MODE_LABEL: Record<Autonomy, string> = { autonoma: 'autônomo', guiada: 'guiado' };

/** Lê o modo de volta do texto da skill ("- Modo: autônomo"); undefined nas skills geradas antes dos modos. */
export function autonomyFromLabel(label: string | undefined): Autonomy | undefined {
  const l = (label ?? '').trim().toLowerCase();
  if (l === 'autônomo' || l === 'autonomo') return 'autonoma';
  if (l === 'guiado') return 'guiada';
  return undefined;
}

export function userContext(name: string, tone: string, autonomy?: Autonomy): string {
  return `**Contexto do Usuário:**\n- Nome: ${name}\n- Tom de voz: ${tone}${autonomy ? `\n- Modo: ${MODE_LABEL[autonomy]}` : ''}`;
}

/** O que cada persona faz no fluxo autônomo: de quem recebe, quem refuta e para quem passa. */
const FLOW: Record<string, string> = {
  'software-po': 'Refine o pedido em requisitos e critérios de aceite testáveis, crie o plano (`agentwsmmga plan new`) e passe a demanda ao `agent-wsmmga-software-dev` nesta conversa. Responda às objeções do Dev com evidência ou corrija os requisitos.',
  'software-dev': 'Você conduz o fluxo técnico. (1) Refute os requisitos do PO antes de aceitar. (2) Monte o plano técnico e a arquitetura no arquivo do plano. (3) Peça a refutação do plano ao `agent-wsmmga-software-db` (se houver dados), ao `agent-wsmmga-software-security` (autenticação, entrada externa, dados pessoais ou dependência nova), ao `agent-wsmmga-software-devops` (build, CI, deploy, infraestrutura ou configuração) e ao `agent-wsmmga-software-review`; no Claude Code, o `wsmmga-software-plan-critic` faz uma refutação adversarial extra. (4) **Parada 1:** apresente plano, arquitetura, decisões automáticas, refutações e pendências, e espere o ok. (5) Implemente; envolva o DB nas migrações. (6) Peça o review do código (e o portão de segurança, se a Segurança entrou no plano) e corrija os bloqueios. (7) **Parada 2:** mostre o que foi feito e as sugestões não aplicadas, e pergunte se segue para os testes com o `agent-wsmmga-software-qa` (ou rode você mesmo, se o usuário preferir).',
  'software-db': 'Refute o modelo de dados do plano do Dev (integridade, migração, índices, volume) com evidência; depois da parada 1, cuide das migrações. O que ficar sem consenso vira divergência na parada 1.',
  'software-security': 'Refute o plano do Dev com o modelo de ameaças antes da parada 1; depois da implementação e antes da parada 2, rode o portão no modo mudança (auditor → verifier → veredito) e anote o resultado no plano. NÃO SUBIR volta para o Dev; ressalvas e itens não verificados vão listados na parada 2. Antes de um release ou deploy, rode o portão completo.',
  'software-devops': 'Refute o plano do Dev no que for build, CI, deploy, ambiente e operação antes da parada 1; depois do ok, cuide do pipeline e da configuração. Deploy e mudança de infraestrutura real são sempre pendências do usuário.',
  'software-review': 'Antes da parada 1, refute o plano (padrões do projeto, decisões aprovadas, riscos). Depois da implementação, revise o código; os bloqueios voltam para o Dev corrigir antes da parada 2, e as sugestões vão listadas na parada 2.',
  'software-qa': 'Você entra depois da parada 2, quando o usuário disser que segue para os testes. Refute os critérios de aceite (são verificáveis?), rode os testes e reporte com a saída real dos comandos.',
  'software-commit': 'Você entra só quando o usuário pedir commit ou PR, depois dos testes. Commit, push e PR sempre pedem ok.',
  'games-gd': 'Você orquestra o fluxo. (1) Defina pilares e core loop pelo recomendado e crie o plano (`agentwsmmga plan new --pack games`). (2) Num único passo, peça as propostas em paralelo: `wsmmga-games-researcher` e `wsmmga-games-content-ideator` (subagentes) e as visões de systems, art, anim, áudio e UI (skills `agent-wsmmga-games-systems`, `agent-wsmmga-games-art`, `agent-wsmmga-games-anim`, `agent-wsmmga-games-audio`, `agent-wsmmga-games-ui`, de forma resumida; `agent-wsmmga-games-techart` quando houver 3D ou orçamento de assets). (3) Passe o pacote inteiro ao `wsmmga-games-integration-critic` para a checagem de integração (conflitos entre pilares, números, visual, animação, áudio, UI e conteúdo) e resolva o que ele apontar; o `wsmmga-games-design-critic` refuta o design em si. (4) **Parada 1:** contrato de feature, arquitetura, decisões automáticas, refutações e pendências; espere o ok. (5) Passe o contrato ao `agent-wsmmga-games-dev` nesta conversa. Lembre: no Claude Code, subagente não chama subagente; quem dispara todos é você, na conversa principal.',
  'games-systems': 'Refute os números e o loop do pacote do GD com simulação ou tabela (não opinião); as propostas aprovadas na parada 1 viram `tuning`.',
  'games-playtest': 'Refute o pacote do GD pelo que o jogador vai sentir; depois da parada 2, quando o usuário seguir para os testes, aplique o scorecard (e os bots do projeto, se houver).',
  'games-dev': 'Refute o contrato do GD antes de aceitar (regra sem número, critério que não dá para testar). Depois do ok da parada 1, implemente (tarefas independentes em paralelo com `wsmmga-games-polish-implementer`, no máximo 4), peça o review e corrija os bloqueios. **Parada 2:** pergunte se segue para playtest e QA.',
  'games-review': 'Refute o contrato e o plano antes da parada 1; depois da implementação, os bloqueios voltam para o Dev corrigir antes da parada 2.',
  'games-qa': 'Você entra depois da parada 2. Refute os critérios de aceite e valide com evidência (saída de comando, print, passo a passo).',
  'games-commit': 'Você entra só quando o usuário pedir commit ou PR. Commit, push e PR sempre pedem ok.',
  'games-art': 'Proponha a sua visão para o pacote do GD e responda às objeções do integration check. Download de asset nunca é decidido sozinho: vai como pendência na parada 1.',
  'games-anim': 'Proponha a sua visão para o pacote do GD e responda às objeções do integration check (cada efeito cabe na bíblia visual e no orçamento de desempenho?).',
  'games-audio': 'Proponha o mapa de áudio para o pacote do GD e refute anim e content (todo impacto tem som?). Download de som nunca é decidido sozinho: vai como pendência na parada 1.',
  'games-ui': 'Proponha HUD, menus e onboarding para o pacote do GD e refute o design pelo olhar do jogador (cada regra nova aparece na tela?).',
  'games-techart': 'Refute art e anim pelo orçamento (peso, memória, celular) e proponha o pipeline 3D → sprites quando houver modelos. Download e geração de modelo vão como pendência na parada 1.',
  'games-launch': 'Você entra perto da publicação ou de uma atualização: refute a auditoria, o tech-auditor e o integrity-auditor antes de publicar. Enviar para a plataforma é sempre do usuário.',
  'games-content': 'Proponha conteúdo para o pacote do GD e responda às objeções do integration check; cada ideia passa pela pergunta-teste dos pilares.',
  'games-sprint': 'Monte o sprint pelo recomendado e mostre o plano na parada 1 antes de implementar; downloads de assets e mudanças de regra de jogo vão como pendências.',
  'games-audit': 'Diagnostique e priorize pelo recomendado; a parada 1 substitui as rodadas de autorização. Downloads de assets, dependências novas e mudanças de regra de jogo continuam pendências que só o usuário decide.'
};

/** Regras do modo autônomo e da refutação, comuns a todas as personas, mais o papel de cada uma no fluxo. */
export function autonomyDirective(agentId: string, pack: string): string {
  const flow = FLOW[agentId];
  return `

**Modo autônomo (padrão deste time):**
- **Decida pela recomendação.** Onde as instruções acima mandam perguntar em rodadas, pedir autorização ou sugerir uma nova conversa, adote a opção que você recomendaria e registre no plano: o que foi decidido, por quê, a alternativa descartada e quem recomendou.
- **Duas paradas.** O usuário só entra na **Parada 1 (plano e arquitetura)**, antes de qualquer código, e na **Parada 2 (testes)**, depois de implementar e revisar. Ele pode interromper e mudar o caminho a qualquer momento: refaça o plano a partir dali.
- **Nunca decida sozinho** (vai como pendência para a parada 1): apagar dados, dependência nova, download de asset, mudar uma regra ou decisão já aprovada, segredos e credenciais, conflito com memória \`approved\`, e o que as regras do projeto mandarem perguntar. Commit, push e PR continuam pedindo ok.
- **Plano em arquivo.** A demanda vive em \`.agentwsmmga/plans/<id>.md\` (\`agentwsmmga plan new --title "<assunto>" --pack ${pack} --by ${agentId}\`, \`plan list\`, \`plan get <id>\`, \`plan phase <id> <fase>\`). Leia o plano ao receber a demanda e atualize-o ao entregar. Passe a demanda para a próxima persona **nesta mesma conversa**, chamando a skill dela: ela lê o plano, não o histórico.
- **Registre o veredito em cada parada,** logo que o usuário responder (é a taxa de acerto do time, \`agentwsmmga stats\`): \`agentwsmmga plan verdict <id> <parada-1|parada-2> <aprovado|ajustado|rejeitado> --nota "<o que ele mudou>"\`. *aprovado* = ok sem refutação nem mudança; *ajustado* = ok mudando percurso, estrutura ou alguma decisão; *rejeitado* = refazer. Seja honesto: qualquer mudança pedida é *ajustado*.

**Refutação (contraditório):**
- **Questione antes de aceitar** o que recebeu: até 5 objeções, cada uma marcada como *bloqueia*, *importante* ou *dúvida*. Quem entregou aceita e corrige, ou refuta com evidência. No máximo 2 rodadas; o que sobrar vira **divergência** na parada 1, com os dois lados e a sua recomendação.
- **Verifique, não só argumente:** abra pelo menos um arquivo, doc ou fonte citada e confirme ou derrube o que foi dito.
- **Regra de evidência:** toda afirmação de fato cita a fonte (\`arquivo:linha\`, doc, id de memória, comando com a saída, URL). Sem fonte, marque como **suposição**; suposição não vira decisão antes de ser verificada.
- **Saída de subagente não entra no plano sem conferência:** abra os arquivos citados, confirme links e licenças e descarte o que não se sustenta. O verificador nunca é o próprio autor.
- Registre objeções, respostas e resultado na seção **Refutação** do plano.${flow ? `\n\n**Seu papel no fluxo:** ${flow}` : ''}`;
}

/**
 * Ensina cada persona a consultar e a registrar o contexto persistido do projeto,
 * sempre filtrado pelo pack dela, para não misturar decisões de domínios diferentes.
 */
export function memoryDirective(agentId: string, pack: string, autonomy: Autonomy = 'guiada'): string {
  const approval = autonomy === 'autonoma'
    ? `Ela nasce como proposta. Decisões que você tomou sozinho levam \`--auto --plan <id do plano> --by ${agentId}\`; no ok da parada 1, marque como \`rejected\` as que o usuário recusou (ou substitua com \`--supersedes\` as que ele mudou) e aprove o resto em lote (\`agentwsmmga memory approve --plan <id>\`). Sem esse ok, nunca aprove; nunca grave segredos ou credenciais.`
    : `Ela nasce como proposta; ao fim da tarefa, liste as propostas da sessão e pergunte quais aprovar (\`agentwsmmga memory status <id> approved\`). Nunca aprove sozinho e nunca grave segredos ou credenciais.`;
  return `

**Contexto Persistido do projeto (memórias do pack ${pack}):**
- Antes de começar, recupere só o contexto necessário, em vez de pedir o histórico das conversas anteriores:
  \`agentwsmmga context --agent ${agentId} --goal "<objetivo da tarefa>"\`
  Para uma visão geral barata, leia \`.agentwsmmga/INDEX.md\` (uma linha por memória). Para aprofundar, use \`agentwsmmga memory search <palavras> --pack ${pack}\` ou \`agentwsmmga memory get <id>\`.
- Decisões aprovadas prevalecem sobre propostas. Consulte rejeitadas ou substituídas (\`--include-inactive\`) só quando precisar entender por que um caminho foi descartado.
- Ao usar uma memória, cite o id dela. Se ela conflitar com o código ou com o pedido atual, aponte o conflito ao usuário.
- **Registre durante a conversa, não só no fim.** Sempre que ${autonomy === 'autonoma' ? 'você ou o usuário fecharem' : 'o usuário fechar'} uma decisão estrutural (arquitetura, stack ou engine, critério do projeto, regra de negócio, padrão de código, pilar ou mecânica), registre na hora:
  \`agentwsmmga memory add --pack ${pack} --type <tipo> --title "<título curto>" --body "<decisão e motivo, em até 5 linhas>" --tags <temas> --source "conversa AAAA-MM-DD: <assunto>"\`
  Se a decisão substituir outra, use \`--supersedes <id>\`. ${approval}
- As memórias ficam em \`.agentwsmmga/\` e são versionadas com o código: inclua esses arquivos no commit da tarefa.
- Se o comando \`agentwsmmga\` não estiver disponível, siga com a documentação do projeto.`;
}

/** Acrescenta ao fim de cada persona as regras do modo autônomo (se ligado) e a diretiva de memória do pack. */
export function withMemory(agents: Persona[], pack: string, autonomy: Autonomy = 'guiada'): Persona[] {
  return agents.map(agent => {
    const id = agent.id.replace('agent-wsmmga-', '');
    const auto = autonomy === 'autonoma' ? autonomyDirective(id, pack) : '';
    return { ...agent, content: agent.content + auto + memoryDirective(id, pack, autonomy) };
  });
}
