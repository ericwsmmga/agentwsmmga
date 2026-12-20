"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.INDEX_FILE = exports.DuplicateMemoryError = exports.MEMORY_DIR = void 0;
exports.globalBaseDir = globalBaseDir;
exports.globalMemoryDir = globalMemoryDir;
exports.repoMemoryDir = repoMemoryDir;
exports.resolveRepo = resolveRepo;
exports.parseMemoryFile = parseMemoryFile;
exports.loadMemories = loadMemories;
exports.findMemory = findMemory;
exports.slugify = slugify;
exports.memoryFingerprint = memoryFingerprint;
exports.findSimilar = findSimilar;
exports.addMemory = addMemory;
exports.setMemoryStatus = setMemoryStatus;
exports.renderIndex = renderIndex;
exports.writeIndex = writeIndex;
const crypto = __importStar(require("crypto"));
const fs = __importStar(require("fs"));
const os = __importStar(require("os"));
const path = __importStar(require("path"));
const frontmatter_1 = require("./frontmatter");
const packs_1 = require("../packs");
const types_1 = require("./types");
exports.MEMORY_DIR = path.join('.agentwsmmga', 'memory');
const ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,120}$/;
/** Diretório global do usuário. AGENTWSMMGA_HOME permite sobrescrever (testes, ambientes isolados). */
function globalBaseDir() {
    return process.env.AGENTWSMMGA_HOME || path.join(os.homedir(), '.agentwsmmga');
}
function globalMemoryDir() {
    return path.join(globalBaseDir(), 'memory');
}
function repoMemoryDir(repo) {
    return path.join(repo.root, exports.MEMORY_DIR);
}
function remoteName(gitDir) {
    try {
        const config = fs.readFileSync(path.join(gitDir, 'config'), 'utf8');
        const url = /\[remote "origin"\][^[]*?url\s*=\s*(\S+)/.exec(config)?.[1];
        const repo = url && /[:/]([^/:]+\/[^/]+?)(?:\.git)?$/.exec(url)?.[1];
        return repo || undefined;
    }
    catch {
        return undefined;
    }
}
/** Localiza a raiz do repositório subindo a partir de `start`, sem executar git. */
function resolveRepo(start = process.cwd()) {
    const initial = path.resolve(start);
    let dir = initial;
    while (true) {
        const gitPath = path.join(dir, '.git');
        if (fs.existsSync(gitPath)) {
            const isDir = fs.statSync(gitPath).isDirectory();
            return { root: dir, name: (isDir && remoteName(gitPath)) || path.basename(dir), isGit: true };
        }
        const parent = path.dirname(dir);
        if (parent === dir)
            break;
        dir = parent;
    }
    return { root: initial, name: path.basename(initial), isGit: false };
}
function asList(value) {
    if (value === undefined || value === '')
        return [];
    return Array.isArray(value) ? value : value.split(',').map(v => v.trim()).filter(Boolean);
}
function asString(value) {
    return Array.isArray(value) ? value.join(', ') : (value ?? '');
}
function parseMemoryFile(file, scope) {
    const parsed = (0, frontmatter_1.parseFrontmatter)(fs.readFileSync(file, 'utf8'));
    if (!parsed)
        throw new Error('frontmatter ausente');
    const { data, body } = parsed;
    const id = asString(data.id) || path.basename(file, '.md');
    const type = asString(data.type);
    const status = asString(data.status) || 'proposed';
    if (!ID_PATTERN.test(id))
        throw new Error(`id inválido "${id}"`);
    if (!(0, types_1.isMemoryType)(type))
        throw new Error(`type inválido "${type}"`);
    if (!(0, types_1.isMemoryStatus)(status))
        throw new Error(`status inválido "${status}"`);
    const rawPack = asString(data.pack);
    const pack = rawPack ? (0, packs_1.toPack)(rawPack) : '';
    if (pack === undefined)
        throw new Error(`pack inválido "${rawPack}"`);
    return {
        id,
        type,
        status,
        title: asString(data.title) || id,
        tags: asList(data.tags).map(t => t.toLowerCase()),
        pack,
        agents: asList(data.agents).map(types_1.normalizeAgent),
        source: asString(data.source),
        origin: asString(data.origin),
        created: asString(data.created),
        updated: asString(data.updated) || asString(data.created),
        supersedes: asList(data.supersedes),
        supersededBy: asString(data.superseded_by),
        body,
        scope,
        file
    };
}
function loadDir(dir, scope, result) {
    if (!fs.existsSync(dir))
        return;
    for (const entry of fs.readdirSync(dir).sort()) {
        if (!entry.endsWith('.md'))
            continue;
        const file = path.join(dir, entry);
        try {
            result.memories.push(parseMemoryFile(file, scope));
        }
        catch (err) {
            result.warnings.push(`Memória ignorada (${file}): ${err instanceof Error ? err.message : err}`);
        }
    }
}
/**
 * Carrega as memórias do repositório e as globais e calcula o status efetivo:
 * uma memória citada em `supersedes` por outra memória aprovada passa a valer como "superseded",
 * mesmo que o próprio arquivo ainda diga outra coisa.
 */
function loadMemories(repo, options = {}) {
    const result = { memories: [], warnings: [] };
    if (options.includeRepo !== false)
        loadDir(repoMemoryDir(repo), 'repo', result);
    if (options.includeGlobal !== false)
        loadDir(globalMemoryDir(), 'global', result);
    const byId = new Map(result.memories.map(m => [m.id, m]));
    for (const memory of result.memories) {
        if (memory.status !== 'approved')
            continue;
        for (const oldId of memory.supersedes) {
            const old = byId.get(oldId);
            if (old && old.status !== 'superseded') {
                old.status = 'superseded';
                old.supersededBy = old.supersededBy || memory.id;
            }
        }
    }
    return result;
}
function findMemory(repo, id) {
    if (!ID_PATTERN.test(id))
        throw new Error(`id inválido: ${id}`);
    return loadMemories(repo).memories.find(m => m.id === id);
}
function slugify(text) {
    return text
        .normalize('NFD').replace(/[̀-ͯ]/g, '')
        .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
        .slice(0, 40).replace(/-+$/g, '') || 'memoria';
}
function today() {
    return new Date().toISOString().slice(0, 10);
}
function writeMemory(memory) {
    const data = {
        id: memory.id,
        type: memory.type,
        status: memory.status,
        title: memory.title,
        tags: memory.tags,
        pack: memory.pack,
        agents: memory.agents,
        source: memory.source,
        created: memory.created,
        updated: memory.updated,
        supersedes: memory.supersedes,
        superseded_by: memory.supersededBy,
        // Só grava quando existe, para não mexer nos arquivos antigos.
        ...(memory.origin ? { origin: memory.origin } : {})
    };
    fs.mkdirSync(path.dirname(memory.file), { recursive: true });
    fs.writeFileSync(memory.file, (0, frontmatter_1.serializeFrontmatter)(data, memory.body), 'utf8');
}
function normalizeText(text) {
    return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}
/** Impressão digital do conteúdo: mesmo título e corpo (ignorando acentos, caixa e pontuação) dão o mesmo valor. */
function memoryFingerprint(title, body) {
    return crypto.createHash('sha1').update(normalizeText(title) + '\n' + normalizeText(body)).digest('hex').slice(0, 16);
}
const ACTIVE_STATUSES = ['approved', 'proposed'];
function wordSet(text) {
    return new Set(normalizeText(text).split(' ').filter(w => w.length > 2));
}
/** Memórias ativas parecidas (Jaccard das palavras do título + corpo), da mais parecida para a menos. */
function findSimilar(memories, title, body, threshold = 0.6) {
    const target = wordSet(`${title} ${body}`);
    if (!target.size)
        return [];
    return memories
        .filter(m => ACTIVE_STATUSES.includes(m.status))
        .map(memory => {
        const other = wordSet(`${memory.title} ${memory.body}`);
        const common = [...target].filter(w => other.has(w)).length;
        return { memory, score: common / (target.size + other.size - common || 1) };
    })
        .filter(r => r.score >= threshold)
        .sort((a, b) => b.score - a.score);
}
class DuplicateMemoryError extends Error {
    existing;
    constructor(existing) {
        super(`Já existe uma memória ativa com o mesmo conteúdo: ${existing.id} (${existing.status}). Use --allow-duplicate para gravar mesmo assim.`);
        this.existing = existing;
    }
}
exports.DuplicateMemoryError = DuplicateMemoryError;
function addMemory(repo, input) {
    if (!input.title.trim())
        throw new Error('Informe um título (--title).');
    if (!input.body.trim())
        throw new Error('Informe o conteúdo da memória (--body ou --body-file).');
    if (types_1.REPO_ONLY_TYPES.includes(input.type) && input.scope === 'global') {
        throw new Error(`O tipo ${input.type} (${types_1.TYPE_LABELS[input.type]}) é específico do repositório e não pode ser global.`);
    }
    const scope = input.scope ?? 'repo';
    const dir = scope === 'global' ? globalMemoryDir() : repoMemoryDir(repo);
    const date = today();
    const id = `${(0, types_1.typePrefix)(input.type)}-${date.replace(/-/g, '')}-${slugify(input.title)}-${crypto.randomBytes(2).toString('hex')}`;
    const status = input.status ?? 'proposed';
    const supersedes = input.supersedes ?? [];
    const existing = loadMemories(repo).memories;
    if (!input.allowDuplicate) {
        const fingerprint = memoryFingerprint(input.title, input.body);
        const twin = existing.find(m => ACTIVE_STATUSES.includes(m.status) && memoryFingerprint(m.title, m.body) === fingerprint);
        if (twin)
            throw new DuplicateMemoryError(twin);
    }
    for (const oldId of supersedes) {
        if (!existing.some(m => m.id === oldId))
            throw new Error(`Memória a substituir não encontrada: ${oldId}`);
    }
    const memory = {
        id,
        type: input.type,
        status,
        title: input.title.trim(),
        tags: (input.tags ?? []).map(t => t.toLowerCase()),
        pack: input.pack ?? (0, types_1.defaultPackFor)(input.type),
        agents: (input.agents ?? []).map(types_1.normalizeAgent),
        source: input.source?.trim() ?? '',
        origin: input.origin?.trim() ?? '',
        created: date,
        updated: date,
        supersedes,
        supersededBy: '',
        body: input.body.trim(),
        scope,
        file: path.join(dir, `${id}.md`)
    };
    writeMemory(memory);
    // Só uma memória aprovada substitui de fato a anterior; uma proposta apenas a referencia.
    if (status === 'approved') {
        for (const old of existing.filter(m => supersedes.includes(m.id))) {
            writeMemory({ ...old, status: 'superseded', supersededBy: id, updated: date });
        }
    }
    if (scope === 'repo')
        writeIndex(repo);
    return memory;
}
function setMemoryStatus(repo, id, status, supersededBy) {
    const all = loadMemories(repo).memories;
    const memory = all.find(m => m.id === id);
    if (!memory)
        throw new Error(`Memória não encontrada: ${id}`);
    if (supersededBy && !all.some(m => m.id === supersededBy)) {
        throw new Error(`Memória substituta não encontrada: ${supersededBy}`);
    }
    // Relê o arquivo para gravar o status declarado, não o status efetivo calculado no carregamento.
    const stored = parseMemoryFile(memory.file, memory.scope);
    const updated = {
        ...stored,
        status,
        supersededBy: status === 'superseded' ? (supersededBy ?? stored.supersededBy) : '',
        updated: today()
    };
    writeMemory(updated);
    if (status === 'approved') {
        for (const oldId of updated.supersedes) {
            const old = all.find(m => m.id === oldId);
            if (old) {
                const oldStored = parseMemoryFile(old.file, old.scope);
                writeMemory({ ...oldStored, status: 'superseded', supersededBy: id, updated: today() });
            }
        }
    }
    if (updated.scope === 'repo')
        writeIndex(repo);
    return updated;
}
exports.INDEX_FILE = path.join('.agentwsmmga', 'INDEX.md');
const STATUS_ORDER = ['approved', 'proposed'];
/**
 * Índice versionado das memórias ativas do repositório: uma linha por memória, agrupada por pack e tipo.
 * Serve de visão geral barata (poucos tokens) antes de buscar o detalhe com `memory get`.
 */
function renderIndex(repo) {
    const active = loadMemories(repo, { includeGlobal: false }).memories
        .filter(m => STATUS_ORDER.includes(m.status))
        .sort((a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status) || b.updated.localeCompare(a.updated));
    const lines = [
        `# Memórias de ${repo.name}`,
        '',
        '> Gerado pelo agentwsmmga a cada `memory add` e `memory status`. Não edite à mão; detalhe com `agentwsmmga memory get <id>`.',
        ''
    ];
    if (!active.length)
        lines.push('Nenhuma memória ativa.', '');
    const packs = [...new Set(active.map(m => m.pack))].sort((a, b) => (a === '' ? -1 : b === '' ? 1 : a.localeCompare(b)));
    for (const pack of packs) {
        lines.push(`## ${pack ? `Pack ${pack}` : 'Compartilhadas (todos os packs)'}`, '');
        for (const type of types_1.MEMORY_TYPES) {
            const group = active.filter(m => m.pack === pack && m.type === type);
            if (!group.length)
                continue;
            lines.push(`### ${types_1.TYPE_LABELS[type]}`);
            for (const m of group) {
                lines.push(`- ${m.status === 'proposed' ? '[proposta] ' : ''}${m.title} — \`${m.id}\``);
            }
            lines.push('');
        }
    }
    return lines.join('\n');
}
function writeIndex(repo) {
    const file = path.join(repo.root, exports.INDEX_FILE);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, renderIndex(repo), 'utf8');
    return file;
}
