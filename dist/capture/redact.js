"use strict";
/**
 * Filtro de dados sensíveis aplicado a todo texto antes de qualquer gravação da captura.
 * Prefere mascarar demais a deixar passar um segredo.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.redact = redact;
exports.safeExcerpt = safeExcerpt;
const PATTERNS = [
    { name: 'chave privada', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g },
    { name: 'token', re: /\b(?:sk|pk|rk)-(?:ant-|proj-|live-|test-)?[A-Za-z0-9_-]{16,}/g },
    { name: 'token', re: /\b(?:ghp|gho|ghu|ghs|ghr|github_pat)_[A-Za-z0-9_]{20,}/g },
    { name: 'token', re: /\bxox[abposr]-[A-Za-z0-9-]{10,}/g },
    { name: 'token', re: /\bAKIA[0-9A-Z]{16}\b/g },
    { name: 'token', re: /\bAIza[0-9A-Za-z_-]{30,}/g },
    { name: 'token', re: /\bnpm_[A-Za-z0-9]{30,}/g },
    { name: 'jwt', re: /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g },
    { name: 'url com senha', re: /\b([a-z][a-z0-9+.-]*:\/\/)[^\s:@/]+:[^\s@/]+@/gi },
    { name: 'bearer', re: /\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{12,}/g },
    {
        name: 'segredo',
        re: /\b([A-Za-z0-9_.-]*(?:pass(?:word)?|senha|secret|segredo|chave|token|api[_-]?key|apikey|access[_-]?key|private[_-]?key|client[_-]?secret|credential)[A-Za-z0-9_.-]*)(\s*[:=]\s*|\s+(?:é|eh|is)\s+)("[^"]*"|'[^']*'|\S+)/gi
    },
    { name: 'cartão', re: /\b(?:\d[ -]?){13,19}\b/g },
    { name: 'cpf', re: /\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g }
];
/** Sequências longas com cara de chave aleatória (alta entropia). */
const HIGH_ENTROPY = /\b[A-Za-z0-9+/_-]{32,}={0,2}\b/g;
function entropy(value) {
    const counts = new Map();
    for (const ch of value)
        counts.set(ch, (counts.get(ch) ?? 0) + 1);
    let result = 0;
    for (const n of counts.values()) {
        const p = n / value.length;
        result -= p * Math.log2(p);
    }
    return result;
}
function redact(input) {
    let count = 0;
    let text = input;
    for (const { name, re } of PATTERNS) {
        text = text.replace(re, (match, ...groups) => {
            count++;
            if (name === 'url com senha')
                return `${groups[0]}[REMOVIDO:credencial]@`;
            if (name === 'bearer')
                return `${groups[0]} [REMOVIDO:${name}]`;
            if (name === 'segredo')
                return `${groups[0]}${groups[1]}[REMOVIDO:${name}]`;
            return `[REMOVIDO:${name}]`;
        });
    }
    text = text.replace(HIGH_ENTROPY, match => {
        if (!/\d/.test(match) || !/[A-Za-z]/.test(match) || entropy(match) < 4)
            return match;
        count++;
        return '[REMOVIDO:chave]';
    });
    return { text, count };
}
/** Redige e corta num tamanho máximo, sem quebrar no meio de uma palavra quando possível. */
function safeExcerpt(input, max = 500) {
    const { text, count } = redact(input.replace(/\s+/g, ' ').trim());
    if (text.length <= max)
        return { text, count };
    const cut = text.slice(0, max);
    const space = cut.lastIndexOf(' ');
    return { text: (space > max * 0.6 ? cut.slice(0, space) : cut) + '…', count };
}
