"use strict";
/**
 * Contrato interno da captura de sessões (v1). Cada ferramenta tem um adapter que traduz os próprios
 * eventos para este formato; tipos que a ferramenta não oferece simplesmente não aparecem.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.CAPTURE_TOOLS = exports.CAPTURE_KINDS = void 0;
exports.CAPTURE_KINDS = [
    'session.start', 'session.end',
    'prompt.user', 'response.agent',
    'skill.invoke', 'subagent.start', 'subagent.stop',
    'change.files', 'change.commit',
    'context.compact',
    'memory.proposed', 'memory.decided',
    'plan.verdict',
    'capture.error'
];
exports.CAPTURE_TOOLS = ['claude-code', 'codex', 'gemini', 'antigravity', 'agentwsmmga'];
