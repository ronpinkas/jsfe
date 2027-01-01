import {compileFlowDeclarations, flowSetData} from './forms/declarations.js';
import {findFlowTraps, formatFlowTrap} from './forms/flow-traps.js';
import {compileNamedFunctions} from './helpers/named-functions.js';
import {ExpressionSandbox, sharedSandbox} from './helpers/expression-sandbox.js';
import {closeFormInstance} from './helpers/form-state.js';
import {findNumbers} from './helpers/numbers.js';
import {isGlobalExit} from './helpers/answer.js';
import {callerTextNumber} from './helpers/contact.js';
import {formUserDescriptionSource,clearFormLines} from './helpers/form-conversation.js';
import {storedSession,restoreStoredSession} from './helpers/stored-session.js';
import {validateContextualResponseStep,validateResponseParameters} from './helpers/contextual-response.js';
import {validateFlowRecovery} from './host/flow-recovery.js';
import {ENUM_SOURCES,resolveEnumSources} from './helpers/enum-sources.js';
import {syncDeclaredSendables,sendableDeclarationError} from './helpers/sendables.js';
import type {FlowRecovery} from './host/flow-recovery.js';
export type {FlowRecovery} from './host/flow-recovery.js';
import {ACTION_TOOLS} from './forms/action-tools.js';
import {claimSessionAction,completeSessionAction} from './forms/session-actions.js';
import {actionPersistenceMode} from './host/capabilities.js';
import {resumableActionSession,restoreActionSession,projectActionRecoverySession} from './forms/action-recovery.js';
import {createActionRecoveryIdentity,actionRecoveryIdentityMatches} from './host/recovery-identity.js';
/**
 * Copyright (c) 2025 InstantAIguru.com

Permission is hereby granted, free of charge, to any person obtaining a copy of this software 
and associated documentation files (the “Software”), to deal in the Software without restriction,
including without limitation the rights to use, copy, modify, merge, publish, distribute,
sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or
substantial portions of the Software.

THE SOFTWARE IS PROVIDED “AS IS”, WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING
BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM,
DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
**/
import { buildFlowStage, buildParameterStage, hasStageParameters } from './host/intent-stages.js';
import type { IntentStageRequest } from './host/intent-stages.js';
import { buildReplyClasses, buildGroupedReply, groupedResult, buildReplyRank, buildReplyRankRules, buildReplyGate, withTodaysDate, CHOICE_PREFIX } from './host/reply-rank.js';
import type { ReplyClasses, ReplyGroup, ReplyRankRequest, ReplyOption, ReplyChoice, ReplyRules, ReplyGate } from './host/reply-rank.js';

/*
  // Deploy new version to NPM:
  npm version patch -m "chore(release): %s"
  git push --follow-tags
*/

// Use globalThis.crypto for host-agnostic crypto (works in Node.js 19+, browsers, CF Workers)
// Optional: ajv for JSON Schema validation (graceful skip if not available in browser)
let Ajv: any = null;
let addFormats: any = null;
if (typeof process !== 'undefined' && process.versions?.node) {
  // Node.js — try to load ajv
  try {
    // @ts-ignore
    Ajv = (await import("ajv")).default;
    // @ts-ignore
    addFormats = (await import("ajv-formats")).default;
  } catch {
    // ajv not installed — validation will be skipped
  }
}
// In browser: Ajv stays null, validation is skipped

/**
 * Pure JS parser for .tools file content (string or object)
 * @param input JSON string or parsed object
 * @returns tools array
 */
export function parseTools(input: string | object): any[] {
  let parsed: any;
  if (typeof input === 'string') {
    parsed = JSON.parse(input);
  } else {
    parsed = input;
  }
  if (parsed && typeof parsed === 'object' && Array.isArray(parsed.tools)) return parsed;
  throw new Error('Invalid .tools file format');
}

/**
 * Pure JS parser for .flows file content (string or object)
 * @param input JSON string or parsed object
 * @returns flows array
 */
export function parseFlows(input: string | object): any[] {
  let parsed: any;
  if (typeof input === 'string') {
    parsed = JSON.parse(input);
  } else {
    parsed = input;
  }
  if (parsed && typeof parsed === 'object' && Array.isArray(parsed.flows)) return parsed;
  throw new Error('Invalid .flows file format');
}


/**
 * Logger interface for use with WorkflowEngine.
 *
 * Any logger passed to initSession must implement these four methods.
 *
 * @example
 * class MyLogger implements Logger {
 *   info(msg: string) { ... }
 *   warn(msg: string) { ... }
 *   error(msg: string) { ... }
 *   debug(msg: string) { ... }
 * }
 */
// === JSFE EXECUTION ERROR ===
// Thrown for "real" flow execution errors (not intent detection failures).
// The host should catch this and present a user-facing error message.
export class JSFEExecutionError extends Error {
  constructor(message: string, public readonly cause?: Error) {
    super(message);
    this.name = 'JSFEExecutionError';
  }
}

export interface Logger {
  info(message: string, ...args: unknown[]): void;
  warn(message: string, ...args: unknown[]): void;
  error(message: string, ...args: unknown[]): void;
  debug(message: string, ...args: unknown[]): void;
  setLevel?(level: string): void;
}

export type MessageTemplates = Record<string, string>;
export type MessageRegistry = Record<string, MessageTemplates>;

// === GUIDANCE INTEGRATION CONFIGURATION ===
export interface GuidanceConfig {
  enabled: boolean; // Whether to add guidance messages at all
  mode: 'append' | 'prepend' | 'template' | 'none'; // How to integrate guidance
  template?: string; // Template for custom integration (e.g., "{{message}} - {{guidance}}")
  separator?: string; // Separator between message and guidance (default: "\n\n")
  contextSelector?: 'general' | 'payment' | 'auto'; // Which guidance context to use
  guidanceMessages?: {
    // Single language format (for backwards compatibility)
    general?: string;
    payment?: string;
  } | MessageRegistry; // Multi-language format (like messageRegistry: {en: {general: ..., payment: ...}, es: {...}})
}

// === BUILT-IN MESSAGE REGISTRY ===
// Centralized system messages for internationalization and customization
// This registry contains all engine-generated user-facing messages
const DEFAULT_MESSAGE_REGISTRY: MessageRegistry = {
  en: {
    flow_init: "Processing {{flowPrompt}}",
    flow_interrupted: "Switched to {{flowPrompt}}\n\n(Your previous \"{{previousFlowPrompt}}\" progress has been saved)",
    flow_resumed: "Resuming where you left off with {{flowPrompt}}.",
    flow_resumed_with_guidance: "Resuming {{flowPrompt}} - Type 'cancel flow' or 'help' for options.",
    flow_completed: "{{flowPrompt}} completed successfully.",
    flow_completed_generic: "Flow completed.",
    action_recovery_incompatible: "I cannot safely finish checking your earlier request right now. I have not repeated it or processed your latest message.",
    action_recovery_input_deferred: "I recovered the earlier result above. Your latest message was not processed; please send it again if you still need help.",
    flow_cancelled: "Cancelled {{flowPrompt}}.",
    flow_help_general: "Processing {{flowPrompt}} - You can also 'cancel flow' or request 'help'.",
    flow_help_payment: "Processing {{flowPrompt}} - You can also 'cancel flow' or request 'help'.",
    critical_error: "I encountered a critical error. Let me restart our session to ensure everything works properly.",
    invalid_input: "I'm sorry, I didn't understand that. Please try again.",
    system_ready: "System ready. How can I help you today?",
    no_flows_available: "No workflows are currently available.",
    flow_execution_error: "An error occurred while processing your request. Please try again.",
    switch_no_branch_found: "SWITCH step: no branch found for value '{{switchValue}}' and no default branch defined",
    tool_failed: "Tool \"{{toolName}}\" failed: {{errorMessage}}",
    subflow_not_found: "Sub-flow \"{{subFlowName}}\" not found.",
    flow_switch_error: "Cannot switch to \"{{targetFlow}}\" - flow definition not found.\n\nReturning to main menu.",
    flow_not_found: "Could not start \"{{targetFlow}}\" - flow not found.",
    flow_switch_general_error: "I encountered an error while switching flows: {{errorMessage}}. Please try again or contact support if the issue persists.",

    // System Commands
    cmd_flow_exited: "Successfully exited {{flowName}}. How can I help you with something else?",
    cmd_request_aborted: "The process has been cancelled at your request - how can I help you?",
    cmd_help_title: "Flow Help - {{flowName}}",
    cmd_help_available_commands: "Available commands while in this flow:",
    cmd_help_cancel: "• \"cancel flow\" - Exit this flow completely",
    cmd_help_status: "• \"status\" - Show current flow information",
    cmd_help_help: "• \"help\" - Show this help message",
    cmd_help_financial_warning: "This is a financial transaction flow. Please complete or cancel to maintain security.",
    cmd_help_current_question: "Current Question:",
    cmd_help_respond_instruction: "Please respond to the question above, or use a command listed above.",
    cmd_help_continue_instruction: "Continue with your response to proceed, or use a command above.",

    cmd_status_title: "Flow Status",
    cmd_status_current_flow: "Current Flow: {{flowName}}",
    cmd_status_steps_remaining: "Steps Remaining: {{stepsRemaining}}",
    cmd_status_stack_depth: "Stack Depth: {{stackDepth}}",
    cmd_status_transaction_id: "Transaction ID: {{transactionId}}",
    cmd_status_collected_info: "Collected Information:",
    cmd_status_hidden_value: "[HIDDEN]",
    cmd_status_continue_instruction: "Continue with your response to proceed.",

    cmd_interruption_switch: "switch",
    cmd_interruption_continue: "continue",
  },
  es: {
    flow_init: "Procesando {{flowPrompt}}",
    flow_interrupted: "Cambiado a {{flowPrompt}}\n\n(Su progreso anterior de \"{{previousFlowPrompt}}\" ha sido guardado)",
    flow_resumed: "Continuando donde lo dejó con {{flowPrompt}}.",
    flow_resumed_with_guidance: "Continuando {{flowPrompt}} - Escriba 'cancelar flujo' o 'ayuda' para opciones.",
    flow_completed: "{{flowPrompt}} completado exitosamente.",
    flow_completed_generic: "Flujo completado.",
    action_recovery_incompatible: "No puedo terminar de verificar su solicitud anterior de forma segura en este momento. No la he repetido ni he procesado su último mensaje.",
    action_recovery_input_deferred: "Recuperé el resultado anterior que aparece arriba. Su último mensaje no se procesó; envíelo de nuevo si todavía necesita ayuda.",
    flow_cancelled: "{{flowPrompt}} cancelado.",
    flow_help_general: "Procesando {{flowPrompt}} - También puede 'cancelar flujo' o solicitar 'ayuda'.",
    flow_help_payment: "Procesando {{flowPrompt}} - También puede 'cancelar flujo' o solicitar 'ayuda'.",
    critical_error: "Encontré un error crítico. Permítame reiniciar nuestra sesión para asegurar que todo funcione correctamente.",
    invalid_input: "Lo siento, no entendí eso. Por favor, inténtelo de nuevo.",
    system_ready: "Sistema listo. ¿Cómo puedo ayudarle hoy?",
    no_flows_available: "No hay flujos de trabajo disponibles actualmente.",
    flow_execution_error: "Ocurrió un error al procesar su solicitud. Por favor, inténtelo de nuevo.",
    switch_no_branch_found: "Paso SWITCH: no se encontró rama para el valor '{{switchValue}}' y no se definió rama por defecto",
    tool_failed: "Herramienta \"{{toolName}}\" falló: {{errorMessage}}",
    subflow_not_found: "Sub-flujo \"{{subFlowName}}\" no encontrado.",
    flow_switch_error: "No se puede cambiar a \"{{targetFlow}}\" - definición de flujo no encontrada.\n\nRegresando al menú principal.",
    flow_not_found: "No se pudo iniciar \"{{targetFlow}}\" - flujo no encontrado.",
    flow_switch_general_error: "Encontré un error al cambiar flujos: {{errorMessage}}. Por favor intente de nuevo o contacte soporte si el problema persiste.",

    // System Commands
    cmd_flow_exited: "Salió exitosamente de {{flowName}}. ¿Cómo puedo ayudarle con algo más?",
    cmd_request_aborted: "El proceso fue cancelado a petición suya - ¿cómo puedo ayudarle?",
    cmd_help_title: "Ayuda del Flujo - {{flowName}}",
    cmd_help_available_commands: "Comandos disponibles en este flujo:",
    cmd_help_cancel: "• \"cancelar flujo\" - Salir completamente de este flujo",
    cmd_help_status: "• \"estado\" - Mostrar información del flujo actual",
    cmd_help_help: "• \"ayuda\" - Mostrar este mensaje de ayuda",
    cmd_help_financial_warning: "Este es un flujo de transacción financiera. Por favor complete o cancele para mantener la seguridad.",
    cmd_help_current_question: "Pregunta Actual:",
    cmd_help_respond_instruction: "Por favor responda a la pregunta anterior, o use un comando de la lista anterior.",
    cmd_help_continue_instruction: "Continúe con su respuesta para proceder, o use un comando anterior.",

    cmd_status_title: "Estado del Flujo",
    cmd_status_current_flow: "Flujo Actual: {{flowName}}",
    cmd_status_steps_remaining: "Pasos Restantes: {{stepsRemaining}}",
    cmd_status_stack_depth: "Profundidad de Pila: {{stackDepth}}",
    cmd_status_transaction_id: "ID de Transacción: {{transactionId}}",
    cmd_status_collected_info: "Información Recopilada:",
    cmd_status_hidden_value: "[OCULTO]",
    cmd_status_continue_instruction: "Continúe con su respuesta para proceder.",

    cmd_interruption_switch: "cambiar",
    cmd_interruption_continue: "continuar",
  }
};

// === INTERNATIONALIZED COMMAND SYNONYMS ===
// Multi-language command support for system commands
const COMMAND_SYNONYMS: Record<string, Record<string, string[]>> = {
  en: {
    cancel: ['cancel', 'cancel flow', 'cancel workflow', 'abort flow', 'stop flow', 'exit flow', 'quit flow', 'end flow'],
    help: ['help', '?', 'options', 'commands'],
    status: ['status', 'where am i', 'what flow', 'current flow', 'info'],
    switch: ['switch', 'change', 'go to'],
    continue: ['continue', 'proceed', 'keep going', 'go on']
  },
  es: {
    cancel: ['cancelar', 'cancelar flujo', 'cancelar workflow', 'abortar flujo', 'parar flujo', 'salir flujo', 'terminar flujo', 'fin flujo'],
    help: ['ayuda', '?', 'opciones', 'comandos'],
    status: ['estado', 'donde estoy', 'que flujo', 'flujo actual', 'info'],
    switch: ['cambiar', 'ir a', 'cambio'],
    continue: ['continuar', 'proceder', 'seguir', 'continúa']
  }
};

// === INTERNATIONALIZED COMMAND HELPERS ===

/**
 * Get command synonyms for the current language
 */
function getCommandSynonyms(engine: Engine, command: string): string[] {
  // Check for session language first, then fallback to engine language
  let language = engine.language || 'en';
  language = engine.getSessionLanguage() || language;

  const synonyms = COMMAND_SYNONYMS[language];

  if (!synonyms || !synonyms[command]) {
    // Fallback to English if language not supported or command not found
    return COMMAND_SYNONYMS.en[command] || [];
  }

  return synonyms[command];
}

/**
 * Check if input matches any synonym for a command in current language
 */
function isCommand(engine: Engine, input: string, command: string): boolean {
  if (!input || typeof input !== 'string') {
    return false;
  }

  const normalizedInput = input.toLowerCase().trim();
  const synonyms = getCommandSynonyms(engine, command);

  return synonyms.some(synonym => {
    // Exact match
    if (normalizedInput === synonym) {
      return true;
    }

    // Allow for "cancel flow", "exit workflow", etc.
    if (normalizedInput.includes(synonym + ' flow') ||
      normalizedInput.includes(synonym + ' workflow')) {
      return true;
    }

    return false;
  });
}

/**
 * Detect any system command in the input
 */
function detectSystemCommand(engine: Engine, input: string): string | null {
  const commands = ['cancel', 'help', 'status', 'switch', 'continue'];

  for (const command of commands) {
    // Only check commands that are enabled
    if (engine.isCommandEnabled(command) && isCommand(engine, input, command)) {
      return command;
    }
  }

  return null;
}

// === EXAMPLE GUIDANCE CONFIGURATION TEMPLATES ===
// Users can configure guidance integration using these patterns:

export const GUIDANCE_CONFIG_EXAMPLES = {
  // Standard append mode (default)
  append: {
    enabled: true,
    mode: 'append' as const,
    separator: '\n\n',
    contextSelector: 'auto' as const
  },

  // Integrated template - elegant combination
  elegant: {
    enabled: true,
    mode: 'template' as const,
    template: "{{message}}\n\n_{{guidance}}_",
    contextSelector: 'auto' as const
  },

  // Custom template with user's suggested format
  integrated: {
    enabled: true,
    mode: 'template' as const,
    template: "{{guidance}} - {{message}}",
    separator: ' ',
    contextSelector: 'auto' as const,
    guidanceMessages: {
      general: "You can type 'cancel flow' or 'help' - To complete {{flowPrompt}}",
      payment: "You can type 'cancel flow' or 'help' - Payment in progress"
    }
  },

  // Compact inline style
  compact: {
    enabled: true,
    mode: 'template' as const,
    template: "{{message}} (Type 'cancel flow' or 'help' for {{flowPrompt}})",
    contextSelector: 'auto' as const
  },

  // ZERO ADDITIONAL PROMPTS - For voice, automation, or clean conversational flows
  silent: {
    enabled: false,  // Disables ALL guidance generation
    mode: 'none' as const
  },

  // COMMANDS DISABLED - For automation flows that should not be interruptible
  automation: {
    enabled: false,
    mode: 'none' as const
    // Pair with: engine.disableCommands() to disable all system commands
  },

  // Disabled guidance
  disabled: {
    enabled: false,
    mode: 'none' as const
  },

  // Multi-language guidance messages
  multilingual: {
    enabled: true,
    mode: 'template' as const,
    template: "{{guidance}} - {{message}}",
    contextSelector: 'auto' as const,
    guidanceMessages: {
      en: {
        general: "You can type 'cancel flow' or 'help' - To complete {{flowPrompt}}",
        payment: "You can type 'cancel flow' or 'help' - Payment in progress"
      },
      es: {
        general: "Puede escribir 'cancelar flujo' o 'ayuda' - Para completar {{flowPrompt}}",
        payment: "Puede escribir 'cancelar flujo' o 'ayuda' - Pago en progreso"
      }
    }
  }
};


// === UNIFIED MESSAGING SYSTEM ===
export function getSystemMessage(engine: Engine, messageId: string, context?: Record<string, unknown>): string {
  const registry = engine.messageRegistry || DEFAULT_MESSAGE_REGISTRY;

  // Check for session language first, then fallback to engine language
  let language = engine.language || 'en';
  language = engine.getSessionLanguage() || language;

  const templates = registry[language] || registry['en'] || {};
  let message = templates[messageId];

  if (!message) {
    // Fallback to English if translation not found
    message = DEFAULT_MESSAGE_REGISTRY['en'][messageId] || `Unknown message: ${messageId}`;
  }

  // Simple template replacement for common placeholders
  if (context && typeof message === 'string') {
    message = message.replace(/\{\{([^}]+)\}\}/g, (match, key) => {
      return String(context[key] || match);
    });
  }

  return message;
}

// Helper function to get flow prompt in current language
export function getFlowPrompt(engine: Engine, flowName: string): string {
  // Check for session language first, then fallback to engine language
  let language = engine.language || 'en';
  language = engine.getSessionLanguage() || language;

  const flowsMenu = engine.flowsMenu || [];
  const flow = flowsMenu.find(f => f.name === flowName);

  if (!flow) {
    return flowName; // Fallback to flow name if not found
  }

  // Try to get prompt in current language
  const promptKey = `prompt_${language}` as keyof FlowDefinition;
  if (flow[promptKey]) {
    return flow[promptKey] as string;
  }

  // Fallback to default prompt or flow name
  return flow.prompt || flow.name;
}

// === TYPE DEFINITIONS ===
export type StepType = 'SAY' | 'SAY-GET' | 'SET' | 'CALL-TOOL' | 'FLOW' | 'SWITCH' | 'CASE' | 'RETURN' | 'END' | 'DISPATCH';

// Enhanced context tracking with role information
export interface ContextEntry {
  role: 'user' | 'assistant' | 'system' | 'tool';
  content: string | Record<string, unknown> | unknown; // Improved from any - supports strings, objects, and other content
  timestamp: number;
  stepId?: string;
  toolName?: string;
  metadata?: Record<string, unknown>;
  // HOST ONLY — never derived from what the user typed: start this flow (any flow, by id or name) with these arguments
  // on this turn. It answers intent detection for the turn (activation or interruption) without asking the AI.
  start?: { flow: string; arguments?: Record<string, unknown> };
}

// AI Intelligence Callback Interface - (can be null for demo/test mode)
// If null, engine will only match flows by exact id or name (no AI intent detection)
//
// The optional 4th argument, `request`, is the same call in structured form. Intent stages and
// opt-in field assessment identify their task; a host can answer detection with a classifier instead
// of a text model: `systemInstruction` and `userMessage` are still the complete text prompt, and the
// reply is still a JSON string `{ flowName, parameters }` that the engine validates the same way
// either way. Hosts that ignore the 4th argument behave exactly as before.
export type AiCallbackFunction = ((systemInstruction: string, userMessage: string, jsonSchema?: string, request?: AiCallbackRequest) => Promise<string>) | null;

/** A flow parameter as the intent-detection call sees it. */
export interface FlowParameterDefinition {
  name: string; // Variable name to map to
  description: string; // Description for the AI to understand what to extract
  type?: string; // Type of the parameter (string, number, boolean, etc.)
  enum?: string[]; // Allowed values (string parameters only). Any other value is dropped, so the flow asks.
  jsonSchema?: Record<string, unknown>; // Opt-in structured extraction; FORM validates individual leaves.
  internal?: boolean; // The flow's own (set by its callers), never asked of the user; two-stage detection leaves it out.
  enum_from?: string; // Two-stage only: the enum is read from the session when the flow is selected (a jsfe source, e.g. 'sendables').
  enumNone?: string; // Opt in to one stage-2 choice, including this explicit absence.
  enumDescriptions?: Record<string, string>; // Authored meanings of a form's choices.
  enumLabels?: Record<string, string>; // Set by enum_from for stage 2: each value's label. Never declared by a flow.
}

/** Structured form of the intent-detection call; see AiCallbackFunction. */
export interface DetectFlowRequest {
  task: 'detect_flow';
  input: string; // The user input, exactly as it appears in <user-input>
  conversation: { role: 'user' | 'assistant'; content: string }[]; // lastChatTurn, oldest first (after a ranked new request, the flow exchange the reply answered); empty when none
  flows: {
    id: string;
    name: string; // The value to return as flowName
    description: string;
    parameters: FlowParameterDefinition[];
  }[];
}

export type AiCallbackRequest = DetectFlowRequest | IntentStageRequest | ReplyRankRequest;

// Engine Session Context - Encapsulates all session-specific state
// This object should be maintained by the host application for each user session
/**
 * @interface EngineSessionContext
 * @property {string} sessionId - Unique identifier for the session
 * @property {string} userId - Identifier for the user
 * @property {Date} createdAt - Timestamp when the session was created
 * @property {Date} lastActivity - Timestamp of the last activity in the session
 * @property {FlowFrame[][]} flowStacks - Stack of active flows (can be nested)
 * @property {string[]} globalAccumulatedMessages - All messages exchanged in the session
 * @property {{ user?: ContextEntry; assistant?: ContextEntry }} lastChatTurn - Last user and assistant messages
 * @property {Record<string, unknown>} globalVariables - Global variables accessible across flows
 * @property {string | null} [response] - Latest response from flow processing
 * @property {TransactionData[]} [completedTransactions] - Completed transactions for host access
 * @property {Record<string, unknown> | undefined} cargo - Additional session data for host use
 * @property {FlowOutcome} [lastFlowOutcome] - Declared outcome of a flow that TERMINATED this turn (one-shot, cleared at the start of each updateActivity)
 * @property {DispatchRecord} [lastTurnDispatch] - Set when a DISPATCH step re-routed this turn's input (one-shot, cleared at the start of each updateActivity)
 */
export interface EngineSessionContext {
  /** Persistence policy is pinned to an action-enabled conversation, including snapshots before its first effect. */
  actionPersistence?: 'durable' | 'session-only';
  continuationSafetyRevisions?: Record<string,string>;
  continuationSafetyHold?: {reason:string;flowId?:string};
  actionRecoveryIdentity?: {protocol:number;runtime:string;definitions:string};
  actionRecoveryProgress?: number;
  actionRecoveryEpoch?: string | null;
  actionRecoveryPolicy?: {revision:number;paths:Record<string,any>};
  lastTurnRecovery?: {key:string;sequence:number;deferredInput:ContextEntry;status?:string;hold?:boolean;reason?:string};
  sessionId: string;
  userId: string;
  createdAt: Date;
  lastActivity: Date;
  flowStacks: FlowFrame[][]; // Now pure data, always serializable!
  globalAccumulatedMessages: string[];
  lastChatTurn: { user?: ContextEntry; assistant?: ContextEntry };
  // The last turn answered inside a flow: what the caller said and the reply delivered. Intent detection reads it when the
  // reply ranker sends the next reply on as a new request (lastChatTurn holds no turn said inside a flow).
  lastFlowTurn?: { user?: ContextEntry; assistant?: ContextEntry };
  globalVariables: Record<string, unknown>;
  response?: string | null; // Latest response from flow processing
  completedTransactions?: TransactionData[]; // Completed transactions for host access
  cargo: Record<string, unknown> | undefined; // Additional session data
  language?: string; // Language for this session
  hasTentativeFlowInit?: boolean; // Flag to track if tentative flow_init message should be dropped by SAY-GET
  lastFlowRecovery?: FlowRecovery; // Explicit, one-shot recovery guidance; absent retains legacy behavior.
  lastFlowOutcome?: FlowOutcome; // Declared outcome of a flow that terminated THIS turn (one-shot)
  lastTurnToolCalls?: ToolCallRecord[]; // Tool calls ATTEMPTED during the most recent updateActivity (one-shot)
  lastTurnDispatch?: DispatchRecord; // Set when a DISPATCH step re-routed THIS turn's input (one-shot)
}

/**
 * Host-facing record of a DISPATCH: the flow whose DISPATCH step ended every flow, and the flow
 * intent detection then started with the same input — or null when none matched, in which case
 * the engine returned no response and the host answers the turn itself.
 */
export interface DispatchRecord {
  fromFlow: string;
  matchedFlow: string | null;
}

/**
 * One tool call the engine ATTEMPTED during an updateActivity call — see
 * EngineSessionContext.lastTurnToolCalls and "Host Responsibilities" in the README.
 *
 * Recorded at the entry of callTool, BEFORE anything is sent, for every attempt including
 * internal retries. It is deliberately an attempt and not a success: a call that timed out
 * or threw may still have taken effect on the remote side (a card charged, an SMS sent), so
 * the host must treat any record here as "an external action may have happened".
 */
export interface ToolCallRecord {
  tool: string;
  implementation: string; // 'local' | 'http' | ...
  transactionId: string | null;
  at: number; // epoch ms
}

/**
 * Host-facing outcome a flow declares about its own ending, via an optional
 * `outcome` (+ `reason`) attribute on any step, applied when the flow terminates (flows read it as `$outcome`):
 *
 *   { "type": "RETURN", "value": "''", "outcome": "unresolved", "reason": "otp_retries_exhausted" }
 *
 * Semantics:
 *   - 'unresolved': the flow ended WITHOUT resolving the user's need — its
 *     transaction is marked failed (not completed) and the host can run a
 *     recovery/post-mortem turn.
 *   - 'deflected': a decoy ("fake flow") absorbed an intent-detection false
 *     positive by design — transaction completes; hosts should NOT treat it as
 *     a user struggle (stats only).
 *   - 'user_aborted': the caller withdrew the request (the reply ranker's `abort`) — transaction failed; not a
 *     struggle to recover from: the caller chose to stop, and jsfe already answered.
 *   - 'resolved' (or any other value): informational; transaction completes.
 *
 * Flows that declare nothing behave exactly as before.
 */
export interface FlowOutcome {
  flowName: string;
  outcome: string;
  reason?: string;
  endedBy: 'return' | 'completion' | 'dispatch'; // RETURN terminates all flows; completion = frame ran out of steps (incl. after END); dispatch = ended by a DISPATCH that matched no flow
}

export interface FlowStep {
  id?: string;
  type: StepType;
  recovery?: {version:1;mode:string;reason:string;form?:string;flow?:string};
  responseParameters?: FlowParameterDefinition[] | string; // Opt-in typed extraction when the reply answers (rank_reply); a string names a declared array variable read when ranked (beside responseChoices).
  responseVariable?: string; // Declared object variable assigned only when the reply answers.
  responseChoices?: string; // Declared array variable of { key, label }: the ranker may pick one; responseVariable gets { key }.
  responseReasonFor?: string; // What the caller does not want (interpolated): the reply is ranked as the reason for not wanting it.
  responseConcern?: string; // What the process does (interpolated): offers the ranker `concern`.
  responseRules?: { heard: string; answers: string; none?: string; new_request?: string }; // A rules question (interpolated): the question heard, what answering it means, and what else is `none`; the ranker selects one rule, `none` goes to the host.
  responseGate?: { process?: string; question: string; expects: string }; // A field's own question (interpolated): one exclusive choice of what the reply does with it; `asks` comes back as { asks: true }.
  responseShape?: string; // A frame variable: when it holds 'choice', the reply ranker asks one native choice among the options (a list question).
  responseConcernForm?: string; // A form instance (interpolated): its chain's user_description, rendered with that form's data and values in scope, offers `concern`.
  tool?: string;
  args?: Record<string, unknown>;
  variable?: string;
  value?: string;
  digits?: unknown; // Digit collection configuration for SAY-GET steps (exposed to sessionContext.cargo for platform integration like Twilio ConversationRelay)
  asSpoken?: boolean | string; // SAY-GET only: store the answer exactly as given (no voice digit reduction, no AI voice cleanup). true, or a condition on the flow's variables
  pii?: boolean | string; // SAY-GET only: its answer is sensitive (e.g. a card's security code). The engine never logs it, and the awaiting frame carries pendingVariablePii so the host can keep it out of its own logs. true, or a condition on the flow's variables
  [key: string]: unknown; // Allow for value-xx properties and future extensions
  name?: string;
  callType?: 'call' | 'replace' | 'reboot';
  toParent?: boolean; // replace only: restart the target where it waits below, if it declares replaceTarget (default: replace the top frame)
  initializeDefaults?: boolean; // shared FLOW replace only: opt in to filling target defaults for undefined variables; legacy replacement preserves its current variables
  keepSay?: boolean; // RETURN only: deliver the SAY text queued before it ahead of the value (default: not delivered)
  discardSay?: boolean; // reboot only: drop the SAY text queued before it (default: delivered with the new flow's output)
  branches?: Record<string, FlowStep>;  // SWITCH branches contain single steps, not arrays
  _branchOrder?: string[];  // Preserved key order for branches - survives unordered serialization (e.g. DynamoDB Maps)
  onFail?: FlowStep;
  retryCount?: number;

  // Enhanced retry configuration
  maxRetries?: number; // Maximum number of automatic retries
  retryDelay?: number; // Delay between retries in milliseconds
  retryStrategy?: 'immediate' | 'exponential' | 'linear' | 'manual'; // Retry strategy
  retryOnConditions?: Array<{
    errorPattern: string; // Regex pattern to match error messages
    action: 'retry' | 'skip' | 'ask_user' | 'fallback'; // What to do when this error occurs
    fallbackStep?: FlowStep; // Alternative step to execute
  }>;

  // Step-level input validation (before tool execution)
  inputValidation?: {
    patterns?: Array<{
      field: string; // Variable name to validate
      pattern: string; // Regex pattern
      message: string; // Error message if validation fails
    }>;
    customValidator?: string; // Name of approved function for complex validation
  };
}

export interface TransactionStep {
  stepId: string;
  stepType: StepType;
  tool?: string;
  result?: unknown;
  error?: string;
  duration: number;
  status: 'success' | 'error';
  timestamp: Date;
  retryCount?: number;
}



// Serializable transaction data (without methods) for session persistence
export interface TransactionData {
  id: string;
  flowName: string;
  initiator: string;
  userId: string;
  steps: TransactionStep[];
  state: 'active' | 'completed' | 'failed' | 'rolled_back' | 'yielded';
  createdAt: Date;
  completedAt?: Date;
  failedAt?: Date;
  rolledBackAt?: Date;
  failureReason?: string;
  metadata: Record<string, unknown>;
}

// Pure function-based transaction management (no methods, always serializable)
export class TransactionManager {
  static create(flowName: string, initiator: string, userId: string): TransactionData {
    return {
      id: globalThis.crypto.randomUUID(),
      flowName: flowName,
      initiator: initiator,
      userId: userId,
      steps: [],
      state: 'active',
      createdAt: new Date(),
      metadata: {}
    };
  }

  static addStep(transaction: TransactionData, step: FlowStep, result: unknown, duration: number, status: 'success' | 'error' = 'success'): void {
    const transactionStep: TransactionStep = {
      stepId: step.id || globalThis.crypto.randomUUID(),
      stepType: step.type || 'unknown',
      timestamp: new Date(),
      duration: duration,
      status: status,
      result: TransactionManager.sanitizeForLog(result)
    };

    if (status === 'error' && result instanceof Error) {
      transactionStep.error = result.message;
    }

    transaction.steps.push(transactionStep);
  }

  static addError(transaction: TransactionData, step: FlowStep, error: Error, duration: number): void {
    TransactionManager.addStep(transaction, step, error, duration, 'error');
  }

  static sanitizeForLog(data: unknown): unknown {
    if (typeof data === 'string') {
      return data.length > 500 ? data.substring(0, 500) + '...' : data;
    }
    if (typeof data === 'object' && data !== null) {
      try {
        const jsonStr = JSON.stringify(data);
        return jsonStr.length > 500 ? jsonStr.substring(0, 500) + '...' : data;
      } catch {
        return '[Circular or non-serializable object]';
      }
    }
    return data;
  }

  static rollback(transaction: TransactionData): void {
    transaction.state = 'rolled_back';
    transaction.rolledBackAt = new Date();
  }

  static complete(transaction: TransactionData): void {
    transaction.state = 'completed';
    transaction.completedAt = new Date();
  }

  static yield(transaction: TransactionData): void { transaction.state = 'yielded'; }

  static fail(transaction: TransactionData, reason: string): void {
    transaction.state = 'failed';
    transaction.failedAt = new Date();
    transaction.failureReason = reason;
  }
}

// Outcome-aware transaction finalization for a TERMINATING flow frame. A frame
// whose steps declared an outcome (see FlowOutcome) fails its transaction on
// 'unresolved' (auditable as a failure, not a success) and stamps the one-shot
// sessionContext.lastFlowOutcome for the host. Undeclared frames complete
// exactly as before.
function finalizeFlowTransaction(engine: Engine, frame: FlowFrame, endedBy: FlowOutcome['endedBy']): void {
  const declared = frame.declaredOutcome;
  if (declared) {
    if (declared.outcome === 'unresolved' || declared.outcome === 'user_aborted') {
      TransactionManager.fail(frame.transaction, declared.reason || declared.outcome);
    } else if (declared.outcome === 'pending') {
      TransactionManager.yield(frame.transaction);
    } else {
      TransactionManager.complete(frame.transaction);
    }
    engine.stampFlowOutcome({
      flowName: frame.flowName,
      outcome: declared.outcome,
      reason: declared.reason,
      endedBy: endedBy,
    });
    logger.info(`Flow ${frame.flowName} terminated (${endedBy}) with declared outcome '${declared.outcome}'${declared.reason ? ` (${declared.reason})` : ''}`);
  } else {
    TransactionManager.complete(frame.transaction);
  }
}

// A step's `outcome` / `reason`, interpolated with the frame's variables — so a flow can pass a
// caller's outcome along (e.g. a retry menu declaring the outcome its caller handed it). An outcome
// that interpolates to an empty string is no declaration. Literal values are returned unchanged.
function resolveDeclaredOutcome(step: FlowStep, frame: FlowFrame, engine: Engine): { outcome: string; reason?: string } | undefined {
  const resolve = (value: unknown): string => {
    const text = String(value);
    if (text.includes('{{')) {
      return interpolateMessage(text, frame.contextStack, frame.variables, engine).trim();
    } else {
      return text;
    }
  };
  const outcome = resolve(step.outcome);
  if (!outcome) {
    logger.info(`Step ${step.id || step.type} in ${frame.flowName}: outcome interpolated to empty — no outcome declared`);
    return undefined;
  } else {
    const reason = step.reason !== undefined ? resolve(step.reason) : '';
    return { outcome, reason: reason || undefined };
  }
}

export interface FlowFrame {
  flowName: string;
  flowId: string;
  flowVersion: string;
  safetyRevision?: string; // Opt-in definition safety token; serialized inline steps require an exact match.
  flowStepsStack: FlowStep[];
  contextStack: ContextEntry[];  // Enhanced with role information
  inputStack: unknown[];
  variables: Record<string, unknown>;
  transaction: TransactionData; // Pure data only, no methods
  userId: string;
  startTime: number;
  pendingVariable?: string;
  pendingVariableContext?: string; // Question context for AI voice cleanup
  pendingVariableAsSpoken?: boolean; // The awaited SAY-GET declared asSpoken: its answer is stored as given
  pendingVariablePii?: boolean; // The awaited SAY-GET declared pii: the host keeps the next input out of its logs
  lastSayMessage?: string;
  pendingInterruption?: Record<string, unknown>;
  declaredOutcome?: { outcome: string; reason?: string }; // From a step's `outcome` attribute — applied when this frame terminates (see FlowOutcome)
  accumulatedMessages?: string[];
  parentTransaction?: string;
  justResumed?: boolean; // Flag to indicate this flow frame was just resumed
  isolatedScope?: boolean; // This frame owns its variables (FlowDefinition.scope 'isolated'); flows it calls share them
}

// Engine is now just an alias for WorkflowEngine since we only have one implementation
export type Engine = WorkflowEngine;

/** Explicit JSON authoring input. The constructor lowers version 1 and 2 declarations (2: one parameter contract, shared functions). */
export interface FlowDeclaration {
  declarationVersion: 1 | 2;
  id: string;
  [key: string]: unknown;
}

export interface FlowDefinition {
  id: string;
  name: string; // Internal identifier
  prompt?: string; // Default prompt for the flow
  prompt_en?: string; // English prompt (default)
  prompt_es?: string; // Spanish prompt
  prompt_pt?: string; // Portuguese prompt
  prompt_fr?: string; // French prompt
  prompt_de?: string; // German prompt
  [key: `prompt_${string}`]: string | undefined; // Support for any language code
  description: string;
  version: string;
  safetyRevision?: string; // Changes retire saved continuations before input/steps; not a hot reload.
  primary?: boolean; // Whether this flow is a primary entry point for users (default: false)
  channels?: ('voice' | 'text')[]; // Channels on which intent detection may start this primary (absent: every channel; owner 2026-12-08)
  documentRequests?: boolean; // jsfe 1.120.0: SendCopy hands a document it cannot send here to this flow, called with {document, medium, destination} (the first such flow)
  sendable?: { key: string; label: string; label_es?: string; media?: ('text' | 'email')[] }; // Always sendable (SendCopy); this flow is its sender, called with {medium, destination, args}
  replaceTarget?: boolean; // A REPLACE step with toParent may return to this flow's waiting frame instead of adding another (default: false)
  loopBound?: string; // This flow is on a loop that a runtime limit ends: names the limit, for the flow-trap check (a test must drive it)
  // A tenant's thin entry point over a shared flow (by id or name): when present, the wrapped flow is no longer primary
  // (it stays callable as a worker), and the wrapper takes its description, parameters, prompts and primary flag unless
  // it declares its own. Absent: nothing changes. See applyWraps().
  wraps?: string;
  interruptable?: boolean; // Whether this flow can be interrupted by AI intent detection (default: false)
  // 'isolated': a call (or replace) starts the flow with ONLY its declared variables and the parameters actually
  // passed — an omitted parameter is undefined, never the caller's or a previous call's value — and its variables never
  // reach the caller. Default 'shared': the caller's variables, by reference (the original contract).
  scope?: 'shared' | 'isolated';
  parameters?: FlowParameterDefinition[];
  // Two-stage intent detection, stage 2 only: rules for extracting this flow's parameters that span more than one
  // of them (e.g. "a phone given to find the account is not the number to send to"). Never read to pick the flow.
  parameterInstructions?: string;
  steps: FlowStep[];
  variables?: Record<string, {
    type: string;
    scope: string;
    value?: unknown; // Initial value for the variable
  }>;
  metadata?: {
    riskLevel?: string;
    category?: string;
    [key: string]: unknown;
  };
}

export type ArgsType = Record<string, unknown>;

// === ENHANCED TYPE DEFINITIONS FOR STRICT TYPING ===

export interface ToolDefinition {
  id: string; // Unique tool identifier
  name: string;
  description: string;
  schema?: {
    required?: string[];
    properties?: Record<string, PropertySchema>;
  };
  parameters?: {
    type: string;
    properties?: Record<string, PropertySchema>;
    required?: string[];
    additionalProperties?: boolean;
  };
  implementation?: {
    type: 'local' | 'http';
    function?: string;
    url?: string;
    method?: HttpMethod;
    contentType?: string;
    pathParams?: string[];
    queryParams?: string[];
    headers?: Record<string, string>;
    responseMapping?: MappingConfig;
    timeout?: number;
    retries?: number;
    // HTTP statuses (e.g. [400, 404]) whose reply is an ANSWER, not a failure: its body is parsed and mapped like a
    // 2xx and the step continues, so a flow can read why (an error_code). Any other non-2xx still fails the step.
    acceptStatus?: number[];
    authentication?: AuthConfig;
  };
  security?: {
    rateLimit?: {
      requests: number;
      window: number;
    };
  };
  apiKey?: string;
  riskLevel?: 'low' | 'medium' | 'high';
  category?: string;
  /**
   * Optional JSON Schema of the value this tool hands the flow — the CALL-TOOL `variable`, i.e. after
   * `responseMapping` when there is one. The tool's output contract, as `parameters` is its input
   * contract: flow authors and AI co-pilots read result paths from it instead of guessing them.
   *
   * The engine never changes, blocks or re-shapes a result because of it. Only when the host opts in
   * with `engine.validateToolReturns = true` is each result checked against it, and a mismatch (or a
   * schema that does not compile) is logged as a warning — the result is still delivered unchanged.
   */
  returns?: Record<string, unknown>;
}

export interface PropertySchema {
  type: 'string' | 'number' | 'boolean' | 'object' | 'array';
  description?: string;
  enum?: (string | number)[];
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  items?: PropertySchema;
  properties?: Record<string, PropertySchema>;
  required?: string[];
  default?: unknown;
}

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD' | 'OPTIONS';

export interface AuthConfig {
  type: 'bearer' | 'basic' | 'apikey' | 'hmac';
  token?: string;
  username?: string;
  password?: string;
  key?: string;
  secret?: string;
  header?: string;
}

export interface ApprovedFunctions {
  [functionName: string]: ((...args: unknown[]) => unknown) | undefined;
}

export interface SystemContext {
  [key: string]: string | number | boolean | null | undefined;
}

export interface ValidationResult {
  isValid: boolean;
  errors: string[];
  warnings: string[];
}

// Initialize JSON Schema validator (optional — skipped if ajv not available)
let ajv: any = null;
if (Ajv) {
  try {
    ajv = new Ajv({ allErrors: true, strict: false });
    if (addFormats) addFormats(ajv);
  } catch {
    // ajv initialization failed — validation will be skipped
  }
}

// === DECLARATIVE RESPONSE MAPPING SYSTEM ===
// Generic, secure response transformation using declarative mapping rules
// Users define transformations through JSON configuration, not code injection
// This maintains complete engine genericity while supporting complex API response handling

// === RESPONSE MAPPING TYPE DEFINITIONS ===
export type JsonPathMappingConfig = {
  type: 'jsonPath';
  mappings: Record<string, {
    path: string;
    transform?: ValueTransformConfig;
    fallback?: unknown;
  }>;
  strict?: boolean;
};

export type ObjectMappingConfig = {
  type: 'object';
  mappings: Record<string, string | PathConfig | MappingConfig | object>;
  strict?: boolean;
};

export type ArrayMappingConfig = {
  type: 'array';
  source?: string;
  filter?: ConditionConfig;
  itemMapping?: MappingConfig;
  sort?: { field: string; order?: 'asc' | 'desc' };
  offset?: number;
  limit?: number;
  fallback?: unknown[];
};

export type TemplateMappingConfig = {
  type: 'template';
  template: string;
  dataPath?: string; // Optional path to resolve template data from
};

export type ConditionalMappingConfig = {
  type: 'conditional';
  conditions: Array<{
    if: ConditionConfig;
    then: MappingConfig;
  }>;
  else?: MappingConfig;
};

export type PathConfig = {
  path: string;
  transform?: ValueTransformConfig;
  fallback?: unknown;
};

export interface ValueTransformConfig {
  type: 'parseInt' | 'parseFloat' | 'toLowerCase' | 'toUpperCase' | 'trim' | 'replace' | 'concat' | 'regex' | 'date' | 'default' | 'conditional' | 'substring' | 'split' | 'join' | 'abs' | 'round' | 'floor' | 'ceil' | 'template' | 'sum' | 'average' | 'count' | 'min' | 'max' | 'multiply' | 'divide' | 'percentage' | 'add' | 'subtract' | 'currentYear' | 'yearDifference' | 'handlebars' | 'custom';
  fallback?: unknown;
  prefix?: string;
  suffix?: string;
  pattern?: string;
  replacement?: string;
  group?: number;
  start?: number;
  end?: number;
  delimiter?: string;
  index?: number;
  template?: string;
  calculation?: string;
  condition?: ConditionConfig;
  conditions?: Array<{
    if: ConditionConfig;
    then: unknown;
  }>; // For complex conditional transforms
  trueValue?: unknown;
  falseValue?: unknown;
  value?: unknown; // For default transforms
  flags?: string; // For regex flags
  else?: unknown; // For conditional else case
  // New generic aggregation properties
  field?: string; // For array aggregations - which field to aggregate
  precision?: number; // For rounding/decimal precision
  divisor?: number; // For division/percentage calculations
  multiplier?: number; // For multiplication operations
  addend?: number; // For addition operations
  subtrahend?: number; // For subtraction operations  
  fromYear?: number; // For year difference calculations
  dataPath?: string; // For accessing context data in templates
}

export interface ConditionConfig {
  field: string;
  operator: 'equals' | 'eq' | 'notEquals' | 'ne' | 'contains' | 'exists' | 'notExists' | 'greaterThan' | 'gt' | 'lessThan' | 'lt' | 'greaterThanOrEqual' | 'gte' | 'lessThanOrEqual' | 'lte' | 'startsWith' | 'endsWith' | 'matches' | 'in' | 'hasLength' | 'isArray' | 'isObject' | 'isString' | 'isNumber';
  value?: unknown;
}

export type MappingConfig =
  | JsonPathMappingConfig
  | ObjectMappingConfig
  | ArrayMappingConfig
  | TemplateMappingConfig
  | ConditionalMappingConfig
  | PathConfig
  | string
  | Record<string, unknown>;

/**
 * Type guard to check if a value is a traversable object (not null, not array, has string keys)
 */
function isPathTraversableObject(val: unknown): val is PathTraversableObject {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

/**
 * Generic response mapper that applies declarative transformation rules
 * Supports multiple mapping types: jsonPath, object, array, template, conditional
 * 
 * @param data - Source data to transform (typically API response)
 * @param mappingConfig - Mapping configuration specifying how to transform the data
 * @param args - Arguments available for template variables and $args references
 * @param engine - Engine instance for context and utilities
 * @returns Transformed data according to mapping configuration
 * 
 * @example
 * ```typescript
 * // JSONPath mapping
 * applyResponseMapping(
 *   { user: { name: "John" } }, 
 *   { type: "jsonPath", mappings: { "username": { path: "user.name" } } }
 * ) // { username: "John" }
 * 
 * // Template mapping
 * applyResponseMapping(
 *   { name: "Alice", age: 25 },
 *   { type: "template", template: "Name: {{name}}, Age: {{age}}" }
 * ) // "Name: Alice, Age: 25"
 * ```
 */
function applyResponseMapping(
  data: PathTraversableObject,
  mappingConfig: MappingConfig,
  args: PathArguments = {},
  engine: Engine
): ExtractedValue {
  logger.debug(`applyResponseMapping called with: dataType=${typeof data}, data=${JSON.stringify(data)}, mappingConfig=${JSON.stringify(mappingConfig)}, args=${JSON.stringify(args)}`);

  if (!mappingConfig) {
    logger.debug(`No mapping config provided, returning original data`);
    return data;
  }

  // Handle string mappings
  if (typeof mappingConfig === 'string') {
    logger.debug(`String mapping: extracting path ${mappingConfig}`);
    const result = extractByPath(data, mappingConfig);
    logger.debug(`String mapping result: ${JSON.stringify(result)}`);
    return result;
  }

  // Handle object mappings with type property
  if (typeof mappingConfig === 'object' && mappingConfig !== null && 'type' in mappingConfig) {
    logger.debug(`Object mapping with type: ${mappingConfig.type}`);
    switch (mappingConfig.type) {
      case 'jsonPath':
        return applyJsonPathMapping(data, mappingConfig as JsonPathMappingConfig, args);
      case 'object':
        return applyObjectMapping(data, mappingConfig as ObjectMappingConfig, args, engine);
      case 'array':
        return applyArrayMapping(data, mappingConfig as ArrayMappingConfig, args, engine);
      case 'template':
        return applyTemplateMapping(data, mappingConfig as TemplateMappingConfig, args, engine);
      case 'conditional':
        return applyConditionalMapping(data, mappingConfig as ConditionalMappingConfig, args, engine);
    }
  }

  // Handle PathConfig (has path property but not type)
  if (typeof mappingConfig === 'object' && mappingConfig !== null && 'path' in mappingConfig) {
    logger.debug(`PathConfig mapping with path: ${(mappingConfig as PathConfig).path}`);
    const result = extractByPath(data, (mappingConfig as PathConfig).path);
    logger.debug(`PathConfig mapping result: ${JSON.stringify(result)}`);
    return result;
  }

  logger.debug(`No matching mapping type, returning original data`);
  return data;
}

// JSONPath-style field extraction and mapping
/**
 * Apply JSONPath-based field extraction and mapping to transform response data
 * 
 * @param data - Source data object to extract values from
 * @param config - JSONPath mapping configuration with field mappings and transforms
 * @param args - Arguments available for $args.property references and template variables
 * @returns Object with mapped fields according to configuration
 * 
 * @example
 * ```typescript
 * const data = { users: [{ name: "John", age: 30 }] };
 * const config = {
 *   type: "jsonPath",
 *   mappings: {
 *     "user_name": { path: "users[0].name", transform: { type: "toUpperCase" } },
 *     "user_age": { path: "users[0].age", transform: { type: "parseInt" } }
 *   }
 * };
 * applyJsonPathMapping(data, config, {}) // { user_name: "JOHN", user_age: 30 }
 * ```
 */
function applyJsonPathMapping(
  data: PathTraversableObject,
  config: JsonPathMappingConfig,
  args: PathArguments
): Record<string, ExtractedValue> {
  const result: Record<string, unknown> = {};

  logger.debug(`applyJsonPathMapping starting with data: ${JSON.stringify(data)}`);
  logger.debug(`applyJsonPathMapping args: ${JSON.stringify(args)}`);
  logger.debug(`applyJsonPathMapping config: ${JSON.stringify(config)}`);

  for (const [outputField, pathConfig] of Object.entries(config.mappings)) {
    try {
      logger.debug(`Processing field ${outputField} with pathConfig: ${JSON.stringify(pathConfig)}`);

      // Interpolate placeholders in path before extraction
      let path = pathConfig.path;
      let value;

      if (path && typeof path === 'string') {
        logger.debug(`Processing path: ${path}`);

        // Handle $args.property syntax for accessing argument values
        if (path.startsWith('$args.')) {
          const argPath = path.slice(6); // Remove '$args.' prefix
          value = extractByPath(args, argPath);
          logger.debug(`$args path ${path} -> argPath: ${argPath} -> value: ${JSON.stringify(value)}`);
        } else {
          // Replace {placeholder} with actual argument values
          const originalPath = path;
          path = path.replace(/\{([^}]+)\}/g, (match, placeholder) => {
            const replacement = String(args[placeholder] || match);
            logger.debug(`Replacing placeholder {${placeholder}} with: ${replacement}`);
            return replacement;
          });

          if (originalPath !== path) {
            logger.debug(`Path after placeholder replacement: ${originalPath} -> ${path}`);
          }

          value = extractByPath(data, path);
          logger.debug(`Extracted value from data path ${path}: ${JSON.stringify(value)}`);
        }
      } else {
        value = extractByPath(data, path);
        logger.debug(`Extracted value from simple path ${path}: ${JSON.stringify(value)}`);
      }

      // Apply transformations
      if (pathConfig.transform) {
        const originalValue = value;
        value = applyValueTransform(value, pathConfig.transform, args);
        logger.debug(`Applied transform ${pathConfig.transform.type}: ${JSON.stringify(originalValue)} -> ${JSON.stringify(value)}`);
      }

      // Apply fallback if value is null/undefined
      if ((value === null || value === undefined) && pathConfig.fallback !== undefined) {
        const originalValue = value;
        value = typeof pathConfig.fallback === 'string' && pathConfig.fallback.startsWith('$args.')
          ? extractByPath(args, pathConfig.fallback.slice(6))
          : pathConfig.fallback;
        logger.debug(`Applied fallback: ${JSON.stringify(originalValue)} -> ${JSON.stringify(value)}`);
      }

      logger.debug(`Final value for field ${outputField}: ${JSON.stringify(value)}`);
      setByPath(result, outputField, value);
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.warn(`Failed to map field ${outputField}: ${errorMessage}`);
      logger.debug(`Error details for field ${outputField}: ${JSON.stringify(error)}`);
      if (config.strict === false) {
        // Continue with other mappings in non-strict mode
        continue;
      } else {
        throw error;
      }
    }
  }

  logger.debug(`applyJsonPathMapping result: ${JSON.stringify(result)}`);
  return result;
}

// Object structure mapping with nested transformations
function applyObjectMapping(data: unknown, config: ObjectMappingConfig, args: ArgsType, engine: Engine): Record<string, unknown> {
  const result: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(config.mappings)) {
    try {
      if (typeof value === 'string') {
        // Simple field mapping
        result[key] = extractByPath(data as PathTraversableObject, value);
      } else if (typeof value === 'object' && value !== null && 'type' in value) {
        // Nested mapping with type
        result[key] = applyResponseMapping(data as PathTraversableObject, value as MappingConfig, args, engine);
      } else if (typeof value === 'object' && value !== null && 'path' in value) {
        // Object with path and optional transform
        const pathConfig = value as PathConfig;
        let fieldValue = extractByPath(data as PathTraversableObject, pathConfig.path);

        if (pathConfig.transform) {
          fieldValue = applyValueTransform(fieldValue, pathConfig.transform, args);
        }

        if ((fieldValue === null || fieldValue === undefined) && pathConfig.fallback !== undefined) {
          fieldValue = typeof pathConfig.fallback === 'string' && pathConfig.fallback.startsWith('$args.')
            ? extractByPath(args, pathConfig.fallback.slice(6))
            : pathConfig.fallback;
        }

        result[key] = fieldValue;
      } else if (typeof value === 'object' && value !== null) {
        // Static object with potential interpolation
        result[key] = interpolateObject(value, data, args, engine);
      } else {
        // Literal value
        result[key] = value;
      }
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.warn(`Failed to map object field ${key}:`, errorMessage);
      if (config.strict !== false) {
        continue;
      } else {
        throw error;
      }
    }
  }

  return result;
}

// Array transformation and filtering
function applyArrayMapping(data: unknown, config: ArrayMappingConfig, args: ArgsType, engine: Engine): unknown[] {
  const sourceArray = config.source ? extractByPath(data as PathTraversableObject, config.source) : data;
  if (!Array.isArray(sourceArray)) {
    logger.warn(`Array mapping source is not an array:`, sourceArray);
    return config.fallback || [];
  }

  let result = [...sourceArray]; // Create a copy

  // Apply filters
  if (config.filter) {
    result = result.filter(item => {
      try {
        return evaluateCondition(item, config.filter!);
      } catch (error: unknown) {
        const errorMessage = error instanceof Error ? error.message : 'Unknown error';
        logger.warn('Filter evaluation failed:', errorMessage);
        return false;
      }
    });
  }

  // Apply transformations to each item
  if (config.itemMapping) {
    result = result.map((item, index) => {
      try {
        return applyResponseMapping(item, config.itemMapping!, { ...args, index }, engine);
      } catch (error: unknown) {
        const errorMessage = error instanceof Error ? error.message : 'Unknown error';
        logger.warn(`Item mapping failed for index ${index}:`, errorMessage);
        return item; // Return original item on error
      }
    });
  }

  // Apply sorting
  if (config.sort) {
    const { field, order = 'asc' } = config.sort;
    result.sort((a, b) => {
      try {
        const aVal = extractByPath(a, field);
        const bVal = extractByPath(b, field);

        // Convert to comparable values
        const aComp = aVal != null ? String(aVal) : '';
        const bComp = bVal != null ? String(bVal) : '';

        if (aComp < bComp) return order === 'asc' ? -1 : 1;
        if (aComp > bComp) return order === 'asc' ? 1 : -1;
        return 0;
      } catch (error: unknown) {
        const errorMessage = error instanceof Error ? error.message : 'Unknown error';
        logger.warn('Sort comparison failed:', errorMessage);
        return 0;
      }
    });
  }

  // Apply offset
  if (config.offset && typeof config.offset === 'number' && config.offset > 0) {
    result = result.slice(config.offset);
  }

  // Apply limit
  if (config.limit && typeof config.limit === 'number' && config.limit > 0) {
    result = result.slice(0, config.limit);
  }

  return result;
}

// Template-based string interpolation
function applyTemplateMapping(data: unknown, config: TemplateMappingConfig, args: ArgsType, engine: Engine): string {
  let template = config.template;

  // Check if template contains complex Handlebars syntax
  const hasHandlebarsIteration = /\{\{#each\s+[^}]+\}\}/.test(template);

  if (hasHandlebarsIteration) {
    // Use enhanced Handlebars processing for complex templates
    const templateData = config.dataPath ? extractByPath(data as PathTraversableObject, config.dataPath) : data;
    return processHandlebarsTemplate(template, templateData, data);
  }

  // Fallback to simple placeholder replacement for basic templates
  template = template.replace(/\{\{([^}]+)\}\}/g, (match, path) => {
    const value = extractByPath(data as PathTraversableObject, path.trim());
    return value !== null && value !== undefined ? String(value) : '';
  });

  // Replace argument placeholders
  template = template.replace(/\{\$args\.([^}]+)\}/g, (match, path) => {
    const value = extractByPath(args, path.trim());
    return value !== null && value !== undefined ? String(value) : '';
  });

  return template;
}

// Conditional mapping based on data content
function applyConditionalMapping(data: unknown, config: ConditionalMappingConfig, args: ArgsType, engine: Engine): unknown {
  if (!config.conditions || !Array.isArray(config.conditions)) {
    throw new Error('Conditional mapping requires a conditions array');
  }

  for (const condition of config.conditions) {
    try {
      // Handle $args references in conditions
      let conditionResult = false;
      if (condition.if.field && condition.if.field.startsWith('$args.')) {
        const argPath = condition.if.field.slice(6);
        conditionResult = evaluateCondition(args, {
          ...condition.if,
          field: argPath
        });
      } else {
        conditionResult = evaluateCondition(data, condition.if);
      }

      if (conditionResult) {
        return applyResponseMapping(data as PathTraversableObject, condition.then, args, engine);
      }
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.warn('Condition evaluation failed:', errorMessage);
      continue; // Try next condition
    }
  }

  // Default case
  if (config.else) {
    return applyResponseMapping(data as PathTraversableObject, config.else, args, engine);
  }

  return data;
}

// Helper functions for path extraction and manipulation
// === PATH EXTRACTION TYPE DEFINITIONS ===

/**
 * Represents any object that can be traversed by path
 * Object with string keys for safe path traversal
 */
export interface PathTraversableObject {
  [key: string]: unknown;
}

/**
 * Result type for path extraction - can be any value or null if path not found
 */
type ExtractedValue = unknown;

/**
 * JSONPath expression starting with $. or simple dot notation path
 */
type PathExpression = string;

/**
 * Arguments object for template variable replacement in paths
 * Using unknown to maintain compatibility with ArgsType
 */
type PathArguments = Record<string, unknown>;

// === ENHANCED PATH EXTRACTION FUNCTIONS ===

/**
 * Extract value from object using dot notation or JSONPath syntax
 * 
 * @param obj - Object to extract value from (can be nested object, array, or primitive)
 * @param path - Dot notation path (e.g., "user.name") or JSONPath (e.g., "$.users[0].name")
 * @returns Extracted value or null if path not found
 * 
 * @example
 * ```typescript
 * extractByPath({ user: { name: "John" } }, "user.name") // "John"
 * extractByPath({ users: [{ name: "Jane" }] }, "users[0].name") // "Jane"
 * extractByPath({ data: { items: [] } }, "$.data.items[0]") // null (JSONPath syntax)
 * ```
 */
function extractByPath(obj: PathTraversableObject, path: PathExpression): ExtractedValue {
  logger.debug(`extractByPath called with path: ${path}, obj type: ${typeof obj}`);

  if (!path || path === '.') {
    logger.debug(`extractByPath: empty path or dot, returning original object`);
    return obj;
  }
  if (obj === null || obj === undefined) {
    logger.debug(`extractByPath: null/undefined object, returning null`);
    return null;
  }

  // Handle JSONPath syntax (starts with $)
  if (path.startsWith('$.')) {
    logger.debug(`extractByPath: JSONPath syntax detected, delegating to extractByJsonPath`);
    return extractByJsonPath(obj, path);
  }

  const parts = path.split('.');
  let current: unknown = obj;
  logger.debug(`extractByPath: processing path parts: ${JSON.stringify(parts)}`);

  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (current === null || current === undefined) {
      logger.debug(`extractByPath: current is null/undefined at part ${i} (${part}), returning null`);
      return null;
    }

    logger.debug(`extractByPath: processing part ${i}: ${part}, current type: ${typeof current}`);

    // Handle array indices
    if (part.includes('[') && part.includes(']')) {
      const [key, indexPart] = part.split('[');
      const index = parseInt(indexPart.replace(']', ''));

      logger.debug(`extractByPath: array access detected - key: ${key}, index: ${index}`);

      if (key) {
        if (isPathTraversableObject(current)) {
          const next = current[key];
          logger.debug(`extractByPath: accessed key ${key}, result: ${JSON.stringify(next)}`);
          current = next;
        } else {
          logger.debug(`extractByPath: current is not traversable at key ${key}, returning null`);
          return null;
        }
      }

      if (Array.isArray(current) && index >= 0 && index < current.length) {
        current = current[index];
        logger.debug(`extractByPath: accessed array index ${index}, result: ${JSON.stringify(current)}`);
      } else {
        logger.debug(`extractByPath: invalid array access or out of bounds for index ${index}, returning null`);
        return null;
      }
    } else {
      if (isPathTraversableObject(current)) {
        const next = current[part];
        logger.debug(`extractByPath: accessed property ${part}, result: ${JSON.stringify(next)}`);
        current = next;
      } else if (Array.isArray(current) && part === 'length') {
        // Special case: allow accessing 'length' property on arrays
        current = current.length;
        logger.debug(`extractByPath: accessed array length, result: ${current}`);
      } else {
        logger.debug(`extractByPath: current is not traversable at part ${part}, returning null`);
        return null;
      }
    }
  }

  logger.debug(`extractByPath final result: ${JSON.stringify(current)}`);

  // Unwrap user input objects to extract the actual value
  if (current && typeof current === 'object' && '__userInput' in current && '__literal' in current && 'value' in current) {
    logger.debug(`extractByPath: unwrapping user input object, value: ${JSON.stringify((current as any).value)}`);
    return (current as any).value;
  }

  return current;
}

/**
 * JSONPath expression parser for paths like $.nearest_area[0].areaName[0].value
 * 
 * @param obj - Object to traverse using JSONPath syntax
 * @param jsonPath - JSONPath expression starting with $. (e.g., "$.users[0].profile.name")
 * @returns Extracted value or null if path not found or invalid JSONPath
 * 
 * @example
 * ```typescript
 * const data = { users: [{ profile: { name: "Alice" } }] };
 * extractByJsonPath(data, "$.users[0].profile.name") // "Alice"
 * extractByJsonPath(data, "$.users[0].profile.age") // null
 * extractByJsonPath(data, "invalid_path") // null (not JSONPath)
 * ```
 */
function extractByJsonPath(obj: PathTraversableObject, jsonPath: PathExpression): ExtractedValue {
  if (!jsonPath.startsWith('$.')) {
    return null;
  }

  // Remove the $ prefix and split by dots
  const path = jsonPath.slice(2);
  const parts = path.split('.');
  let current: unknown = obj;

  for (const part of parts) {
    if (current === null || current === undefined) {
      return null;
    }

    // Handle array access like name[0]
    if (part.includes('[') && part.includes(']')) {
      const [key, indexPart] = part.split('[');
      const index = parseInt(indexPart.replace(']', ''));

      // First access the key if it exists
      if (key && key !== '') {
        current = (current as PathTraversableObject)[key];
        if (typeof current !== 'object' || current === null) break;
        if (current === null || current === undefined) {
          return null;
        }
      }

      // Then access the array index
      if (Array.isArray(current) && index >= 0 && index < current.length) {
        current = current[index];
      } else {
        return null;
      }
    } else {
      // Simple property access
      current = (current as PathTraversableObject)[part];
      if (typeof current !== 'object' || current === null) break;
    }
  }

  return current;
}

/**
 * Set a value in an object using dot notation path, creating nested objects as needed
 * 
 * @param obj - Target object to set value in (will be mutated)
 * @param path - Dot notation path where to set the value (e.g., "user.profile.name")
 * @param value - Value to set at the specified path
 * 
 * @example
 * ```typescript
 * const obj = {};
 * setByPath(obj, "user.profile.name", "John");
 * // obj is now { user: { profile: { name: "John" } } }
 * 
 * setByPath(obj, "user.profile.age", 30);
 * // obj is now { user: { profile: { name: "John", age: 30 } } }
 * ```
 */
function setByPath(
  obj: Record<string, unknown>,
  path: PathExpression,
  value: ExtractedValue
): void {
  const parts = path.split('.');
  let current: Record<string, unknown> = obj;

  for (let i = 0; i < parts.length - 1; i++) {
    const part = parts[i];
    if (!(part in current)) {
      current[part] = {};
    }
    current = current[part] as Record<string, unknown>;
  }

  current[parts[parts.length - 1]] = value;
}

/**
 * Apply declarative transformations to extracted values
 * 
 * @param value - Value to transform (can be string, number, object, array, etc.)
 * @param transform - Transformation configuration specifying type and parameters
 * @param args - Arguments available for template replacements and calculations
 * @returns Transformed value or original value if transformation fails
 * 
 * @example
 * ```typescript
 * applyValueTransform("hello", { type: "toUpperCase" }) // "HELLO"
 * applyValueTransform("123", { type: "parseInt" }) // 123
 * applyValueTransform("test", { type: "concat", prefix: "pre_", suffix: "_post" }) // "pre_test_post"
 * ```
 */
/**
 * Process Handlebars-style templates with array iteration support
 * Supports: {{field}}, {{#each array}}...{{/each}}, {{@index}}, {{@last}}
 */
function processHandlebarsTemplate(template: string, data: unknown, rootData: unknown): string {
  if (!template || typeof template !== 'string') {
    return String(data || '');
  }

  let result = template;

  // Process {{#each}} blocks first
  const eachRegex = /\{\{#each\s+([^}]+)\}\}(.*?)\{\{\/each\}\}/gs;
  result = result.replace(eachRegex, (match, arrayPath, blockContent) => {
    const arrayData = extractByPath(rootData as Record<string, unknown>, arrayPath.trim());

    if (!Array.isArray(arrayData)) {
      logger.warn(`handlebars each: ${arrayPath} is not an array`);
      return '';
    }

    return arrayData.map((item, index) => {
      let itemResult = blockContent;

      // Replace {{@index}} with current index
      itemResult = itemResult.replace(/\{\{@index\}\}/g, String(index));

      // Replace {{@last}} condition
      itemResult = itemResult.replace(/\{\{#unless\s+@last\}\}(.*?)\{\{\/unless\}\}/gs,
        (_unlessMatch: string, unlessContent: string) => {
          return index < arrayData.length - 1 ? unlessContent : '';
        });

      // Replace field references {{field}} with item properties
      itemResult = itemResult.replace(/\{\{([^#@/][^}]*)\}\}/g, (_fieldMatch: string, fieldName: string) => {
        const fieldValue = typeof item === 'object' && item !== null
          ? (item as Record<string, unknown>)[fieldName.trim()]
          : undefined;
        return fieldValue !== undefined ? String(fieldValue) : '';
      });

      return itemResult;
    }).join('');
  });

  // Process simple {{field}} replacements on remaining template
  result = result.replace(/\{\{([^#@/][^}]*)\}\}/g, (match, fieldName) => {
    const fieldValue = extractByPath(rootData as Record<string, unknown>, fieldName.trim());
    return fieldValue !== undefined ? String(fieldValue) : '';
  });

  return result;
}

function applyValueTransform(
  value: ExtractedValue,
  transform: ValueTransformConfig,
  args: PathArguments
): ExtractedValue {
  if (!transform || typeof transform !== 'object') {
    logger.debug(`applyValueTransform: no transform or invalid transform, returning original value: ${JSON.stringify(value)}`);
    return value;
  }

  logger.debug(`applyValueTransform: transforming value ${JSON.stringify(value)} with transform: ${JSON.stringify(transform)}`);

  try {
    switch (transform.type) {
      case 'parseInt':
        const intVal = parseInt(String(value));
        const intResult = !isNaN(intVal) ? intVal : (transform.fallback !== undefined ? transform.fallback : 0);
        logger.debug(`parseInt transform: ${JSON.stringify(value)} -> ${JSON.stringify(intResult)}`);
        return intResult;

      case 'parseFloat':
        const floatVal = parseFloat(String(value));
        const floatResult = !isNaN(floatVal) ? floatVal : (transform.fallback !== undefined ? transform.fallback : 0.0);
        logger.debug(`parseFloat transform: ${JSON.stringify(value)} -> ${JSON.stringify(floatResult)}`);
        return floatResult;

      case 'toLowerCase':
        const lowerResult = value != null ? String(value).toLowerCase() : '';
        logger.debug(`toLowerCase transform: ${JSON.stringify(value)} -> ${JSON.stringify(lowerResult)}`);
        return lowerResult;

      case 'toUpperCase':
        const upperResult = value != null ? String(value).toUpperCase() : '';
        logger.debug(`toUpperCase transform: ${JSON.stringify(value)} -> ${JSON.stringify(upperResult)}`);
        return upperResult;

      case 'trim':
        const trimResult = value != null ? String(value).trim() : '';
        logger.debug(`trim transform: ${JSON.stringify(value)} -> ${JSON.stringify(trimResult)}`);
        return trimResult;

      case 'replace':
        if (!transform.pattern) {
          logger.debug(`replace transform: no pattern provided, returning original value`);
          return value;
        }
        const replaceResult = String(value).replace(
          new RegExp(transform.pattern, transform.flags || 'g'),
          transform.replacement || ''
        );
        logger.debug(`replace transform: ${JSON.stringify(value)} -> ${JSON.stringify(replaceResult)} (pattern: ${transform.pattern}, replacement: ${transform.replacement})`);
        return replaceResult;

      case 'concat':
        const concatResult = (transform.prefix || '') + String(value) + (transform.suffix || '');
        logger.debug(`concat transform: ${JSON.stringify(value)} -> ${JSON.stringify(concatResult)} (prefix: ${transform.prefix}, suffix: ${transform.suffix})`);
        return concatResult;

      case 'regex':
        if (!transform.pattern) {
          logger.debug(`regex transform: no pattern provided, returning original value`);
          return value;
        }
        const match = String(value).match(new RegExp(transform.pattern));
        const regexResult = match ? (transform.group ? match[transform.group] : match[0]) : (transform.fallback || '');
        logger.debug(`regex transform: ${JSON.stringify(value)} -> ${JSON.stringify(regexResult)} (pattern: ${transform.pattern}, group: ${transform.group})`);
        return regexResult;

      case 'date':
        if (value) {
          const date = new Date(String(value));
          return !isNaN(date.getTime()) ? date.toISOString() : new Date().toISOString();
        }
        return new Date().toISOString();

      case 'default':
        return value !== null && value !== undefined ? value : transform.value;

      case 'conditional':
        // Handle conditional transforms
        if (transform.conditions && Array.isArray(transform.conditions)) {
          for (const condition of transform.conditions) {
            // For value transforms, the field should be checked against the value itself
            let conditionData: Record<string, unknown>;
            if (condition.if.field === '.' || !condition.if.field) {
              conditionData = { ".": value };
            } else {
              // If the field references something else, we need the original data
              // For now, assume it's the current value
              conditionData = { [condition.if.field]: value };
            }

            if (evaluateCondition(conditionData, condition.if)) {
              return condition.then;
            }
          }
          return transform.else || value;
        }

        // Fallback to simple conditional for backward compatibility
        if (transform.condition && evaluateCondition({ value }, transform.condition)) {
          return transform.trueValue !== undefined ? transform.trueValue : value;
        } else {
          return transform.falseValue !== undefined ? transform.falseValue : value;
        }

      case 'substring':
        const str = String(value);
        const start = transform.start || 0;
        const end = transform.end || str.length;
        return str.substring(start, end);

      case 'split':
        if (!transform.delimiter) return value;
        const parts = String(value).split(transform.delimiter);
        return transform.index !== undefined ? parts[transform.index] : parts;

      case 'join':
        if (!Array.isArray(value)) return value;
        return value.join(transform.delimiter || ',');

      case 'abs':
        return Math.abs(Number(value));

      case 'round':
        return Math.round(Number(value));

      case 'floor':
        return Math.floor(Number(value));

      case 'ceil':
        return Math.ceil(Number(value));

      case 'template':
        // Handle template transforms
        if (typeof transform.template === 'string') {
          return transform.template.replace(/\{\{([^}]+)\}\}/g, (match, path) => {
            if (path.trim() === '.') {
              return String(value);
            }
            // Access the property path on the value object
            const propertyPath = path.trim();
            const propertyValue = value && typeof value === 'object' ? (value as Record<string, unknown>)[propertyPath] : undefined;
            return propertyValue !== undefined ? String(propertyValue) : match;
          });
        }
        return value;


      // === GENERIC AGGREGATION FUNCTIONS ===
      case 'sum':
        if (Array.isArray(value)) {
          if (transform.field) {
            // Sum specific field from array of objects
            return value.reduce((sum, item) => {
              const fieldValue = typeof item === 'object' && item !== null ? (item as Record<string, unknown>)[transform.field!] : 0;
              return sum + Number(fieldValue || 0);
            }, 0);
          } else {
            // Sum array of numbers
            return value.reduce((sum, item) => sum + Number(item || 0), 0);
          }
        }
        logger.warn(`sum transform: value is not an array: ${typeof value}`);
        return transform.fallback !== undefined ? transform.fallback : 0;

      case 'average':
        if (Array.isArray(value) && value.length > 0) {
          let total = 0;
          let count = 0;

          if (transform.field) {
            // Average specific field from array of objects
            for (const item of value) {
              if (typeof item === 'object' && item !== null) {
                const fieldValue = (item as Record<string, unknown>)[transform.field];
                if (fieldValue !== null && fieldValue !== undefined) {
                  total += Number(fieldValue);
                  count++;
                }
              }
            }
          } else {
            // Average array of numbers
            for (const item of value) {
              if (item !== null && item !== undefined) {
                total += Number(item);
                count++;
              }
            }
          }

          if (count === 0) {
            return transform.fallback !== undefined ? transform.fallback : 0;
          }

          const avg = total / count;
          return transform.precision !== undefined ? Number(avg.toFixed(transform.precision)) : avg;
        }
        logger.warn(`average transform: value is not a non-empty array: ${typeof value}, length: ${Array.isArray(value) ? value.length : 'N/A'}`);
        return transform.fallback !== undefined ? transform.fallback : 0;

      case 'count':
        if (Array.isArray(value)) {
          if (transform.field) {
            // Count non-null/non-undefined values of specific field
            return value.filter(item => {
              if (typeof item === 'object' && item !== null) {
                const fieldValue = (item as Record<string, unknown>)[transform.field!];
                return fieldValue !== null && fieldValue !== undefined;
              }
              return false;
            }).length;
          } else {
            // Count non-null/non-undefined items
            return value.filter(item => item !== null && item !== undefined).length;
          }
        }
        logger.warn(`count transform: value is not an array: ${typeof value}`);
        return transform.fallback !== undefined ? transform.fallback : 0;

      case 'min':
        if (Array.isArray(value) && value.length > 0) {
          let numbers: number[];

          if (transform.field) {
            // Min of specific field from array of objects
            numbers = value
              .map(item => typeof item === 'object' && item !== null ? Number((item as Record<string, unknown>)[transform.field!]) : NaN)
              .filter(n => !isNaN(n));
          } else {
            // Min of array of numbers
            numbers = value.map(item => Number(item)).filter(n => !isNaN(n));
          }

          return numbers.length > 0 ? Math.min(...numbers) : (transform.fallback !== undefined ? transform.fallback : 0);
        }
        logger.warn(`min transform: value is not a non-empty array: ${typeof value}`);
        return transform.fallback !== undefined ? transform.fallback : 0;

      case 'max':
        if (Array.isArray(value) && value.length > 0) {
          let numbers: number[];

          if (transform.field) {
            // Max of specific field from array of objects
            numbers = value
              .map(item => typeof item === 'object' && item !== null ? Number((item as Record<string, unknown>)[transform.field!]) : NaN)
              .filter(n => !isNaN(n));
          } else {
            // Max of array of numbers
            numbers = value.map(item => Number(item)).filter(n => !isNaN(n));
          }

          return numbers.length > 0 ? Math.max(...numbers) : (transform.fallback !== undefined ? transform.fallback : 0);
        }
        logger.warn(`max transform: value is not a non-empty array: ${typeof value}`);
        return transform.fallback !== undefined ? transform.fallback : 0;

      // === GENERIC MATHEMATICAL OPERATIONS ===
      case 'multiply':
        const multiplyResult = Number(value) * (transform.multiplier || 1);
        return transform.precision !== undefined ? Number(multiplyResult.toFixed(transform.precision)) : multiplyResult;

      case 'divide':
        if (!transform.divisor || transform.divisor === 0) {
          logger.warn(`divide transform: invalid or zero divisor: ${transform.divisor}`);
          return transform.fallback !== undefined ? transform.fallback : 0;
        }
        const divideResult = Number(value) / transform.divisor;
        return transform.precision !== undefined ? Number(divideResult.toFixed(transform.precision)) : divideResult;

      case 'percentage':
        // Calculate percentage: (value / divisor) * 100
        if (!transform.divisor || transform.divisor === 0) {
          logger.warn(`percentage transform: invalid or zero divisor: ${transform.divisor}`);
          return transform.fallback !== undefined ? transform.fallback : 0;
        }
        const percentageResult = (Number(value) / transform.divisor) * 100;
        return transform.precision !== undefined ? Number(percentageResult.toFixed(transform.precision)) : percentageResult;

      // === ADDITIONAL MATHEMATICAL OPERATIONS ===
      case 'add':
        const addResult = Number(value) + (transform.addend || 0);
        return transform.precision !== undefined ? Number(addResult.toFixed(transform.precision)) : addResult;

      case 'subtract':
        const subtractResult = Number(value) - (transform.subtrahend || 0);
        return transform.precision !== undefined ? Number(subtractResult.toFixed(transform.precision)) : subtractResult;

      // === DATE-BASED CALCULATIONS ===
      case 'currentYear':
        return new Date().getFullYear();

      case 'yearDifference':
        // Calculate difference between current year and provided year
        const currentYear = new Date().getFullYear();
        const yearValue = transform.fromYear || Number(value);
        return currentYear - yearValue;

      // === ENHANCED TEMPLATE SYSTEM ===
      case 'handlebars':
        // Enhanced template processing with Handlebars-style iteration
        if (typeof transform.template === 'string' && transform.dataPath) {
          // Get the data from the specified path for template context
          let templateData = value;
          if (typeof value === 'object' && value !== null) {
            templateData = extractByPath(value as Record<string, unknown>, transform.dataPath);
          }

          return processHandlebarsTemplate(transform.template, templateData, value);
        }
        return value;

      default:
        logger.warn(`Unknown transform type: ${transform.type}`);
        return value;
    }
  } catch (error: any) {
    logger.warn(`Transform ${transform.type} failed: ${error.message}`);
    return transform.fallback !== undefined ? transform.fallback : value;
  }
}

function evaluateCondition(data: unknown, condition: ConditionConfig): boolean {
  if (!condition || typeof condition !== 'object') return false;

  const { field, operator, value } = condition;
  logger.debug(`evaluateCondition called with field: ${field}, operator: ${operator}, value: ${value}`);

  try {
    let fieldValue: unknown = undefined;
    if (isPathTraversableObject(data)) {
      fieldValue = extractByPath(data, field);
    }

    switch (operator) {
      case 'equals':
      case 'eq':
        logger.debug(`evaluateCondition: checking equality for field ${field} with value ${value}`);
        return fieldValue === value;

      case 'notEquals':
      case 'ne':
        logger.debug(`evaluateCondition: checking inequality for field ${field} with value ${value}`);
        return fieldValue !== value;

      case 'contains':
        logger.debug(`evaluateCondition: checking containment for field ${field} with value ${value}`);
        return String(fieldValue).includes(String(value));

      case 'exists':
        logger.debug(`evaluateCondition: checking existence for field ${field}`);
        return fieldValue !== null && fieldValue !== undefined;

      case 'notExists':
        logger.debug(`evaluateCondition: checking non-existence for field ${field}`);
        return fieldValue === null || fieldValue === undefined;

      case 'greaterThan':
      case 'gt':
        logger.debug(`evaluateCondition: checking greaterThan for field ${field} with value ${value}`);
        return Number(fieldValue) > Number(value);

      case 'lessThan':
      case 'lt':
        logger.debug(`evaluateCondition: checking lessThan for field ${field} with value ${value}`);
        return Number(fieldValue) < Number(value);

      case 'greaterThanOrEqual':
      case 'gte':
        logger.debug(`evaluateCondition: checking greaterThanOrEqual for field ${field} with value ${value}`);
        return Number(fieldValue) >= Number(value);

      case 'lessThanOrEqual':
      case 'lte':
        logger.debug(`evaluateCondition: checking lessThanOrEqual for field ${field} with value ${value}`);
        return Number(fieldValue) <= Number(value);

      case 'startsWith':
        logger.debug(`evaluateCondition: checking startsWith for field ${field} with value ${value}`);
        return String(fieldValue).startsWith(String(value));

      case 'endsWith':
        logger.debug(`evaluateCondition: checking endsWith for field ${field} with value ${value}`);
        return String(fieldValue).endsWith(String(value));

      case 'matches':
        logger.debug(`evaluateCondition: checking regex match for field ${field} with value ${value}`);
        return new RegExp(String(value)).test(String(fieldValue));

      case 'in':
        logger.debug(`evaluateCondition: checking inclusion for field ${field} with value ${value}`);
        return Array.isArray(value) && value.includes(fieldValue);

      case 'hasLength':
        const length = Array.isArray(fieldValue) ? fieldValue.length : String(fieldValue).length;
        logger.debug(`evaluateCondition: checking length for field ${field} with value ${value}, actual length: ${length}`);
        return length === Number(value);

      case 'isArray':
        logger.debug(`evaluateCondition: checking if field ${field} is an array`);
        return Array.isArray(fieldValue);

      case 'isObject':
        logger.debug(`evaluateCondition: checking if field ${field} is an object`);
        return typeof fieldValue === 'object' && fieldValue !== null && !Array.isArray(fieldValue);

      case 'isString':
        logger.debug(`evaluateCondition: checking if field ${field} is a string`);
        return typeof fieldValue === 'string';

      case 'isNumber':
        return typeof fieldValue === 'number' && !isNaN(fieldValue);

      default:
        logger.warn(`Unknown condition operator: ${operator}`);
        return false;
    }
  } catch (error: any) {
    logger.warn(`Condition evaluation failed:`, error.message);
    return false;
  }
}

function interpolateObject(obj: unknown, data: unknown, args: ArgsType = {}, engine: Engine): unknown {
  if (typeof obj === 'string') {
    // Check if the string is ONLY a single template expression (e.g., '{{cargo}}')
    const singleTemplateMatch = obj.match(/^\{\{([^}]+)\}\}$/);
    if (singleTemplateMatch) {
      // This is a single template expression - return the actual value, not a string conversion
      const path = singleTemplateMatch[1].trim();
      try {
        let value: unknown = undefined;
        if (isPathTraversableObject(data)) {
          value = extractByPath(data, path);
          // Handle user input wrapper objects
          if (isUserInputVariable(value)) {
            value = (value as Record<string, unknown>).value;
          }
        }

        // If not found in data and engine is available, use the new unified resolver
        if ((value === undefined || value === null)) {
          try {
            // Use the new resolveVariablePath function which handles all variable types
            value = resolveVariablePath(path, args, [], engine);
          } catch (error) {
            // Ignore variable resolution errors
          }
        }

        return value !== undefined && value !== null ? value : '';
      } catch (error) {
        return obj; // Keep original on error
      }
    }

    // Handle template strings with multiple expressions or mixed content
    return obj.replace(/\{\{([^}]+)\}\}/g, (match, path) => {
      try {
        let value: unknown = undefined;
        if (isPathTraversableObject(data)) {
          value = extractByPath(data, path.trim());
          // Handle user input wrapper objects
          if (isUserInputVariable(value)) {
            value = (value as Record<string, unknown>).value;
          }
        }

        // If not found in data and engine is available, use the new unified resolver
        if ((value === undefined || value === null)) {
          try {
            // Use the new resolveVariablePath function which handles all variable types
            value = resolveVariablePath(path.trim(), args, [], engine);
          } catch (error) {
            // Ignore variable resolution errors
          }
        }

        return value !== null && value !== undefined ? String(value) : '';
      } catch (error) {
        return match; // Keep original on error
      }
    }).replace(/\{\$args\.([^}]+)\}/g, (match, path) => {
      try {
        const value = extractByPath(args, path.trim());
        return value !== null && value !== undefined ? String(value) : '';
      } catch (error) {
        return match; // Keep original on error
      }
    });
  } else if (Array.isArray(obj)) {
    return obj.map(item => interpolateObject(item, data, args, engine));
  } else if (typeof obj === 'object' && obj !== null) {
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(obj)) {
      // Interpolate the key if it contains template syntax
      let newKey = key;
      if (key.includes('{{')) {
         const interpolatedKey = interpolateObject(key, data, args, engine);
         newKey = String(interpolatedKey);
      }
      // Guard against empty-string keys — typically from templates that
      // resolved to undefined/empty. Persisting such an object to DynamoDB
      // fails with "ValidationException: Empty attribute name".
      if (newKey === '' || newKey.trim() === '') {
         logger.warn(`interpolateObject: skipping empty key (original="${key}")`);
         continue;
      }
      result[newKey] = interpolateObject(value, data, args, engine);
    }
    return result;
  }
  return obj;
}

function makeLogger(level: string = (typeof process !== 'undefined' && process.env?.LOG_LEVEL) || "warn"): Logger {
  const ORDER: Record<string, number> = { debug: 10, info: 20, warn: 30, error: 40 };
  let current = ORDER[level] ?? ORDER.warn;
  const allow = (lvl: string): boolean => ORDER[lvl] >= current;
  return {
    setLevel: (lvl: string) => { current = ORDER[lvl] ?? current; },
    debug: (...a: unknown[]) => { if (allow("debug")) console.debug(...a); },
    info: (...a: unknown[]) => { if (allow("info")) console.info(...a); },
    warn: (...a: unknown[]) => { if (allow("warn")) console.warn(...a); },
    error: (...a: unknown[]) => { if (allow("error")) console.error(...a); },
  };
}

let logger: Logger = makeLogger();

// The answer to a SAY-GET declared `pii`, for the turn that processes it: every engine log line has it replaced by
// ••• (the input is echoed in a dozen trace lines). Set and cleared by updateActivity; one turn runs at a time.
let piiInputs: string[] = [];

function redactPii(arg: unknown): unknown {
  if (!piiInputs.length || typeof arg !== 'string') {
    return arg;
  } else {
    let out = arg;
    for (const secret of piiInputs) {
      out = /^\d+$/.test(secret)
        ? out.replace(new RegExp(`(?<!\\d)${secret}(?!\\d)`, 'g'), '•••')
        : out.split(secret).join('•••');
    }
    return out;
  }
}

function withPiiRedaction(target: Logger): Logger {
  const wrap = (method: 'debug' | 'info' | 'warn' | 'error') => (...a: unknown[]) => (target as any)[method](...a.map(redactPii));
  return { ...target, debug: wrap('debug'), info: wrap('info'), warn: wrap('warn'), error: wrap('error') } as Logger;
}

/** The answer a frame is waiting for is sensitive: some frame of the session awaits a SAY-GET declared `pii`. */
function awaitingPii(stacks: unknown): boolean {
  return Array.isArray(stacks) && stacks.flat().some((f: any) => f && f.pendingVariable && f.pendingVariablePii === true);
}

// Fallback for any remaining console calls (host-agnostic: globalThis works in Node, browser, CF Worker)
if (!(globalThis as Record<string, unknown>).console) {
  (globalThis as Record<string, unknown>).console = {
    log: (...args: unknown[]) => logger.info(args.join(' ')),
    warn: (...args: unknown[]) => logger.warn(args.join(' ')),
    error: (...args: unknown[]) => logger.error(args.join(' ')),
    info: (...args: unknown[]) => logger.info(args.join(' '))
  };
}

// === COMPREHENSIVE AUDIT LOGGING ===
const auditLogger = {
  logFlowStart(flowName: string, input: unknown, userId: string, transactionId: string) {
    const logEntry = {
      event: "flow_started",
      flowName,
      userId,
      transactionId,
      timestamp: new Date().toISOString(),
      input: this.sanitizeForLog(input)
    };
    logger.info(`[AUDIT] ${JSON.stringify(logEntry)}`);
  },

  logToolExecution(toolName: string, args: unknown, result: unknown, duration: number, userId: string, transactionId: string) {
    const logEntry = {
      event: "tool_executed",
      toolName,
      userId,
      transactionId,
      duration,
      timestamp: new Date().toISOString(),
      args: this.sanitizeForLog(args),
      result: this.sanitizeForLog(result),
      success: true
    };
    logger.info(`[AUDIT] ${JSON.stringify(logEntry)}`);
  },

  logToolError(toolName: string, args: unknown, error: Error, duration: number, userId: string, transactionId: string) {
    const logEntry = {
      event: "tool_error",
      toolName,
      userId,
      transactionId,
      duration,
      timestamp: new Date().toISOString(),
      args: this.sanitizeForLog(args),
      error: error.message,
      success: false
    };
    logger.info(`[AUDIT] ${JSON.stringify(logEntry)}`);
  },

  logTransactionComplete(transaction: TransactionData) {
    const logEntry = {
      event: "transaction_completed",
      transactionId: transaction.id,
      flowName: transaction.flowName,
      userId: transaction.userId,
      duration: transaction.completedAt ? transaction.completedAt.getTime() - transaction.createdAt.getTime() : 0,
      stepCount: transaction.steps.length,
      timestamp: new Date().toISOString()
    };
    logger.info(`[AUDIT] ${JSON.stringify(logEntry)}`);
  },

  logTransactionFailed(transaction: TransactionData) {
    const logEntry = {
      event: "transaction_failed",
      transactionId: transaction.id,
      flowName: transaction.flowName,
      userId: transaction.userId,
      reason: transaction.failureReason,
      stepCount: transaction.steps.length,
      timestamp: new Date().toISOString()
    };
    logger.info(`[AUDIT] ${JSON.stringify(logEntry)}`);
  },

  logTransactionRollback(transaction: TransactionData) {
    const logEntry = {
      event: "transaction_rollback",
      transactionId: transaction.id,
      flowName: transaction.flowName,
      userId: transaction.userId,
      timestamp: new Date().toISOString()
    };
    logger.info(`[AUDIT] ${JSON.stringify(logEntry)}`);
  },

  logFlowExit(flowName: string, userId: string, transactionId: string, reason: string) {
    const logEntry = {
      event: "flow_exit",
      flowName,
      userId,
      transactionId,
      reason,
      timestamp: new Date().toISOString()
    };
    logger.info(`[AUDIT] ${JSON.stringify(logEntry)}`);
  },

  sanitizeForLog(data: unknown): unknown {
    if (typeof data === 'object' && data !== null) {
      const sanitized = { ...(data as Record<string, unknown>) };
      // Remove sensitive fields for logging
      const sensitiveFields = ['password', 'token', 'signature', 'key', 'secret'];
      sensitiveFields.forEach(field => {
        if (field in sanitized) {
          sanitized[field] = '[REDACTED]';
        }
      });
      return sanitized;
    }
    return data;
  }
};

// === RATE LIMITING ===
const rateLimiter = new Map<string, number[]>();

function checkRateLimit(engine: Engine, userId: string, toolId: string) {
  try {
    const toolsRegistry = engine.toolsRegistry;
    const tool = toolsRegistry?.find((t: ToolDefinition) => t.id === toolId);

    if (!tool?.security?.rateLimit) return; // No rate limit configured

    const { requests, window } = tool.security.rateLimit;
    const key = `${userId}:${toolId}`;
    const now = Date.now();

    if (!rateLimiter.has(key)) {
      rateLimiter.set(key, []);
    }

    const attempts = rateLimiter.get(key)!.filter(time => now - time < window);

    if (attempts.length >= requests) {
      throw new Error(`Rate limit exceeded for ${tool.name}. Max ${requests} requests per ${window / 1000} seconds.`);
    }

    attempts.push(now);
    rateLimiter.set(key, attempts);
  } catch (error: any) {
    logger.info(`Rate limiting error: ${error.message}`);
    logger.info(error.stack);
    throw error; // Re-throw to propagate error
  }
}

// === INPUT VALIDATION & SANITIZATION ===

/**
 * AI-powered voice input cleanup for natural speech processing
 * Cleans up voice input by removing filler words and normalizing responses based on context
 * @param input - Raw voice input from user
 * @param questionContext - The question or prompt that was asked to provide context
 * @param engine - Engine instance for AI callback access
 * @returns Promise<string> - Cleaned up input suitable for processing
 */
/** The digit range a SAY-GET step declares (`digits: { min, max }`), or null when it declares none. */
function expectedDigits(digits: unknown): { min: number; max: number } | null {
  const d = digits as { min?: unknown; max?: unknown } | null | undefined;
  const min = Number(d?.min), max = Number(d?.max);
  if (Number.isInteger(min) && Number.isInteger(max) && min >= 1 && max >= min) {
    return { min, max };
  } else {
    return null;
  }
}

async function cleanVoiceInput(input: string, questionContext: string, engine: Engine): Promise<string> {
  if (!engine.aiCallback) {
    logger.warn('AI callback not available for voice input cleanup, using raw input');
    return input.trim();
  }

  try {
    const systemInstruction = `You are a voice input cleaner for a conversational AI system. Your job is to clean up natural speech input by:

1. Removing filler words (um, uh, hmm, etc.)
2. Extracting the core intent from casual speech
3. Normalizing responses to expected formats
4. Preserving the original meaning while making it suitable for system processing

Rules:
- NEVER return an email address or phone number that appears in the question. When the question repeats one back — e.g. "I could not verify the email pinkas@example.com. Would you like to try again?" — the user's answer is a CORRECTION of it. A near-miss like "rpinkas@..." against a quoted "pinkas@..." is deliberate, not a mis-hearing. Return what the user said.
- If the user clearly means "yes" (yes, yeah, yep, sure, okay, alright, umm yes, etc.) return "yes"
- If the user clearly means "no" (no, nope, nah, not really, etc.) return "no"
- For numbers: Extract only the digits (e.g., "umm, it's 123456" → "123456"). Pay special attention to possible duplication if the user repeats themselves for clarification (e.g., "it's 123456, 123, 456" should be normalized to "123456").
- For emails: This is one of the most challenging cases. If the user says something like "my email is john dot doe at example dot com," convert it to "john.doe@example.com." Users may also say "at gmail," "GM," "hotmail," or "hot mail." In these cases, convert the domain to the correct format (e.g., @gmail.com, @hotmail.com, etc.). By excelling at email normalization, you can truly save callers from intense frustration.
- For phone numbers: Extract only the number digits. Pay close attention to potential duplication if the user repeats digits for clarification (e.g., "it's 8, 1, 8, 5, 5, 5, 1, 2, 3, 4, 818, 555, 1234" should be normalized to "8185551234").
- For names, extract just the name parts
- If unclear or ambiguous, return the input with just filler words removed
- Always preserve the core semantic meaning
- Keep responses concise and direct

Return ONLY the cleaned input, no explanations.`;

    const userMessage = `Question asked: "${questionContext}"
User's voice response: "${input}"

Clean this voice input:`;

    const cleanedInput = await fetchAiResponse(
      systemInstruction,
      userMessage,
      engine.aiCallback,
      engine.aiTimeOut || 2000
    );

    if (cleanedInput && cleanedInput.trim()) {
      logger.info(`Voice input cleaned: "${input}" → "${cleanedInput.trim()}"`);
      return cleanedInput.trim();
    } else {
      logger.warn('AI returned empty response for voice cleanup, using original input');
      return input.trim();
    }

  } catch (error: any) {
    logger.warn(`Voice input cleanup failed: ${error.message}, using original input`);
    return input.trim();
  }
}

function sanitizeInput(input: unknown): unknown {
  if (typeof input !== 'string') return input;
  // Simple trim - no HTML encoding since user input is treated as literal data
  return input.trim();
}

// Compiled `returns` validators, per tool definition object; `false` records a schema that did not
// compile, so it is reported once rather than on every call.
const returnsValidators = new WeakMap<object, any>();

/**
 * Opt-in diagnostic: check a tool result against the tool's `returns` schema. Never throws and never
 * touches the result — a host that has not set `engine.validateToolReturns` gets no work done here
 * at all, so behaviour without the opt-in is exactly what it was before `returns` existed.
 */
function checkToolReturns(engine: Engine, tool: ToolDefinition, result: unknown): void {
  if (!engine.validateToolReturns || !tool?.returns || !ajv) return;
  try {
    let validate = returnsValidators.get(tool);
    if (validate === undefined) {
      try {
        validate = ajv.compile(tool.returns);
      } catch (e: any) {
        validate = false;
        logger.warn(`Tool ${tool.id}: its returns schema does not compile (${e.message}); results are not checked`);
      }
      returnsValidators.set(tool, validate);
    }
    if (validate && !validate(result)) {
      const detail = (validate.errors || []).map((e: any) => `${e.instancePath || '(root)'} ${e.message}`).join('; ');
      logger.warn(`Tool ${tool.id}: result does not match its returns schema — ${detail}`);
    }
  } catch (e: any) {
    logger.warn(`Tool ${tool.id}: returns check failed (${e.message}); result delivered unchanged`);
  }
}

/**
 * Opt-in diagnostic: a tool that RETURNED a failure (`success: false`, or a non-zero `error`) is not an
 * exception, so nothing else reports it — an HTTP tool that accepts a 4xx as an answer (`acceptStatus`)
 * hands the flow a failure the host never sees. With `engine.logToolFailures` one warning names the tool
 * and the failure's own words. Digit runs of 4 or more are masked, so an account, phone or card number
 * in a message is never logged. Never throws and never touches the result.
 */
function reportToolFailure(engine: Engine, tool: ToolDefinition, result: unknown): void {
  if (!engine.logToolFailures || !result || typeof result !== 'object' || Array.isArray(result)) return;
  try {
    const r = result as Record<string, unknown>;
    const err = r.error;
    const failed = r.success === false || (err !== undefined && err !== null && err !== 0 && err !== '0' && err !== false && err !== '');
    if (!failed) return;
    const code = r.code ?? r.error_code ?? (typeof err === 'object' ? '' : err);
    // The first field that holds words: a tool's response mapping fills an absent field with '' (a fallback),
    // which must not hide the message in a later one (a tenant's `info` behind an empty `error_message`).
    const raw = [r.error_message, r.message, r.error_reason, r.info, typeof err === 'string' ? err : '']
      .find((v) => v !== undefined && v !== null && String(v).trim() !== '');
    const text = String(raw ?? '').replace(/\d{4,}/g, '<n>').replace(/\s+/g, ' ').trim().slice(0, 240);
    logger.warn(`Tool ${tool.id} answered a failure${code !== '' && code !== undefined && code !== null ? ` (${String(code).replace(/\d{4,}/g, '<n>')})` : ''}: ${text || 'no message'}`);
  } catch (e: any) {
    logger.warn(`Tool ${tool.id}: failure report failed (${e.message}); result delivered unchanged`);
  }
}

// Flat parameter maps and object schemas describe named argument bags. Explicitly non-object
// schemas retain their existing typed values, including a declared nullable root.
function usesToolArgumentBag(schema: any): boolean {
  const type = schema?.type;
  if (typeof type === 'string') return type === 'object';
  if (Array.isArray(type)) return type.every((name: unknown) => name === 'object');
  if (schema === undefined || schema === null) return true;
  if (typeof schema !== 'object') return false;
  // A typeless JSON Schema can admit primitive/array/null roots. Only a clear flat field
  // map has the named-bag contract; do not infer it from a schema's missing `type`.
  const objectKeywords = ['properties', 'patternProperties', 'additionalProperties', 'propertyNames',
    'items', 'additionalItems', 'contains', 'unevaluatedProperties', 'unevaluatedItems',
    'allOf', 'anyOf', 'oneOf', 'not', 'if', 'then', 'else', 'enum', 'const', 'contentSchema'];
  if (Object.keys(schema).some((key) => key.startsWith('$') || objectKeywords.includes(key))) return false;
  return Object.values(schema).every((field) => field !== null && typeof field === 'object' && !Array.isArray(field));
}

function validateToolArgs(tool: ToolDefinition, supplied: unknown): Record<string, unknown> {
  const declared: any = tool.parameters || tool.schema;
  let args: any = supplied;
  const objectBranch = Array.isArray(declared?.type) && declared.type.includes('object') &&
    supplied !== null && typeof supplied === 'object' && !Array.isArray(supplied);
  if (usesToolArgumentBag(declared) || objectBranch) {
    // A null/absent previous tool result supplies no named arguments. Never pass that value to
    // a positional adapter, or mutate a previous result while filling this tool's defaults.
    if (supplied !== null && supplied !== undefined && (typeof supplied !== 'object' || Array.isArray(supplied))) {
      throw new Error('Tool arguments must be an object');
    }
    if (supplied === null || supplied === undefined) {
      args = {};
      const properties = declared?.properties || (declared && !declared.type ? declared : {});
      for (const [key, property] of Object.entries(properties) as [string, any][]) {
        if (property && typeof property === 'object' && property.default !== undefined) {
          // Only a newly normalized absent bag receives defaults. Preserve supplied objects
          // and their existing adapter/payload semantics; each new default owns its JSON copy.
          args[key] = JSON.parse(JSON.stringify(property.default));
        }
      }
    }
  }
  if (!tool.parameters) return args; // Preserve the existing schema validation policy.
  if (!ajv) return args; // ajv not available — skip validation

  const validate = ajv.compile(tool.parameters);
  const valid = validate(args);

  if (!valid) {
    const errors = (validate.errors || []).map((err: any) =>
      `${err.instancePath || 'root'} ${err.message}`
    ).join(', ');
    logger.info(`Tool argument validation failed for ${tool.name}: ${errors}`);
    logger.info(`Stack trace: ${new Error().stack}`);
    throw new Error(`Tool argument validation failed: ${errors}`);
  }

  return args;
}

// === ENHANCED CONTEXT STACK MANAGEMENT ===

/**
 * Add an entry to the context stack with role information
 */
function addToContextStack(
  contextStack: ContextEntry[],
  role: 'user' | 'assistant' | 'system' | 'tool',
  content: string | Record<string, unknown> | unknown,
  stepId?: string,
  toolName?: string,
  metadata?: Record<string, unknown>
): void {
  contextStack.push({
    role,
    content,
    timestamp: Date.now(),
    stepId,
    toolName,
    metadata
  });
}

/**
 * Flatten context stack for AI processing with role-aware formatting
 */
function flattenContextStack(contextStack: ContextEntry[], includeRoles: boolean = true): string {
  if (!contextStack || contextStack.length === 0) {
    return 'No previous context available';
  }

  return contextStack.map(entry => {
    let formattedContent: string;

    // Handle different content types
    if (typeof entry.content === 'object') {
      formattedContent = JSON.stringify(entry.content, null, 2);
    } else {
      formattedContent = String(entry.content);
    }

    // Add role prefix if requested
    if (includeRoles) {
      const rolePrefix = getRolePrefix(entry.role, entry.toolName);
      return `${rolePrefix}: ${formattedContent}`;
    } else {
      return formattedContent;
    }
  }).join('\n\n');
}

/**
 * Flatten lastChatTurn for AI processing with role-aware formatting
 */
function flattenLastChatTurn(lastChatTurn: { user?: ContextEntry; assistant?: ContextEntry }, includeRoles: boolean = true): string {
  const entries: ContextEntry[] = [];

  // Add user entry if present
  if (lastChatTurn.user) {
    entries.push(lastChatTurn.user);
  }

  // Add assistant entry if present
  if (lastChatTurn.assistant) {
    entries.push(lastChatTurn.assistant);
  }

  if (entries.length === 0) {
    return 'No chat context available';
  }

  // Reuse the existing formatting logic
  return flattenContextStack(entries, includeRoles);
}

/**
 * Get appropriate prefix for different roles
 */
function getRolePrefix(role: string, toolName?: string): string {
  switch (role) {
    case 'user':
      return 'User';
    case 'assistant':
      return 'Assistant';
    case 'system':
      return 'System';
    case 'tool':
      return toolName ? `Tool(${toolName})` : 'Tool';
    default:
      return role;
  }
}

/**
 * Filter context stack by role for specific use cases
 */
function filterContextByRole(contextStack: ContextEntry[], roles: string[]): ContextEntry[] {
  return contextStack.filter(entry => roles.includes(entry.role));
}

/**
 * Get recent context entries (last N entries)
 */
function getRecentContext(contextStack: ContextEntry[], count: number): ContextEntry[] {
  return contextStack.slice(-count);
}

/**
 * Debug utility: Get a human-readable summary of the context stack
 */
function getContextSummary(contextStack: ContextEntry[]): string {
  if (!contextStack || contextStack.length === 0) {
    return 'Context Stack: Empty';
  }

  const summary = contextStack.map((entry, index) => {
    const timestamp = new Date(entry.timestamp).toISOString().slice(11, 19); // HH:MM:SS
    const contentPreview = typeof entry.content === 'string'
      ? entry.content.substring(0, 50) + (entry.content.length > 50 ? '...' : '')
      : '[object]';

    const toolInfo = entry.toolName ? ` (${entry.toolName})` : '';
    const stepInfo = entry.stepId ? ` [${entry.stepId}]` : '';

    return `${index + 1}. ${timestamp} ${entry.role}${toolInfo}${stepInfo}: ${contentPreview}`;
  }).join('\n');

  return `Context Stack (${contextStack.length} entries):\n${summary}`;
}

/**
 * Export context stack as conversation history for AI prompts
 */
function exportConversationHistory(contextStack: ContextEntry[], format: 'openai' | 'anthropic' | 'simple' = 'simple'): unknown[] | string {
  if (!contextStack || contextStack.length === 0) {
    return [];
  }

  switch (format) {
    case 'openai':
      return contextStack.map(entry => ({
        role: entry.role === 'assistant' ? 'assistant' : 'user',
        content: typeof entry.content === 'string' ? entry.content : JSON.stringify(entry.content)
      }));

    case 'anthropic':
      return contextStack.map(entry => ({
        role: entry.role === 'assistant' ? 'assistant' : 'user',
        content: typeof entry.content === 'string' ? entry.content : JSON.stringify(entry.content)
      }));

    case 'simple':
    default:
      return flattenContextStack(contextStack, true);
  }
}

// === STACK-OF-STACKS FLOW MANAGEMENT ===
// Simple implementation: maintains multiple flow stacks for proper interruption/resumption
// Stored in engine.flowStacks for proper context isolation

function initializeFlowStacks(engine: Engine) {
  try {
    // Use the engine method directly since Engine is now an alias for WorkflowEngine
    engine.initializeFlowStacks();
    engine.getAndClearAccumulatedMessages();
  } catch (error: any) {
    logger.error("Failed to initialize flow stacks:", error.message);
    logger.error(error.stack);
    throw error; // Re-throw to ensure proper error handling
  }
}

function getCurrentStack(engine: Engine): FlowFrame[] {
  return engine.flowStacks[engine.flowStacks.length - 1] as FlowFrame[];
}

// Deepest journey in a production tenant's flow suites: 16 frames. One flow re-entering itself adds about 9.
const MAX_FLOW_STACK = 32;
const WARN_FLOW_STACK = 24;

function pushToCurrentStack(engine: Engine, flowFrame: FlowFrame) {
  const stack = getCurrentStack(engine);
  stack.push(flowFrame);
  if (stack.length === WARN_FLOW_STACK + 1) {
    logger.warn(`Flow stack passed ${WARN_FLOW_STACK} frames: ${stack.map((frame) => frame.flowId).join('>')}`);
  } else {
    // within the expected depth, or already warned on the way down
  }
}

function popFromCurrentStack(engine: Engine): FlowFrame {
  const result = getCurrentStack(engine).pop();
  if (!result) {
    throw new Error('Cannot pop from empty stack');
  }
  return result;
}

function createNewStack(engine: Engine): number {
  // Create new stack and switch to it
  engine.flowStacks.push([]);
  return engine.flowStacks.length - 1;
}

function switchToPreviousStack(engine: Engine) {
  try {
    // Remove current empty stack and switch to previous
    if (engine.flowStacks.length > 1) {
      engine.flowStacks.pop();
      logger.info(`Switched back to previous stack, now have ${engine.flowStacks.length} stacks`);
    } else {
      logger.error("Attempted to switch to previous stack, but only one stack exists");
      throw new Error("Cannot switch to previous stack - only one stack exists");
    }
  } catch (error: any) {
    logger.error("Error switching to previous stack:", error.message);
    logger.error(error.stack);
    throw error;
  }
}

// Mutable execution data must belong to its activation, never the registered template.
// Plain programmatic definitions may contain callbacks; preserve those references while
// cloning their surrounding data rather than rejecting them with structuredClone.
function cloneFlowValue<T>(value: T, seen = new WeakMap<object, any>()): T {
  if (value === null || typeof value !== 'object') return value;
  if (seen.has(value)) return seen.get(value);
  const prototype = Object.getPrototypeOf(value);
  if (!Array.isArray(value) && prototype !== Object.prototype && prototype !== null) {
    return structuredClone(value);
  }
  const copy: any = Array.isArray(value) ? new Array(value.length) : Object.create(prototype);
  seen.set(value, copy);
  for (const key of Object.keys(value)) {
    Object.defineProperty(copy, key, {
      value: cloneFlowValue((value as any)[key], seen),
      enumerable: true, writable: true, configurable: true
    });
  }
  return copy;
}

function getInitialVariables(engine: Engine, flowDefinition?: FlowDefinition, inheritedVariables?: Record<string, unknown>): Record<string, unknown> {
  let variables: Record<string, unknown>;

  if (inheritedVariables) {
    // For sub-flows: Use the SAME REFERENCE as parent (don't spread/copy)
    variables = inheritedVariables;

    // Merge flow definition variables IN-PLACE on the shared reference
    if (flowDefinition?.variables) {
      for (const [varName, varDef] of Object.entries(flowDefinition.variables)) {
        if (varDef.value !== undefined) {
          variables[varName] = cloneFlowValue(varDef.value); // Fresh defaults; the caller's variable container stays shared
        }
      }
    }
  } else {
    // For root flows: Create new variables object from globals + flow definition
    variables = engine.globalVariables ? { ...engine.globalVariables } : {};

    // Merge in flow-defined variables with their initial values
    if (flowDefinition?.variables) {
      for (const [varName, varDef] of Object.entries(flowDefinition.variables)) {
        if (varDef.value !== undefined) {
          variables[varName] = cloneFlowValue(varDef.value);
        }
      }
    }
  }

  return variables;
}

function getCurrentStackLength(engine: Engine): number {
  return getCurrentStack(engine).length;
}

function getCurrentFlowFrame(engine: Engine): FlowFrame {
  if (getCurrentStackLength(engine) === 0) {
    throw new Error("No flow frames available in the current stack");
  }

  // Return the last frame in the current stack
  const currentFlowFrame = getCurrentStack(engine)[getCurrentStackLength(engine) - 1];

  if (!currentFlowFrame) {
    throw new Error("Current flow frame is undefined");
  }

  return currentFlowFrame;
}

async function detectLanguage(input: string, engine: Engine): Promise<string> {
  // Use fetchAiTask() to detect language from input
  const task = `Detect the language of the following text and respond with ONLY the ISO 639-1 two-letter language code (e.g., en, es, fr, de, pt, zh, ja, ko, ar, hi). If unsure, respond with unknown.`;
  const rules = `Respond with ONLY a two-letter ISO 639-1 language code or unknown. No XML tags, no quotes, no punctuation, no explanation — just the code.`;

  try {
    const rawResponse = await fetchAiTask(task, rules, '', input, undefined, undefined, engine.aiCallback, engine.aiTimeOut);

    // Strip XML/HTML tags, quotes, whitespace — models may mirror the XML prompt structure
    let language = String(rawResponse || '')
      .replace(/<[^>]+>/g, '')  // strip XML/HTML tags
      .replace(/['"`]/g, '')    // strip quotes and backticks
      .trim()
      .toLowerCase();

    // Extract a two-letter ISO 639-1 code if buried in longer text (e.g., "Language: es")
    // Use last match — the actual answer tends to appear at the end of explanatory text
    if (language.length !== 2) {
      const matches = [...language.matchAll(/\b([a-z]{2})\b/g)];
      language = matches.length ? matches[matches.length - 1][1] : language;
    }

    if (!language || language === 'unknown' || language.length !== 2) {
      logger.warn(`detectLanguage: could not extract valid language code from AI response: "${String(rawResponse).substring(0, 100)}"`);
      return '';
    }

    logger.info(`detectLanguage: detected "${language}" from input: "${input.substring(0, 50)}"`);
    return language;
  } catch (error: unknown) {
    // Absorbed (no language detected), so warn — and the only line, since fetchAiTask logs at debug.
    logger.warn("Error detecting language:", error instanceof Error ? error.message : String(error));
    return '';
  }
}

// === FLOW EXECUTION ENGINE WITH ENHANCED ERROR HANDLING ===
async function isFlowActivated(input: string, engine: Engine, userId: string = 'anonymous', detected?: any) {
  // detected: this turn's intent decision, already made by a contextual DISPATCH (onNoIntent: 'stay'); never asked twice
  const result = detected !== undefined ? detected : await detectFlowWithParameters(input, engine);

  if (result && result.flow) {
    const flow = result.flow;
    const parameters = result.parameters;

    // Check if language detection is needed (no session language set)
    const sessionLanguage = engine.getSessionLanguage();
    if (!sessionLanguage) {
      // Determine the language from the input using AI
      const detectedLanguage = await detectLanguage(input, engine);
      logger.debug(`Detected language: ${detectedLanguage}`);
      // Set language in session context
      engine.setSessionLanguage(detectedLanguage);
      engine.language = detectedLanguage; // Also set in engine for immediate use
    } else {
      logger.debug(`Using session language: ${sessionLanguage}`);
    }

    const transaction = TransactionManager.create(flow.name, 'user-input', userId);

    // Prepare tentative flow_init message that will be replaced by SAY-GET guidance if present
    const tentativeFlowInit = getSystemMessage(engine, 'flow_init', {
      flowName: flow.name,
      flowPrompt: getFlowPrompt(engine, flow.name)
    });
    // Add to global accumulated messages and set flag for SAY-GET to drop it
    engine.addAccumulatedMessage!(tentativeFlowInit);
    engine.setTentativeFlowInit(true);
    logger.info(`Added tentative flow_init message: ${tentativeFlowInit}`);
    logger.debug(`Current accumulated messages: ${JSON.stringify(engine.globalAccumulatedMessages)}`);

    const variables = getInitialVariables(engine, flow);
    if (parameters) {
      logger.info(`Injecting extracted parameters into flow variables: ${JSON.stringify(parameters)}`);
      Object.assign(variables, parameters);
      // Which values a model extracted from the caller's words (not a host start): a form takes an amount among them only
      // where the caller said it (formInitialReadings; owner 2026-11-18).
      if (result.hostStart !== true) variables.__extracted_arguments = Object.keys(parameters); else { /* the host's own values */ }
    } else {
      // no parameters
    }

    const flowFrame: FlowFrame = {
      flowName: flow.name,
      flowId: flow.id,
      flowVersion: flow.version,
      safetyRevision: flow.safetyRevision,
      flowStepsStack: cloneFlowValue(flow.steps).reverse(),
      contextStack: [{ role: 'user', content: sanitizeInput(input), timestamp: Date.now() }], // Keep activation input in context for reference
      inputStack: [], // Start empty - only SAY-GET responses go here
      variables, // Start with global variables + flow definition variables + extracted parameters
      transaction,
      userId,
      startTime: Date.now()
    };

    pushToCurrentStack(engine, flowFrame);
    auditLogger.logFlowStart(flow.name, input, userId, transaction.id);

    return flow;
  }

  return null;
}

function stampStepRecovery(step: any, currentFlowFrame: FlowFrame, engine: Engine): void {
  if (step.recovery !== undefined) {
    const resolved = Object.fromEntries(Object.entries(step.recovery).map(([key,value]) => [key,typeof value === 'string' && value.includes('{{') ? interpolateMessage(value,currentFlowFrame.contextStack,currentFlowFrame.variables,engine).trim() : value]));
    if(resolved.form===''&&resolved.flow===''){delete resolved.form;delete resolved.flow;}
    engine.stampFlowRecovery(validateFlowRecovery(resolved));
  }
}

/** Intrinsic admission marker for generators and hosts. Absent safetyRevision retains legacy behavior. */
export {continuationSafetyProtocol} from './forms/continuation-safety.js';

/** Retire obsolete serialized steps, never rebase/restart or feed the old answer into a new action. */
function retireUnsafeContinuation(engine: Engine, extraStacks: FlowFrame[][] = []): string | null {
  const session = engine.getSessionContext();
  const frames = [...(engine.flowStacks || []), ...extraStacks].flat().filter(Boolean);
  const previousRevisions = session.continuationSafetyRevisions || {};
  const staleForm = (Object.values(engine.cargo?.forms || {}) as any[]).find(state => {
    const definition = engine.flowsMenu?.find(flow => flow.id === state.definition);
    const previous = previousRevisions[state.definition], current = definition?.safetyRevision;
    return (previous !== undefined || current !== undefined) && previous !== current;
  });
  const mismatch = frames.find(frame => {
    const current = engine.flowsMenu?.find(flow => flow.id === frame.flowId);
    return current?.safetyRevision !== undefined
      ? current.safetyRevision !== frame.safetyRevision
      : frame.safetyRevision !== undefined;
  }) || (staleForm ? {flowId:staleForm.definition,flowName:staleForm.definition} : undefined);
  const held = session.continuationSafetyHold;
  if (!mismatch && !held) {
    session.continuationSafetyRevisions = Object.fromEntries((engine.flowsMenu || []).filter(flow => flow.safetyRevision !== undefined).map(flow => [flow.id,flow.safetyRevision!]));
    return null;
  }
  // Retiring tasks must destroy stale accepted confirmations, but keep every unknown effect intact.
  // No root outcome may hide a descendant's attempted action.
  const cargo: any = engine.cargo || {};
  const forms: Record<string, any> = cargo.forms || {};
  const belongs = (state: any, id: string): boolean => {
    const seen = new Set();
    while (state && !seen.has(state.id)) { if (state.id === id) return true; seen.add(state.id); state = forms[state.parent]; }
    return false;
  };
  let unknown = !!engine.cargo?.chargeUnknownAt || Object.keys(engine.cargo?.paymentHolds || {}).length > 0
    || Object.values(engine.cargo?.actionJournal || {}).some((record: any) => ['attempted','unknown'].includes(record.status));
  for (const root of Object.values(forms) as any[]) {
    if (root.parent && forms[root.parent]) continue;
    const pending = (Object.values(forms) as any[]).filter(state => belongs(state, root.id))
      .some(state => Object.values(state.actions || {}).some((record: any) => ['attempted','unknown'].includes(record.status)));
    if (pending) {
      unknown = true;
      for (const state of (Object.values(forms) as any[]).filter(state => belongs(state, root.id))) {
        state.confirmation = null;
        state.continuationRetired = true;
        if (cargo.formTasks?.[state.definition] === state.id) delete cargo.formTasks[state.definition];
        if (cargo.formConfirm) delete cargo.formConfirm[state.id];
        for (const proposal of Object.values(state.inputProposals || {}) as any[]) delete proposal.approval;
        delete state.proposalPrompt;
      }
      continue;
    }
    closeFormInstance(engine.cargo, root.id, false);
  }
  if (unknown || held) session.continuationSafetyHold = held || {reason:'obsolete_continuation_action_unknown',flowId:mismatch?.flowId};
  engine.hostStart = null;
  engine.pendingDispatchFrom = null;
  delete session.lastTurnDispatch;
  delete session.lastFlowRecovery;
  engine.resetFlowState(); // cargo, journals, payment holds and unknown FORM records are deliberately preserved.
  engine.stampFlowOutcome({flowName:mismatch?.flowName || held?.flowId || '',outcome:'unresolved',reason:unknown || held?'obsolete_continuation_action_unknown':'obsolete_continuation',endedBy:'completion'});
  const es = engine.getSessionLanguage() === 'es';
  const message = es
    ? 'La solicitud anterior cambió y no puedo continuarla de forma segura. No he repetido ninguna acción ni he procesado su último mensaje.'
    : 'The earlier request changed and I cannot safely continue it. I have not repeated any action or processed your latest message.';
  if (!unknown && !held) return message + (es ? ' Por favor, vuelva a indicar su solicitud.' : ' Please state your request again.');
  const contact = engine.cargo?.contact_info;
  return message + (es ? ' Comuníquese con atención al cliente fuera de esta conversación para revisar la acción pendiente.' : ' Please contact customer support outside this conversation to review the pending action.')
    + (typeof contact === 'string' && contact.trim() ? ' ' + contact.trim() : '');
}

async function playFlowFrame(engine: Engine): Promise<string | null> {
  const retired = retireUnsafeContinuation(engine);
  if (retired) return retired;
  // Enhanced recursion protection using natural stack depth
  const stackDepth = getCurrentStackLength(engine);
  if (stackDepth > MAX_FLOW_STACK) {
    const error = new Error("Maximum recursion depth reached in playFlowFrame");
    logger.error("ERROR!", error.message);

    // Log the error and clean up
    if (getCurrentStackLength(engine) > 0) {
      const currentFlowFrame = getCurrentFlowFrame(engine);
      auditLogger.logFlowExit(currentFlowFrame.flowName, currentFlowFrame.userId, currentFlowFrame.transaction.id, 'max_recursion_depth');

      // Do we need this?
      //currentFlowFrame.contextStack.push(error.message);

      TransactionManager.fail(currentFlowFrame.transaction, "Max recursion depth exceeded");
    }

    throw error;
  }

  if (getCurrentStackLength(engine) === 0) {
    const error = new Error("No flow frames to play");
    logger.error("ERROR!", error.message);
    throw error;
  }

  // Continue processing until we hit a SAY step or complete all flows
  while (getCurrentStackLength(engine) > 0) {
    const currentFlowFrame = getCurrentFlowFrame(engine);
    logger.info(`[${currentFlowFrame.transaction.id.slice(0, 8)}] Playing flow: ${currentFlowFrame.flowName}, steps left: ${currentFlowFrame.flowStepsStack.length}, stack depth: ${stackDepth}`);

    // Handle pending variable storage when resuming flow execution
    if (currentFlowFrame.pendingVariable && currentFlowFrame.inputStack && currentFlowFrame.inputStack.length > 0) {
      let userInput = currentFlowFrame.inputStack[currentFlowFrame.inputStack.length - 1];

      // Safety check: ensure userInput is defined before processing
      if (!userInput) {
        logger.info(`Skipping variable processing - userInput is undefined for pendingVariable: ${currentFlowFrame.pendingVariable}`);
        userInput = '';
      }

      // Store user input as variable value with proper sanitization
      // (System commands like 'cancel' are already handled before this point)
      await setUserInputVariable(
        currentFlowFrame.variables,
        currentFlowFrame.pendingVariable,
        userInput,
        true, // Sanitize user input
        engine, // Pass engine for AI voice cleanup
        currentFlowFrame.pendingVariableContext, // Pass question context for AI voice cleanup
        currentFlowFrame.pendingVariableAsSpoken === true
      );

      // Log the actual stored value (which may have been processed by AI voice cleanup)
      const storedValue = currentFlowFrame.variables[currentFlowFrame.pendingVariable];
      const actualValue = typeof storedValue === 'object' && storedValue !== null && '__userInput' in storedValue
        ? (storedValue as any).value
        : storedValue;
      logger.info(`Stored sanitized user input in variable '${currentFlowFrame.pendingVariable}': ${currentFlowFrame.pendingVariablePii ? '(pii, not logged)' : `"${actualValue}"`}`);

      // Clear digits setting from cargo since input has been collected
      if (engine.cargo && engine.cargo.digits) {
        delete engine.cargo.digits;
        logger.info(`Cleared digits setting from cargo after input collection`);
      }

      delete currentFlowFrame.pendingVariable;
      delete currentFlowFrame.pendingVariableContext; // Clean up context
      delete currentFlowFrame.pendingVariableAsSpoken;
      delete currentFlowFrame.pendingVariablePii;

      // Pop the SAY-GET step now that variable assignment is complete
      currentFlowFrame.flowStepsStack.pop();
      logger.info(`Popped SAY-GET step after variable assignment completed`);
    }

    // Defensive: filter out null/undefined entries from flowStepsStack (DynamoDB corruption recovery)
    const nullCount = currentFlowFrame.flowStepsStack.filter(s => s == null).length;
    if (nullCount > 0) {
      logger.error(`DYNAMO_CORRUPTION: Found ${nullCount} null entries in flowStepsStack for flow ${currentFlowFrame.flowName} (total: ${currentFlowFrame.flowStepsStack.length}). pendingVariable: ${currentFlowFrame.pendingVariable}, pendingVariableContext length: ${currentFlowFrame.pendingVariableContext?.length}`);
      // Log ALL properties of the flow frame for diagnosis
      logger.error(`DYNAMO_CORRUPTION frame keys: ${Object.keys(currentFlowFrame).join(', ')}`);
      logger.error(`DYNAMO_CORRUPTION frame values: flowName=${currentFlowFrame.flowName}, flowId=${currentFlowFrame.flowId}, pendingVariable=${currentFlowFrame.pendingVariable}, inputStack=${JSON.stringify(currentFlowFrame.inputStack)}, stepsStack types: ${JSON.stringify(currentFlowFrame.flowStepsStack.map((s: any) => s === null ? 'NULL' : s === undefined ? 'UNDEF' : typeof s))}`);
      currentFlowFrame.flowStepsStack = currentFlowFrame.flowStepsStack.filter(s => s != null);
      logger.error(`DYNAMO_CORRUPTION: After filtering, ${currentFlowFrame.flowStepsStack.length} steps remain`);
    }

    // Flow completion handling
    if (currentFlowFrame.flowStepsStack.length === 0) {
      logger.info(`Flow ${currentFlowFrame.flowName} completed, popping from stack (steps length: ${currentFlowFrame.flowStepsStack.length})`);
      const completedFlow = popFromCurrentStack(engine)!;
      finalizeFlowTransaction(engine, completedFlow, 'completion');

      // When a flow completes, it doesn't "return" a value in the traditional sense.
      // It communicates results by setting variables in the shared `variables` object,
      // which are then accessible to the parent flow.
      // The only thing to handle here is flushing any pending user-facing messages.

      // If there are pending messages, they should be displayed.
      let finalUserMessage = '';
      const accumulatedMessages: string[] = [];

      if (engine.hasAccumulatedMessages()) {
        // If the engine has accumulated messages, we need to flush them
        Array.prototype.push.apply(accumulatedMessages, engine.getAndClearAccumulatedMessages!());
      }

      // Drop the tentative flow_init placeholder ("Processing …") when real output
      // followed — mirrors the SAY-GET handling. A flow that completes WITHOUT ever
      // hitting a SAY-GET (e.g. the live-agent -> reboot-to-contact path) would
      // otherwise leak that placeholder into the response.
      if (engine.getTentativeFlowInit() && accumulatedMessages.length > 1) {
        accumulatedMessages.shift();
        engine.setTentativeFlowInit(false);
        logger.info(`Flow completion dropped tentative flow_init (kept ${accumulatedMessages.length} message(s)).`);
      }

      if (accumulatedMessages.length > 0) {
        finalUserMessage = accumulatedMessages.join('\n\n');
        logger.info(`Flow ${completedFlow.flowName} completed with ${accumulatedMessages.length} accumulated messages`);
      } else {
        logger.info(`Flow ${completedFlow.flowName} completed with no accumulated messages`);
      }

      // If a parent flow exists, continue its execution.
      if (getCurrentStackLength(engine) > 0) {
        const parentFlowFrame = getCurrentFlowFrame(engine);
        logger.info(`Flow ${completedFlow.flowName} finished. Returning to parent flow ${parentFlowFrame.flowName}.`);

        // If there was a final message from the completed sub-flow, ensure it's displayed
        // before the parent flow continues. We'll add it to the engine's accumulator.
        if (finalUserMessage) {
          if (engine) engine.addAccumulatedMessage!(finalUserMessage);
        }

        continue; // The loop will now process the parent flow.
      }

      // No parent flow - check for interrupted flows to resume
      if (getCurrentStackLength(engine) === 0) {
        if (engine.flowStacks.length > 1) {
          logger.info(`🔄 Switching back to previous stack (${engine.flowStacks.length - 2})`);
          switchToPreviousStack(engine);

          if (getCurrentStackLength(engine) > 0) {
            logger.info(`Resumed stack has ${getCurrentStackLength(engine)} flow frames`);

            // Get the resumed flow name and show consolidated resumption message with guidance
            const resumedFlowFrame = getCurrentFlowFrame(engine);
            resumedFlowFrame.justResumed = true; // Mark as just resumed to skip regular guidance
            const resumeMessage = getSystemMessage(engine, 'flow_resumed_with_guidance', {
              flowName: resumedFlowFrame.flowName,
              flowPrompt: getFlowPrompt(engine, resumedFlowFrame.flowName)
            });

            // Add both the final message and resumption message to accumulated messages
            if (finalUserMessage && engine.addAccumulatedMessage) {
              engine.addAccumulatedMessage(finalUserMessage);
            }
            if (engine.addAccumulatedMessage) {
              engine.addAccumulatedMessage(resumeMessage);
            }

            continue;
          } else {
            logger.error(`Failed to resume flow - no flow frames available after switching stacks.`);
          }
        } else {
          logger.info(`No more flow frames to process, all flows completed.`);
        }
      }

      // No parent flow, no stack to resume. This is the end of the interaction for now.
      // Return the final message if there is one.
      return finalUserMessage || getSystemMessage(engine, 'flow_completed_generic');
    }

    const step = currentFlowFrame.flowStepsStack[currentFlowFrame.flowStepsStack.length - 1];
    const startTime = Date.now();

    try {
      // A conditional handoff declares recovery only after a target has been selected.
      if (!(step.type === 'DISPATCH' && step.onResponse === 'continue')) stampStepRecovery(step,currentFlowFrame,engine);
      const result = await playStep(currentFlowFrame, engine);
      const duration = Date.now() - startTime;

      TransactionManager.addStep(currentFlowFrame.transaction, step, result, duration, 'success');
      logger.info(`Step ${step.type} executed successfully, result: ${typeof result === 'object' ? '[object]' : result}`);

      // Declared outcome (see FlowOutcome): remember it on the frame so the
      // termination paths (completion pop / RETURN) can apply it. RETURN and
      // DISPATCH steps are handled inside their handlers (their frame is gone by now).
      if (step.outcome !== undefined && step.type !== 'RETURN' && step.type !== 'DISPATCH') {
        currentFlowFrame.declaredOutcome = resolveDeclaredOutcome(step, currentFlowFrame, engine);
      }

      // If this was a SAY-GET step, return and wait for user input
      if (step.type === 'SAY-GET') {
        // Check if this was the last step - if so, complete the flow
        if (currentFlowFrame.flowStepsStack.length === 0) {
          logger.info(`SAY-GET step was final step, flow ${currentFlowFrame.flowName} completed`);
          const completedFlow = popFromCurrentStack(engine)!;
          finalizeFlowTransaction(engine, completedFlow, 'completion');
          return result;
        }
        return result;
      }

      // If this was a RETURN step, return immediately with the evaluated value
      if (step.type === 'RETURN') {
        logger.info(`RETURN step executed, terminating all flows and returning value`);
        return result;
      }

      // DISPATCH ended every flow; processActivity routes this turn's input (see handleDispatchStep)
      if (step.type === 'DISPATCH' && step.onResponse === 'continue') {
        // An answer retains the stack; abort (a RETURN) and a new request (intent detection) end every flow.
        if (engine.pendingDispatchFrom !== null || getCurrentStackLength(engine) === 0) return result;
        continue;
      }
      if (step.type === 'DISPATCH') {
        logger.info(`DISPATCH step executed, all flows ended; handing this turn's input back to intent detection`);
        return result;
      }

      // For SAY, CALL-TOOL, FLOW, and SET steps, continue processing automatically (non-blocking)
      continue;

    } catch (error: any) {
      const duration = Date.now() - startTime;

      // Defensive: step may be null (the very error we're catching)
      if (step) {
        TransactionManager.addError(currentFlowFrame.transaction, step, error, duration);
        logger.error(`Step ${step.type} failed: ${error.message}`);
      } else {
        logger.error(`Step execution failed (step was null): ${error.message}`);
      }
      logger.error(`Stack trace: ${error.stack}`);
      throw error;
    }
  }

  // Should never reach here
  const currentFlowFrame = getCurrentFlowFrame(engine);
  logger.error(`Unexpected flow state reached for flow ${currentFlowFrame.flowName}`);
  throw new Error(`Unexpected flow state reached for flow ${currentFlowFrame.flowName}`);
}

async function playStep(currentFlowFrame: FlowFrame, engine: Engine): Promise<string | null> {
  try {
    const stackDepth = getCurrentStackLength(engine);
    if (stackDepth > MAX_FLOW_STACK) {
      throw new Error("Maximum recursion depth reached in playStep");
    }

    // STEP POPPING PATTERN: Each step handler is responsible for popping its own step from flowStepsStack.
    // Most handlers pop immediately at the start. SAY-GET is special - it peeks without popping initially
    // since it waits for user input, then pops later after input collection is complete.
    const step = currentFlowFrame.flowStepsStack[currentFlowFrame.flowStepsStack.length - 1];

    // Defensive null check with diagnostic logging
    if (!step || !currentFlowFrame.transaction) {
      const diagInfo = {
        stepIsNull: step === null,
        stepIsUndefined: step === undefined,
        transactionIsNull: currentFlowFrame.transaction === null,
        transactionIsUndefined: currentFlowFrame.transaction === undefined,
        flowName: currentFlowFrame.flowName,
        flowId: currentFlowFrame.flowId,
        stackLength: currentFlowFrame.flowStepsStack.length,
        stackContents: currentFlowFrame.flowStepsStack.map((s: any, i: number) =>
          s ? `[${i}] ${s.id || s.type || 'unknown'}` : `[${i}] NULL/UNDEFINED`
        ),
        pendingVariable: currentFlowFrame.pendingVariable,
        inputStackLength: currentFlowFrame.inputStack?.length,
        lastInput: currentFlowFrame.inputStack?.[currentFlowFrame.inputStack.length - 1],
      };
      const diagMsg = `playStep null guard: ${JSON.stringify(diagInfo)}`;
      logger.error(diagMsg);
      throw new Error(diagMsg);
    }

    //const contextStack = currentFlowFrame.contextStack;
    const inputStack = currentFlowFrame.inputStack;
    const currentInput = inputStack[inputStack.length - 1];

    // Smart logging - don't log "undefined" input for steps that don't need it yet
    const inputDisplay = currentInput !== undefined ? `"${currentInput}"` :
      (step.type === 'SAY-GET' ? '(waiting for user input)' :
        step.type === 'SAY' ? '(no input needed)' :
          step.type === 'SET' ? '(no input needed)' :
            step.type === 'RETURN' ? '(no input needed)' :
              '(no input available)');

    logger.info(`[${currentFlowFrame.transaction.id.slice(0, 8)}] Playing step ${step.id || step.type} with input: ${inputDisplay}`);

    switch (step.type) {
      case 'CALL-TOOL':
        return await handleToolStep(currentFlowFrame, engine);
      case 'SAY':
        return handleSayStep(currentFlowFrame, engine);
      case 'SAY-GET':
        return handleSayGetStep(currentFlowFrame, engine);
      case 'FLOW':
        return await handleSubFlowStep(currentFlowFrame, engine);
      case 'SET':
        return handleSetStep(currentFlowFrame, engine);
      case 'SWITCH':
        return await handleSwitchStep(currentFlowFrame, engine);
      case 'CASE':
        return await handleCaseStep(currentFlowFrame, engine);
      case 'RETURN':
        return handleReturnStep(currentFlowFrame, engine);
      case 'END':
        return handleEndStep(currentFlowFrame);
      case 'DISPATCH':
        return await handleDispatchStep(currentFlowFrame, engine);
      default:
        throw new Error(`Unknown step type: ${step.type}`);
    }
  } catch (error: any) {
    logger.error(`Error in playStep: ${error.message}`);
    logger.error(`Stack trace: ${error.stack}`);
    throw error;
  }
}

// === AI COMMUNICATION LAYER ===

/**
 * Create a timeout wrapper for AI calls
 * @param promise - The promise to wrap with timeout
 * @param timeoutMs - Timeout in milliseconds (0 = no timeout)
 * @returns Promise that rejects if timeout is reached
 */
function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  // If timeout is 0 or negative, return the promise directly (no timeout)
  if (timeoutMs <= 0) {
    return promise;
  }

  return new Promise((resolve, reject) => {
    const timeoutId = setTimeout(() => {
      reject(new Error(`AI call timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    promise
      .then((result) => {
        clearTimeout(timeoutId);
        resolve(result);
      })
      .catch((error) => {
        clearTimeout(timeoutId);
        reject(error);
      });
  });
}

/**
 * Base AI worker: Plain interface to AI services
 * Uses the user-provided AI callback function instead of hardcoded implementation
 * @param systemInstruction - The system message/prompt for the AI
 * @param userMessage - The user's input message
 * @param aiCallback - User-provided AI communication function
 * @param timeoutMs - Timeout in milliseconds for the AI call
 * @returns AI response as string
 */
async function fetchAiResponse(systemInstruction: string, userMessage: string, aiCallback: AiCallbackFunction, timeoutMs: number = 1000, jsonSchema?: string, request?: AiCallbackRequest): Promise<string> {
  try {
    logger.debug(`fetchAiResponse called with system instruction length: ${systemInstruction.length}, user message: "${userMessage}", timeout: ${timeoutMs}ms, jsonMode: ${!!jsonSchema}`);

    if (!aiCallback) {
      throw new Error('aiCallback is null. AI-powered features are not available.');
    }

    // Use the user-provided AI callback function with timeout
    // Pass jsonSchema so the host can configure the API for structured output
    // request (the structured form of the call) is passed only when the caller built one — the
    // callback's arity is unchanged for every other task.
    const aiResponse = await withTimeout(
      request ? aiCallback(systemInstruction, userMessage, jsonSchema, request) : aiCallback(systemInstruction, userMessage, jsonSchema),
      timeoutMs);

    if (typeof aiResponse !== 'string') {
      throw new Error('AI callback must return a string response');
    }

    logger.debug(`fetchAiResponse completed, response length: ${aiResponse.length}`);
    return aiResponse.trim();

  } catch (error: any) {
    // Debug: re-thrown with the cause in the message, and every caller reports the outcome once —
    // voice cleanup and the AI argument generator absorb it (warn), intent detection reaches the host.
    logger.debug(`fetchAiResponse error: ${error.message}`);
    logger.debug(error.stack);
    throw new Error(`AI communication failed: ${error.message}`);
  }
}

/**
 * Task-oriented AI wrapper: Creates structured prompts for specific tasks
 * @param task - The main task description
 * @param rules - Rules and constraints for the task
 * @param context - Current context information
 * @param userInput - The user's input
 * @param flows - Available flows (optional)
 * @param jsonSchema - Optional JSON schema for structured responses
 * @param aiCallback - User-provided AI communication function
 * @param timeoutMs - Timeout in milliseconds for the AI call
 * @param request - Structured form of the call, passed to aiCallback as its 4th argument (intent detection only)
 * @returns AI response as string or parsed JSON object
 */
async function fetchAiTask(
  task: string,
  rules: string,
  context: string,
  userInput: string,
  flows?: FlowDefinition[],
  jsonSchema?: string,
  aiCallback?: AiCallbackFunction,
  timeoutMs: number = 1000,
  request?: AiCallbackRequest
): Promise<any> {
  try {
    if (!aiCallback) {
      throw new Error('AI callback function is required');
    }

    logger.debug(`fetchAiTask called for task: "${task.substring(0, 50)}...", jsonMode: ${!!jsonSchema}`);

    // Create structured system message using markup
    let systemMessage = `<task>\n${task}\n</task>\n\n`;
    systemMessage += `<rules>\n${rules}</rules>`;

    // Add JSON schema instructions if provided
    // jsonSchema is an OpenAI-compatible response_format wrapper — extract inner schema for prompt
    // Always pass jsonSchema to aiCallback so the host can validate JSON responses.
    // The host decides whether to enforce json_mode (response_format) based on the schema name.
    if (jsonSchema) {
      let schemaForPrompt = jsonSchema;
      try {
        const parsed = JSON.parse(jsonSchema);
        if (parsed.json_schema?.schema) {
          schemaForPrompt = JSON.stringify(parsed.json_schema.schema);
        }
      } catch { /* use as-is if not parseable */ }
      systemMessage += `\n\n<json-schema>\n${schemaForPrompt}\n</json-schema>\n\n`;
      systemMessage += `<instructions>\nRespond ONLY with valid JSON matching the schema above. No additional text or explanation.\n</instructions>`;
    }

    // Create structured user message using markup
    let userMessage = context ? `<context>\n${context}</context>\n\n` : '';
    userMessage += `<user-input>\n${sanitizeInput(userInput)}\n</user-input>`;

    if (flows && flows.length > 0) {
      const flowDescriptions = flows.map(flow => {
        let desc = `${flow.name}: ${flow.description} (Risk: ${flow.metadata?.riskLevel || 'unknown'})`;
        if (flow.parameters && flow.parameters.length > 0) {
          const params = flow.parameters.map(p => `${p.name} (${describeParameterType(p)}): ${p.description}`).join(', ');
          desc += `\n   Parameters: ${params}`;
        }
        return desc;
      }).join('\n');
      userMessage += `\n\n<available-flows>\n${flowDescriptions}\n</available-flows>`;
    }

    const aiResponse = await fetchAiResponse(systemMessage, userMessage, aiCallback, timeoutMs, jsonSchema, request);

    // If JSON schema was provided, parse and return JSON
    if (jsonSchema) {
      // Clean up common AI response formatting issues
      let cleanedResponse = aiResponse.replace(/^```(?:json)?\s*\n?/i, '').replace(/\n?```$/i, '');

      // Extract JSON from response if it contains extra text
      const jsonMatch = cleanedResponse.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        cleanedResponse = jsonMatch[0];
      }

      try {
        const parsedResponse = JSON.parse(cleanedResponse);
        logger.debug(`fetchAiTask completed with JSON parsing successful`);
        return parsedResponse;
      } catch (parseError: any) {
        logger.warn(`JSON parsing failed for response: "${cleanedResponse}"`);
        logger.info(`Stack trace: ${parseError.stack}`);
        throw new Error(`Invalid JSON response from AI: ${parseError.message}`);
      }
    }

    // Return raw string response for non-JSON tasks
    return aiResponse;

  } catch (error: any) {
    // Debug, for the same reason as fetchAiResponse: the caller reports it (one event, one line).
    logger.debug(`fetchAiTask error: ${error.message}`);
    throw new Error(`AI task processing failed: ${error.message}`);
  }
}

/** "string" / "boolean" / … and, for an enum, the allowed values: `string, one of: "a" | "b"`. */
function describeParameterType(p: FlowParameterDefinition): string {
  const type = p.type || 'string';
  if (Array.isArray(p.enum) && p.enum.length > 0) {
    return `${type}, one of: ${p.enum.map(v => JSON.stringify(v)).join(' | ')}`;
  }
  return type;
}

/**
 * Enforces each declared enum on the parameters intent detection returned. A value that matches an
 * allowed value ignoring case and surrounding whitespace is replaced by the declared spelling; any
 * other value is DROPPED (with a warning), so the flow asks for it rather than running on a value
 * it never declared. Parameters without an enum pass through unchanged.
 */
function enforceParameterEnums(flow: FlowDefinition, parameters: Record<string, any>): Record<string, any> {
  const result: Record<string, any> = { ...parameters };
  for (const p of flow.parameters || []) {
    if (!Array.isArray(p.enum) || p.enum.length === 0) {
      continue; // no enum declared - value passes through as before
    }
    if (!(p.name in result)) {
      continue; // not extracted - the flow asks
    }
    const value = result[p.name];
    const match = typeof value === 'string'
      ? p.enum.find(v => v.toLowerCase() === value.trim().toLowerCase())
      : undefined;
    if (match !== undefined) {
      result[p.name] = match;
    } else {
      logger.warn(`detectFlowWithParameters: dropped parameter "${p.name}" of flow "${flow.name}" - ${JSON.stringify(value)} is not one of ${JSON.stringify(p.enum)}`);
      delete result[p.name];
    }
  }
  return result;
}

/**
 * The detect_flow response schema, typed from the offered flows (strict structured output). flowName is
 * one of their names or "None"; `parameters` carries every parameter any offered flow declares, each
 * typed `[type, "null"]` and required — null is how the model says "not provided". A name two flows
 * declare with different types accepts either; an enum survives only when every declaration has one.
 * Every object is closed (additionalProperties: false), which strict mode and Bedrock both require.
 */
function detectFlowSchema(flows: FlowDefinition[]): Record<string, any> {
  const params = new Map<string, { types: Set<string>; enum: Set<string> | null }>();
  for (const flow of flows) {
    for (const p of flow.parameters || []) {
      const type = p.type === 'integer' ? 'integer' : (['string', 'boolean', 'number'].includes(p.type || 'string') ? (p.type || 'string') : null);
      if (!type) {
        continue; // object / array parameters are not offered to the model as typed values
      }
      const entry = params.get(p.name) || { types: new Set<string>(), enum: params.has(p.name) ? null : new Set<string>() };
      entry.types.add(type);
      if (entry.enum && Array.isArray(p.enum) && p.enum.length > 0) {
        p.enum.forEach(v => entry.enum!.add(v));
      } else {
        entry.enum = null; // a declaration without an enum: the name takes any value of its type
      }
      params.set(p.name, entry);
    }
  }
  const properties: Record<string, any> = {};
  for (const [name, entry] of params) {
    const schema: Record<string, any> = { type: [...entry.types, 'null'] };
    if (entry.enum && entry.enum.size > 0 && entry.types.size === 1 && entry.types.has('string')) {
      schema.enum = [...entry.enum, null];
    } else {
      // no enum, or one the types cannot share - jsfe enforces each flow's own enum on the reply
    }
    properties[name] = schema;
  }
  return {
    type: 'object',
    properties: {
      flowName: { type: 'string', enum: [...flows.map(f => f.name), 'None'] },
      parameters: { type: 'object', properties, required: Object.keys(properties), additionalProperties: false },
    },
    required: ['flowName', 'parameters'],
    additionalProperties: false,
  };
}

/**
 * Keeps only the parameters the chosen flow declares, with a value. The typed schema makes the model
 * answer every offered flow's parameters, null when absent, so a null — or another flow's parameter —
 * is the schema's shape, not a model mistake: removed silently.
 */
function ownParametersOnly(flow: FlowDefinition, parameters: Record<string, any>): Record<string, any> {
  const declared = new Set((flow.parameters || []).map(p => p.name));
  return Object.fromEntries(Object.entries(parameters).filter(([k, v]) => declared.has(k) && v !== null && v !== undefined));
}

/**
 * Enforces each declared parameter TYPE on the parameters intent detection returned. The detection
 * schema only says `parameters: object`, so a model can answer a `string` parameter with an object, a
 * boolean or a number, and the flow then runs on it: prod 2026-10-10, a customer typed their phone
 * "619 7539705", `email` arrived as a truthy non-string, the flow's email validator ran, its tool
 * refused `/email must be string`, and the customer was told their (valid) number could not be
 * verified. A number for a string, "true"/"false" for a boolean, or a numeric string for a number is
 * converted; any other mismatch is DROPPED (with a warning), so the flow asks for it. A parameter with
 * no declared type is a string (as describeParameterType tells the model); other types pass through.
 */
function enforceParameterTypes(flow: FlowDefinition, parameters: Record<string, any>): Record<string, any> {
  const result: Record<string, any> = { ...parameters };
  for (const p of flow.parameters || []) {
    if (!(p.name in result)) {
      continue; // not extracted - the flow asks
    }
    const type = p.type || 'string';
    const value = result[p.name];
    let converted: any;
    if (type === 'string') {
      converted = typeof value === 'string' ? value : (typeof value === 'number' && Number.isFinite(value) ? String(value) : undefined);
    } else if (type === 'boolean') {
      converted = typeof value === 'boolean' ? value : (value === 'true' ? true : (value === 'false' ? false : undefined));
    } else if (type === 'number' || type === 'integer') {
      const n = typeof value === 'number' ? value : (typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN);
      converted = Number.isFinite(n) && (type === 'number' || Number.isInteger(n)) ? n : undefined;
    } else if (p.jsonSchema && type === 'object') {
      converted = value !== null && typeof value === 'object' && !Array.isArray(value) ? value : undefined;
    } else if (p.jsonSchema && type === 'array') {
      converted = Array.isArray(value) ? value : undefined;
    } else {
      converted = value; // Legacy parameters without an extraction schema retain their existing behavior
    }
    if (converted !== undefined) {
      result[p.name] = converted;
    } else {
      logger.warn(`detectFlowWithParameters: dropped parameter "${p.name}" of flow "${flow.name}" - ${JSON.stringify(value)} is not a ${type}`);
      delete result[p.name];
    }
  }
  return result;
}

/** The structured form of the intent-detection call, passed to aiCallback as its 4th argument. */
function buildDetectFlowRequest(input: string, lastChatTurn: { user?: ContextEntry; assistant?: ContextEntry } | undefined, flows: FlowDefinition[]): DetectFlowRequest {
  const conversation: DetectFlowRequest['conversation'] = [];
  for (const entry of [lastChatTurn?.user, lastChatTurn?.assistant]) {
    if (entry && (entry.role === 'user' || entry.role === 'assistant')) {
      conversation.push({ role: entry.role, content: typeof entry.content === 'object' ? JSON.stringify(entry.content) : String(entry.content) });
    } else {
      // absent, or a role the conversation cannot carry
    }
  }
  return {
    task: 'detect_flow',
    input: String(sanitizeInput(input)),
    conversation,
    flows: flows.map(flow => ({
      id: flow.id,
      name: flow.name,
      description: flow.description,
      parameters: (flow.parameters || []).map(p => ({
        name: p.name,
        description: p.description,
        ...(p.type !== undefined ? { type: p.type } : {}),
        ...(Array.isArray(p.enum) ? { enum: [...p.enum] } : {}),
        ...(p.jsonSchema ? {jsonSchema: structuredClone(p.jsonSchema)} : {})
      }))
    }))
  };
}

/**
 * Two-stage intent detection (engine.intentDetection = 'two-stage'): stage 1 picks the flow, stage 2 extracts the
 * selected flow's parameters. Each stage is ONE aiCallback call whose positional arguments are the LLM instructions and
 * whose 4th argument carries both executors' (jsfe/host intent-stages); the host replies with the canonical JSON
 * ({ flowName } / { parameters }). A stage-1 failure reaches the host as before; a stage-2 failure starts the flow
 * without its parameters (it asks for them) rather than losing the turn.
 */
async function detectFlowInTwoStages(input: string, engine: Engine, flows: FlowDefinition[]): Promise<{ flow: FlowDefinition, parameters?: Record<string, any> } | null> {
  const { input: cleanInput, conversation } = buildDetectFlowRequest(input, engine.lastChatTurn, []);
  const stage1 = buildFlowStage(cleanInput, conversation, flows.map(f => ({ id: f.id, name: f.name, description: String(f.description ?? '') })));
  const reply1 = parseStageReply(await fetchAiResponse(stage1.llm.system, stage1.llm.user, engine.aiCallback, engine.aiTimeOut, stageSchema('detect_flow', stage1.llm.schema), stage1));
  const said = String(reply1.flowName ?? 'None');
  // only an offered (primary) flow is ever activated; it calls its workers with the arguments it holds
  const flow = /^(none|null)$/i.test(said) ? null : flows.find(f => f.name.toLowerCase() === said.toLowerCase()) || null;
  if (!flow) {
    if (!/^(none|null)$/i.test(said)) logger.error(`Flow "${said}" not found in flows menu`); else logger.info(`No flow activated for input: "${input}"`);
    return null;
  } else if (!hasStageParameters(flow.parameters)) {
    return { flow, parameters: {} };
  } else {
    try {
      // enum_from parameters take this session's values now; the flow itself is unchanged.
      const asked: FlowDefinition = resolveEnumSources(flow, engine.cargo);
      if (!hasStageParameters(asked.parameters)) return { flow, parameters: {} };
      // Arguments are read from the latest message and the assistant's last message only, never the user's earlier words
      // (owner 2026-11-18: prod CA957394, a ZIP code said before an account request was extracted as its phone number).
      // Stage 1 still reads the whole last exchange.
      const stage2 = buildParameterStage(cleanInput, conversation.filter(turn => turn.role === 'assistant'), asked);
      const reply2 = parseStageReply(await fetchAiResponse(stage2.llm.system, stage2.llm.user, engine.aiCallback, engine.aiTimeOut, stageSchema('extract_parameters', stage2.llm.schema), stage2));
      const given = reply2.parameters && typeof reply2.parameters === 'object' ? reply2.parameters as Record<string, any> : {};
      return { flow, parameters: enforceParameterEnums(asked, enforceParameterTypes(asked, ownParametersOnly(asked, given))) };
    } catch (error: any) {
      logger.warn(`detectFlowWithParameters: stage 2 failed for "${flow.name}" (${error.message}) - the flow starts without its parameters`);
      return { flow, parameters: {} };
    }
  }
}

/**
 * The reply ranker (jsfe/host reply-rank): what the latest message does with the question a contextual DISPATCH
 * asked — `answers`, `abort`, `new_request` or `irrelevant`. ONE aiCallback call whose 4th argument carries both executors'
 * instructions; the host answers with System One and covers it with a text model (its aiCallbackRank). A reply that
 * is not an offered option throws, and the pending step stays for the caller's error policy. `confident` is false only
 * when the host says `answers` is the default because no option cleared its cut (`fallback: true`); an answer
 * without that flag (a text model's pick, or a host that does not send it) is a confident one.
 */
async function rankReply(input: string, engine: Engine, question: string, choices: ReplyChoice[] = [], reasonFor = '', concern = '', shape: 'noul' | 'choice' = 'noul', rules: ReplyRules | null = null, gate: ReplyGate | null = null, groups?: ReplyGroup[], questions?:Record<string,{label:string}>, agreements?:Record<string,{label:string}>, classes?: ReplyClasses): Promise<{ option: ReplyOption, confident: boolean, also: string[], picks?:Record<string,string> }> {
  const { input: cleanInput, conversation } = buildDetectFlowRequest(input, engine.lastChatTurn, []);
  const built = classes ? buildReplyClasses(cleanInput, conversation, question, classes, choices) : groups ? buildGroupedReply(cleanInput, conversation, question, choices, groups, questions, agreements) : gate ? buildReplyGate(cleanInput, gate, choices) : rules ? buildReplyRankRules(cleanInput, conversation, rules, choices) : buildReplyRank(cleanInput, conversation, question, choices, { reasonFor, concern, shape });
  const request = withTodaysDate(built, engine.todaysDate);
  const reply = parseStageReply(await fetchAiResponse(request.llm.system, request.llm.user, engine.aiCallback, engine.aiTimeOut, stageSchema('rank_reply', request.llm.schema), request));
  if (groups) {
    const result = groupedResult(request,reply.groups);
    if (result.option !== reply.option) throw new Error('Inconsistent grouped reply route');
    return {option:result.option,confident:true,also:[],picks:result.groups};
  }
  // A rules question's text-model schema names a choice by its key: the option is choice:<key>.
  const said = String(reply.option ?? '');
  const option = (rules && !request.options.includes(said as ReplyOption) && request.options.includes(`${CHOICE_PREFIX}${said}` as ReplyOption) ? `${CHOICE_PREFIX}${said}` : said) as ReplyOption;
  if (!request.options.includes(option)) throw new Error(`rank_reply: "${option.slice(0, 40)}" is not an offered option`);
  const confident = reply.fallback !== true;
  logger.info(`rank_reply: ${option}${confident ? '' : ' (default: no option cleared the cut)'} for ${JSON.stringify(cleanInput)}`);
  // `also`: other declared choices the reply clears as well (a host that does not send it answers one choice).
  const also = Array.isArray(reply.also) ? reply.also.map(String).filter(key => request.options.includes(`${CHOICE_PREFIX}${key}` as ReplyOption)) : [];
  return { option, confident, also };
}

/**
 * The field a confidently ranked answer carries as said when extraction finds nothing: the ONE parameter of a
 * declaration that marks it `verbatim: true` (an open answer whose words are the value, such as a reason). Opt-in:
 * a field that names a thing to look up (a product, a city) needs a real extraction, never the whole reply.
 */
/** A step's declared choices: an array of { key, label } with unique nonempty keys; a missing label is the key. */
function readResponseChoices(value: unknown): ReplyChoice[] {
  if (!Array.isArray(value) || !value.length) throw new Error('Contextual response choices must be a nonempty array');
  const keys = new Set<string>();
  return value.map((choice: any) => {
    const key = String(choice?.key ?? '').trim();
    if (!key || keys.has(key)) throw new Error('Contextual response choices need unique nonempty keys');
    keys.add(key);
    if (choice?.parameters !== undefined && (!Array.isArray(choice.parameters) || !choice.parameters.length || choice.parameters.some((p: any) => !String(p?.name ?? '').trim() || !String(p?.description ?? '').trim()))) throw new Error(`Contextual response choice '${key}': parameters need a name and a description`);
    if (choice?.parameters_of !== undefined && (typeof choice.parameters_of !== 'string' || !choice.parameters_of.trim() || choice.parameters !== undefined)) throw new Error(`Contextual response choice '${key}': parameters_of names one flow, without parameters`);
    return { key, label: String(choice?.label ?? '').trim() || key, ...(choice?.route === 'new_request' ? { route: 'new_request' as const } : {}), ...(choice?.after_answers === true ? { after_answers: true } : {}), ...(choice?.fact === true ? { fact: true } : {}), ...(choice?.parameters ? { parameters: choice.parameters.map((p: any) => ({
      name: String(p.name), type: String(p.type || 'string'), description: String(p.description),
      ...(p.enumNone && p.enumDescriptions ? { enum: Object.keys(p.enumDescriptions), enumDescriptions: p.enumDescriptions, enumNone: p.enumNone } : {})
    })) } : {}), ...(choice?.parameters_of ? { parameters_of: String(choice.parameters_of) } : {}) };
  });
}

function verbatimReplyField(parameters: (FlowParameterDefinition & { verbatim?: boolean })[]): string | null {
  return parameters.length === 1 && parameters[0].verbatim === true ? parameters[0].name : null;
}

/**
 * A typed contextual response: the reply answers the question, so its declared fields are extracted with the
 * intent stage-2 request (the question is the assistant's last turn). Missing fields stay missing; a failure throws.
 */
async function extractReplyParameters(input: string, engine: Engine, question: string, parameters: FlowParameterDefinition[]): Promise<Record<string, any>> {
  // The reply is read with the question it answers and nothing earlier (owner 2026-11-18).
  const cleanInput = String(sanitizeInput(input));
  // A choice that starts a flow (parameters_of) passes that flow's own parameters: enum_from ones take this session's values now.
  const reply: FlowDefinition = resolveEnumSources({ id: '__jsfe_reply__', name: 'CurrentQuestion', version: '1.0.0', description: 'The reply to the current question', steps: [], parameters: parameters.map(({ verbatim, ...parameter }: FlowParameterDefinition & { verbatim?: boolean }) => parameter) }, engine.cargo);
  if (!hasStageParameters(reply.parameters)) return {};
  const stage2 = buildParameterStage(cleanInput, [{ role: 'assistant', content: question }], reply);
  const answer = parseStageReply(await fetchAiResponse(stage2.llm.system, stage2.llm.user, engine.aiCallback, engine.aiTimeOut, stageSchema('extract_parameters', stage2.llm.schema), stage2));
  const given = answer.parameters && typeof answer.parameters === 'object' ? answer.parameters as Record<string, any> : {};
  return structuredClone(enforceParameterEnums(reply, enforceParameterTypes(reply, ownParametersOnly(reply, given))));
}

/** The OpenAI-compatible response_format wrapper a host already reads from the 3rd argument. */
function stageSchema(name: string, schema: Record<string, unknown>): string {
  return JSON.stringify({ type: 'json_schema', json_schema: { name, strict: true, schema } });
}

function parseStageReply(text: string): Record<string, unknown> {
  const t = String(text ?? '').replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
  const parsed = JSON.parse((t.match(/\{[\s\S]*\}/) || [t])[0]);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('intent stage: the reply is not a JSON object');
  return parsed;
}

export async function getFlowForInput(input: string, engine: Engine): Promise<FlowDefinition | null> {
  const result = await detectFlowWithParameters(input, engine);
  return result ? result.flow : null;
}

export async function detectFlowWithParameters(input: string, engine: Engine): Promise<{ flow: FlowDefinition, parameters?: Record<string, any>, hostStart?: boolean } | null> {
  // CRITICAL: This function requires AI access via engine.aiCallback
  // Without AI, the engine cannot detect user intent and activate flows
  // Sessions would never be activated as no workflows could be triggered
  // For demo or special use cases we do allow null aiCallback with minimal functionality
  try {
    logger.info(`detectFlowWithParameters called with input: "${input}"`);

    if (!input || typeof input !== 'string') {
      logger.warn(`detectFlowWithParameters received invalid input: ${typeof input} ${input}`);
      return null;
    }

    const flowsMenu = engine.flowsMenu;
    if (!flowsMenu || flowsMenu.length === 0) {
      logger.warn("No flows available in the menu");
      return null;
    }

    // Filter to only primary flows for AI intent detection
    // A primary that declares `channels` is offered only on those channels: a call is 'voice', every other channel 'text'
    // (owner 2026-12-08: a department transfer is offered on calls only and does not crowd the other channels' intents).
    const channel = engine.cargo?.voice ? 'voice' : 'text';
    const onChannel = (flow: FlowDefinition) => !Array.isArray(flow.channels) || flow.channels.includes(channel);
    const primaryFlows = flowsMenu.filter(flow => flow.primary === true && onChannel(flow));
    const flowsForIntentDetection = primaryFlows.length > 0 ? primaryFlows : flowsMenu.filter(onChannel);

    logger.debug(`Using ${flowsForIntentDetection.length} flows for intent detection (${primaryFlows.length} primary flows available)`);

    // A host start (ContextEntry.start) answers detection for this turn: that flow, with its arguments.
    if (engine.hostStart) {
      const wanted = engine.hostStart;
      const flow = flowsMenu.find(f => f.id === wanted.flow || f.name === wanted.flow);
      if (!flow) {
        logger.warn(`Host start: flow "${wanted.flow}" is not in the flows menu`);
        return null;
      } else {
        const given = wanted.arguments && typeof wanted.arguments === 'object' ? wanted.arguments as Record<string, any> : {};
        return { flow, hostStart: true, parameters: enforceParameterEnums(flow, enforceParameterTypes(flow, ownParametersOnly(flow, given))) };
      }
    } else {
      // no host start: intent detection decides
    }

    // First try direct name or id matching (case-insensitive) - check all flows
    const directMatch = flowsMenu.find(flow =>
      flow.name.toLowerCase() === input.toLowerCase() || (flow.id.toLowerCase() === input.toLowerCase())
    );
    if (directMatch) {
      logger.info(`Direct flow name/id match found: ${directMatch.name} (${directMatch.id})`);
      return { flow: directMatch };
    }

    // If no AI callback, only allow exact id or name match (case-insensitive)
    if (!engine.aiCallback) {
      logger.info(`No flow matched for input: "${input}" (no AI)`);
      return null;
    }

    if (engine.intentDetection === 'two-stage') {
      return await detectFlowInTwoStages(input, engine, flowsForIntentDetection);
    } else {
      // the original single call, below
    }

    // If AI callback is present, use AI for intent detection with primary flows only
    const task = "Considering the chat history when available and applicable, decide if the user input should trigger any available flow. If a flow is triggered, extract any relevant parameters defined in the flow's 'parameters' section.";

    const rules = `- Return the exact flow name if a match is found
- Return "None" if no workflow applies
- Consider user intent and the chat context
- Accepting the assistant's offer in the chat history to start or resume a flow chooses that flow (assistant: "¿Quiere intentar el pago otra vez?" → user: "sí")
- Prioritize the most relevant flow considering all available flows
- Flows should only be triggered in response to explicit user intent. A user prompt asking about available credit should trigger balance flows when available, but not payment flows. Complaints about a charge must not trigger a payment flow. Imagine the frustration of a user asking any question other than "Can I make a payment?" and being forwarded to a payment flow instead of receiving a direct answer.
- The "parameters" object is always required in the response. Extract parameter values from the user input when explicitly present. Use null for every parameter that is not explicitly present, or that belongs to a flow other than the one you return.
`;

    const jsonSchema = JSON.stringify({
      type: "json_schema",
      json_schema: {
        name: "detect_flow",
        strict: true,
        schema: detectFlowSchema(flowsForIntentDetection)
      }
    });

    // Use chat context when not in a flow (this is where lastChatTurn context is relevant)
    let context = '';
    if (engine.lastChatTurn && (engine.lastChatTurn.user || engine.lastChatTurn.assistant)) {
      const chatContext = flattenLastChatTurn(engine.lastChatTurn, true);
      context = `<chat-history>\n
       ${chatContext}\n
       </chat-history>\n\n`;
    }

    // Let AI errors (timeout, communication failures) propagate to the host
    const request = buildDetectFlowRequest(input, engine.lastChatTurn, flowsForIntentDetection);
    const aiResponse = await fetchAiTask(task, rules, context, input, flowsForIntentDetection, jsonSchema, engine.aiCallback, engine.aiTimeOut, request);

    if (aiResponse && aiResponse.flowName && aiResponse.flowName !== 'None' && aiResponse.flowName !== 'null') {
      const flow = flowsMenu.find(flow => flow.name.toLowerCase() === aiResponse.flowName.toLowerCase() || flow.id === aiResponse.flowName);
      if (flow) {
        // Defensive: strip empty-string keys from AI-generated parameters.
        // AI occasionally emits { "": value } which would cascade into flow
        // variables and eventually break DynamoDB persistence on the host.
        let parameters = aiResponse.parameters;
        if (parameters && typeof parameters === 'object') {
          const entries = Object.entries(parameters);
          const filtered = entries.filter(([k]) => k && k.trim() !== '');
          if (filtered.length !== entries.length) {
            logger.warn(`detectFlowWithParameters: stripped ${entries.length - filtered.length} empty-key parameter(s) from AI response for flow "${flow.name}"`);
            parameters = Object.fromEntries(filtered);
          }
          parameters = enforceParameterEnums(flow, enforceParameterTypes(flow, ownParametersOnly(flow, parameters)));
        }
        return { flow, parameters };
      } else {
        logger.error(`Flow "${aiResponse.flowName}" not found in flows menu`);
      }
    } else {
      logger.info(`No flow activated for input: "${input}"`);
    }

    return null;
  } catch (error: any) {
    // Debug: re-thrown, and the host reports it (see "Flow activation error" below).
    logger.debug(`Error in detectFlowWithParameters: ${error.message}`);
    logger.debug(`Stack trace: ${error.stack}`);
    throw error;
  }
}

// === SMART DEFAULT ONFAIL GENERATOR ===
function generateSmartRetryDefaultOnFail(step: FlowStep, error: Error, currentFlowFrame: FlowFrame): boolean {
  const toolName = step.tool || 'unknown';
  const errorMessage = error.message.toLocaleLowerCase() || 'unknown error';
  const flowName = currentFlowFrame.flowName;

  logger.info(`Generating smart default onFail for tool ${toolName}, in flow ${flowName} for error: ${errorMessage}`);

  // Categorize error types for intelligent handling

  // Provoke retry of the current TOOL step if recoverable
  const isNetworkError = errorMessage.includes('fetch failed') ||
    errorMessage.includes('ENOTFOUND') ||
    errorMessage.includes('timeout') ||
    errorMessage.includes('ECONNREFUSED') ||
    errorMessage.includes('network');

  // Provoke retry of the current flow if recoverable
  const isServerError = errorMessage.includes('408') || // Request Timeout
    errorMessage.includes('409') || // Conflict
    errorMessage.includes('500') || // Internal Server Error
    errorMessage.includes('502') || // Bad Gateway
    errorMessage.includes('503') || // Service Unavailable
    errorMessage.includes('504');   // Gateway Timeout

  // Provoke cancelation of the current flow if unrecoverable
  const isBadRequest = errorMessage.includes('400') ||
    errorMessage.includes('404') || // Not Found
    errorMessage.includes('405') || // Method Not Allowed
    errorMessage.includes('406') || // Not Acceptable
    errorMessage.includes('410') || // Gone
    errorMessage.includes('501') || // Not Implemented
    errorMessage.includes('505') || // HTTP Version Not Supported
    errorMessage.includes('bad request') ||
    errorMessage.includes('invalid request') ||
    errorMessage.includes('malformed request') ||
    errorMessage.includes('syntax error') ||
    errorMessage.includes('rate limit');


  // Provoke cancelation of the current flow if unrecoverable
  const isAuthError = errorMessage.includes('401') || // Unauthorized
    errorMessage.includes('402') || // Payment Required
    errorMessage.includes('403') || // Forbidden
    errorMessage.includes('407') || // Proxy Authentication Required
    errorMessage.includes('unauthorized') ||
    errorMessage.includes('authentication');

  // Provoke cancelation of the current flow if unrecoverable
  const isRateLimitError = errorMessage.includes('429') ||
    errorMessage.includes('rate limit') ||
    errorMessage.includes('too many requests');

  // Financial operations get special treatment in the future
  const isCriticalFinancial = toolName.toLowerCase().includes('payment') ||
    toolName.toLowerCase().includes('account') ||
    toolName.toLowerCase().includes('transaction') ||
    flowName.toLowerCase().includes('payment');

  // Generate context-aware error messages and recovery strategies
  let message: string, callType = "replace", retryHint = "", doRetry = false, doCancel = false;

  if (isNetworkError || isServerError) {
    doRetry = true;
  } else if (isBadRequest || isAuthError || isRateLimitError || isCriticalFinancial) {
    doCancel = true;
  } else {
    logger.debug(`Unrecognized error type for tool ${toolName} in flow ${flowName}: ${errorMessage}`);
    // Default to Cancel for unexpected errors
    doCancel = true;
  }

  /* This used to be generateSmartDefaultOnFail() attempting to generate an onFail step[s] - but it was buggy and not very useful.
  logger.info(`Generating smart default onFail for tool ${toolName}, error: ${errorMessage}`);
  
  // Categorize error types for intelligent handling
  const isNetworkError = errorMessage.includes('fetch failed') || 
                        errorMessage.includes('ENOTFOUND') || 
                        errorMessage.includes('timeout') ||
                        errorMessage.includes('ECONNREFUSED') ||
                        errorMessage.includes('network');
                        
  const isAuthError = errorMessage.includes('401') || 
                     errorMessage.includes('403') || 
                     errorMessage.includes('unauthorized') ||
                     errorMessage.includes('authentication');
                     
  const isRateLimitError = errorMessage.includes('429') || 
                          errorMessage.includes('rate limit') ||
                          errorMessage.includes('too many requests');
                          
  const isDataError = errorMessage.includes('invalid') || 
                     errorMessage.includes('validation') ||
                     errorMessage.includes('bad request') ||
                     errorMessage.includes('400');
                     
  const isCriticalFinancial = toolName.toLowerCase().includes('payment') || 
                             toolName.toLowerCase().includes('account') ||
                             toolName.toLowerCase().includes('transaction') ||
                             flowName.toLowerCase().includes('payment');
  
  // Generate context-aware error messages and recovery strategies
  let message: string, callType = "replace", retryHint = "";
  
  if (isCriticalFinancial) {
    // Financial operations get special treatment
    message = `🚨 Payment system temporarily unavailable. Your transaction has been logged and will be reviewed.\n\n` +
              `Error Reference: ${currentFlowFrame.transaction.id.slice(0, 8)}\n` +
              `Please contact customer support if needed, or try again in a few minutes.`;
    callType = "replace"; // Don't continue financial flows on error
    
  } else if (isNetworkError) {
    message = `🌐 Network connectivity issue detected. The service "${toolName}" is temporarily unreachable.\n\n` +
              `This usually resolves quickly. You can:\n` +
              `• Try again in a moment\n` +
              `• Check your internet connection\n` +
              `• Continue with other workflows`;
    retryHint = " You may retry this operation later.";
        
  } else if (isAuthError) {
    message = `🔐 Authentication required for "${toolName}". Your access permissions may need to be updated.\n\n` +
              `Please contact your administrator or try logging in again.`;
              
  } else if (isRateLimitError) {
    message = `⏱️ Service "${toolName}" is currently busy (rate limited). Please wait a moment before retrying.\n\n` +
              `This helps ensure fair access for all users.`;
    retryHint = " The service will be available again shortly.";
    
  } else if (isDataError) {
    message = `📝 Data validation issue with "${toolName}". The provided information may be incomplete or invalid.\n\n` +
              `Please check your input and try again with corrected data.`;
              
  } else {
    // Generic intelligent error handling
    const userFriendlyToolName = toolName.replace(/([A-Z])/g, ' $1').trim();
    message = `⚠️ The "${userFriendlyToolName}" service encountered an unexpected issue.\n\n` +
              `Technical details: ${errorMessage}\n\n` +
              `This has been logged for review. You can continue with other workflows.${retryHint}`;
  }
  
  // Add helpful context based on current flow
  if (flowName.toLowerCase().includes('test') || flowName.toLowerCase().includes('demo')) {
    message += `\n\n💡 Note: This is a test/demo environment where some failures are expected.`;
  }
  
  // Add step information for debugging
  if (step.id) {
    message += `\n\nStep ID: ${step.id}`;
  }
    
  return {
    type: "SAY" as const,
    value: message,
    callType: callType as 'call' | 'replace' | 'reboot'
  };
  */

  // Can we push a 'cancel' input to the input stack?
  if (doCancel) {
    // Remove all remaining steps from the stack
    currentFlowFrame.flowStepsStack = [];
    logger.info(`Cancelling flow ${currentFlowFrame.flowName} due to unrecoverable error: ${errorMessage}`);
  }

  // Return the decision to retry, cancel, or replace the step
  return doRetry;
}

// === ENHANCED RETRY AND VALIDATION SYSTEM ===

/**
 * Step-level input validation result
 */
interface StepValidationResult {
  isValid: boolean;
  errors: string[];
  warnings: string[];
}

/**
 * Perform step-level input validation before tool execution
 */
async function performStepInputValidation(
  step: FlowStep,
  currentFlowFrame: FlowFrame,
  engine: Engine
): Promise<StepValidationResult> {
  const result: StepValidationResult = {
    isValid: true,
    errors: [],
    warnings: []
  };

  // Skip validation if no validation rules defined
  if (!step.inputValidation) {
    return result;
  }

  // Validate against patterns
  if (step.inputValidation.patterns) {
    for (const pattern of step.inputValidation.patterns) {
      const fieldValue = currentFlowFrame.variables?.[pattern.field];
      if (fieldValue && typeof fieldValue === 'string') {
        const regex = new RegExp(pattern.pattern);
        if (!regex.test(fieldValue)) {
          result.isValid = false;
          result.errors.push(pattern.message || `Field ${pattern.field} does not match required pattern`);
        }
      }
    }
  }

  // Custom validation function
  if (step.inputValidation.customValidator && engine.APPROVED_FUNCTIONS) {
    try {
      const validator = engine.APPROVED_FUNCTIONS[step.inputValidation.customValidator];
      if (typeof validator === 'function') {
        const customResult = await validator(currentFlowFrame.variables, currentFlowFrame) as any;
        if (customResult && typeof customResult === 'object') {
          if (customResult.isValid === false) {
            result.isValid = false;
            if (Array.isArray(customResult.errors)) {
              result.errors.push(...customResult.errors);
            }
          }
        }
      }
    } catch (error: any) {
      logger.warn(`Custom validation function failed: ${error.message}`);
      result.warnings.push('Custom validation could not be performed');
    }
  }

  return result;
}

/**
 * Handle validation failure with user-friendly retry
 */
async function handleValidationFailure(
  step: FlowStep,
  validationResult: StepValidationResult,
  currentFlowFrame: FlowFrame,
  engine: Engine
): Promise<string> {
  const errors = validationResult.errors.join(', ');
  logger.info(`Input validation failed for step ${step.id}: ${errors}`);

  // Create a smart retry step that goes back to collect valid input
  const retryStep: FlowStep = {
    type: 'SAY-GET',
    value: `❌ ${errors}\n\nPlease provide the correct information:`,
    variable: step.variable || 'user_input'
  };

  // If we can identify which step collected the invalid input, retry from there
  const collectStepId = findInputCollectionStep(step, currentFlowFrame);
  if (collectStepId) {
    // Go back to the data collection step
    const originalFlow = engine.flowsMenu?.find(f => f.name === currentFlowFrame.flowName);
    const collectStep = originalFlow?.steps.find(s => s.id === collectStepId);
    if (collectStep) {
      // Modify the message to include validation error
      retryStep.value = `❌ ${errors}\n\n${collectStep.value || 'Please provide the correct information:'}`;
      retryStep.variable = collectStep.variable;
    }
  }

  // Push retry step and current step back to stack
  currentFlowFrame.flowStepsStack.push(step); // Put back the tool step for retry
  currentFlowFrame.flowStepsStack.push(retryStep);

  return `Input validation failed. Asking for corrected input.`;
}

/**
 * Find the step that collected input for a failed tool step
 */
function findInputCollectionStep(toolStep: FlowStep, currentFlowFrame: FlowFrame): string | null {
  // Look for a variable that the tool step depends on
  const toolVariable = toolStep.variable;
  if (!toolVariable) return null;

  // Find the step that set this variable (likely a SAY-GET step)
  const contextEntries = currentFlowFrame.contextStack.filter(entry => entry.stepId);
  for (let i = contextEntries.length - 1; i >= 0; i--) {
    const entry = contextEntries[i];
    if (entry.stepId && entry.role === 'user') {
      // This might be the input collection step
      return entry.stepId;
    }
  }

  return null;
}

/**
 * Determine if a step should be retried based on error and retry configuration
 */
async function shouldRetryStep(
  step: FlowStep,
  error: Error,
  currentFlowFrame: FlowFrame,
  engine: Engine
): Promise<boolean> {
  const currentRetryCount = step.retryCount || 0;
  const maxRetries = step.maxRetries || 0;

  // Don't retry if we've exceeded max retries
  if (currentRetryCount >= maxRetries) {
    logger.info(`Max retries (${maxRetries}) reached for step ${step.id}`);
    return false;
  }

  // Check retry conditions if defined
  if (step.retryOnConditions) {
    for (const condition of step.retryOnConditions) {
      const regex = new RegExp(condition.errorPattern, 'i');
      if (regex.test(error.message)) {
        switch (condition.action) {
          case 'retry':
            return true;
          case 'skip':
          case 'fallback':
            return false;
          default:
            logger.warn(`Unknown retry action "${condition.action}" for step ${step.id}`);
            return false;
        }
      }
    }
  }

  // Default retry logic for common error types
  const errorMessage = error.message.toLowerCase();
  const isNetworkError = errorMessage.includes('fetch failed') ||
    errorMessage.includes('timeout') ||
    errorMessage.includes('econnrefused');
  const isTemporaryError = errorMessage.includes('rate limit') ||
    errorMessage.includes('503') ||
    errorMessage.includes('502');

  return maxRetries > 0 && (isNetworkError || isTemporaryError);
}

/**
 * Retry the current step with enhanced logic
 */
async function retryCurrentStep(
  step: FlowStep,
  error: Error,
  currentFlowFrame: FlowFrame,
  engine: Engine
): Promise<string> {
  const currentRetryCount = step.retryCount || 0;
  step.retryCount = currentRetryCount + 1;

  logger.info(`Retrying step ${step.id}, attempt ${step.retryCount}`);

  // Apply retry delay if specified
  if (step.retryDelay && step.retryDelay > 0) {
    await new Promise(resolve => setTimeout(resolve, step.retryDelay));
  }

  // Apply exponential backoff for network errors
  if (step.retryStrategy === 'exponential') {
    const delay = Math.min(1000 * Math.pow(2, currentRetryCount), 30000); // Max 30 seconds
    await new Promise(resolve => setTimeout(resolve, delay));
  }

  // Put the step back on the stack for retry
  currentFlowFrame.flowStepsStack.push(step);

  return `Retrying ${step.tool} (attempt ${step.retryCount})...`;
}

/**
 * Generate progressive help messages for repeated failures
 */
function generateProgressiveHelpMessage(step: FlowStep, error: Error, retryCount: number): string {
  const toolName = step.tool || 'tool';
  let message = `💡 **Retry Help** (Attempt ${retryCount}):\n\n`;

  if (retryCount === 2) {
    message += `The "${toolName}" operation failed again. Here are some things to check:\n`;
    message += `• Make sure your input data is complete and valid\n`;
    message += `• Check that all required fields are provided\n`;
    message += `• Verify the format matches what's expected\n\n`;
  } else if (retryCount === 3) {
    message += `We're seeing repeated issues with "${toolName}". Additional troubleshooting:\n`;
    message += `• Try using simpler or different input values\n`;
    message += `• Check if there are any special characters causing issues\n`;
    message += `• Consider contacting support if this persists\n\n`;
    message += `**Error details:** ${error.message}\n\n`;
  } else if (retryCount >= 4) {
    message += `This is attempt ${retryCount} for "${toolName}". Consider:\n`;
    message += `• Canceling this operation and trying a different approach\n`;
    message += `• Contacting technical support for assistance\n`;
    message += `• Checking system status or trying again later\n\n`;
  }

  return message;
}

// === ENHANCED STEP HANDLERS ===
async function handleToolStep(currentFlowFrame: FlowFrame, engine: Engine): Promise<string> {
  // Extract what we need from the currentFlowFrame
  const step = currentFlowFrame.flowStepsStack.pop()!; // This handler pops its own step
  const contextStack = currentFlowFrame.contextStack;
  const inputStack = currentFlowFrame.inputStack;
  const input = inputStack[inputStack.length - 1];
  const flowsMenu = engine.flowsMenu; // Access the global flows menu

  const startTime = Date.now();

  // Initialize retry count if not present
  if (step.retryCount === undefined) {
    step.retryCount = 0;
  }

  // Perform input validation before tool execution
  const validationResult = await performStepInputValidation(step, currentFlowFrame, engine);
  if (!validationResult.isValid) {
    // Handle validation failure with user-friendly retry
    return await handleValidationFailure(step, validationResult, currentFlowFrame, engine);
  }

  const outageWindow = openOutageWindow(engine.scheduledOutage);
  if (outageWindow) {
    const tool = engine.toolsRegistry.find((t: ToolDefinition) => t.id === step.tool || t.name === step.tool);
    if (engine.scheduledOutage!.tools.includes(String(tool?.id ?? step.tool))) {
      logger.warn(`Scheduled outage until ${outageWindow.end}: tool ${tool?.id ?? step.tool} in '${currentFlowFrame.flowName}' is not called; every flow ends`);
      throw new JSFEScheduledOutage(outageMessage(engine, outageWindow), String(tool?.id ?? step.tool));
    } else {
      // a tool the outage does not name runs
    }
  } else {
    // no outage window is open
  }

  try {
    logger.info(`Executing tool ${step.tool} (attempt ${step.retryCount + 1})`);

    // Rate limiting check
    checkRateLimit(engine, currentFlowFrame.userId, step.tool || '');

    const result = await generateToolCallAndResponse(engine, step.tool!, input, contextStack, currentFlowFrame.userId, currentFlowFrame.transaction.id, currentFlowFrame, step.args);
    const duration = Date.now() - startTime;

    // Log successful tool execution
    auditLogger.logToolExecution(step.tool!, input, result, duration, currentFlowFrame.userId, currentFlowFrame.transaction.id);

    // Add result to enhanced context stack with role information
    addToContextStack(
      contextStack,
      'tool',
      result,
      step.id,
      step.tool,
      { duration, status: 'success' }
    );
    inputStack.push(result);

    // Store result in named variable if specified
    if (step.variable && currentFlowFrame.variables !== undefined) {
      currentFlowFrame.variables[step.variable] = result;
      logger.info(`Stored tool result in variable '${step.variable}': ${typeof result === 'object' ? JSON.stringify(result) : result}`);
    }

    // Tools always auto-proceed - return result and let flow continue naturally
    logger.info(`Tool completed successfully, continuing to next step`);
    return typeof result === 'string' ? result : `Tool ${step.tool} executed successfully.`;

  } catch (error: any) {
    const duration = Date.now() - startTime;
    logger.warn(`Error executing tool ${step.tool}:`, error);
    logger.info(`Stack trace: ${error.stack}`);

    // Set the right most instance of 'Failed ...' in the tool's variable
    if (step.variable && currentFlowFrame.variables !== undefined) {
      // Find the right most instance of 'Failed ...' in the error message
      const errorMessage = error.message || 'Error: Unknown error';
      const rightIndex = errorMessage.lastIndexOf('Failed ');
      let errorMatch = null;
      if (rightIndex !== -1) {
        // Extract the error last instance of 'Failed ' occurrence including the 'Failed '
        errorMatch = errorMessage.substring(rightIndex);
      }
      if (errorMatch) {
        currentFlowFrame.variables[step.variable] = errorMatch;
      } else {
        currentFlowFrame.variables[step.variable] = errorMessage;
      }
      logger.info(`Stored tool error in variable '${step.variable}': ${currentFlowFrame.variables[step.variable]}`);
    }

    // Log tool error
    auditLogger.logToolError(step.tool!, input, error, duration, currentFlowFrame.userId, currentFlowFrame.transaction.id);

    // Enhanced retry logic: check if we should retry this step
    const shouldRetry = await shouldRetryStep(step, error, currentFlowFrame, engine) || (!step.onFail && generateSmartRetryDefaultOnFail(step, error, currentFlowFrame));
    // Default to 2 retries for a total of 3 attempts
    if (shouldRetry && step.retryCount < (step.maxRetries || 2)) {
      return await retryCurrentStep(step, error, currentFlowFrame, engine);
    }

    // Enhanced error handling: Check for explicit onFail or use smart default
    const effectiveOnFail = step.onFail; /*|| generateSmartDefaultOnFail(step, error, currentFlowFrame)*/

    if (effectiveOnFail) {
      logger.info(`Executing ${step.onFail ? 'explicit' : 'smart default'} onFail step for tool ${step.tool}`);

      // Handle array of onFail steps
      const onFailStep = Array.isArray(effectiveOnFail) ? effectiveOnFail[0] : effectiveOnFail;
      const callType = onFailStep.callType || (onFailStep.type === "FLOW" ? "replace" : undefined); // Default to replace for FLOW onFail

      // Extract parameters from the onFailStep definition (just like handleSubFlowStep)
      let flowParameters: Record<string, unknown> = {};
      if (onFailStep.parameters && typeof onFailStep.parameters === 'object') {
        const combinedVariables = {
          ...currentFlowFrame.variables,
          ...getEngineSessionVariables(engine, currentFlowFrame.contextStack)
        };
        // Interpolate parameters using current context
        flowParameters = interpolateObject(onFailStep.parameters, combinedVariables, {}, engine) as Record<string, unknown>;
        logger.debug(`Interpolated onFail flow parameters:`, flowParameters);
      }

      if (callType === "reboot") {
        // Clear ALL flows across ALL stacks and start completely fresh with the onFail flow
        logger.info(`Rebooted due to 'reboot' type of onFail step: ${onFailStep.id || onFailStep.name} in flow ${currentFlowFrame.flowName} for tool ${step.tool}`);

        // Clean up ALL existing flows across ALL stacks (using proven user exit pattern)
        const exitedFlows: string[] = [];
        while (engine.flowStacks.length > 0) {
          const poppedStack = engine.flowStacks.pop();
          if (!poppedStack || poppedStack.length === 0) {
            continue;
          }
          // Process all flows in this stack
          for (const flow of poppedStack) {
            TransactionManager.fail(flow.transaction, `Popped: ${flow?.flowName} due to 'reboot' type of onFail step: ${onFailStep.id || onFailStep.name} in flow ${flow?.flowName} for tool ${step.tool}`);
            exitedFlows.push(flow.flowName);
            auditLogger.logFlowExit(flow.flowName, currentFlowFrame.userId, flow.transaction.id, 'onFail_reboot');
          }
        }

        // Reset the stacks only — NOT the accumulated message buffer, so any
        // user-facing SAY emitted before the failure carries into the onFail
        // reboot target and is delivered with its output (same as the FLOW-step
        // reboot). The free initializeFlowStacks(engine) would also clear the
        // buffer via getAndClearAccumulatedMessages(). `discardSay: true` on the
        // onFail step opts out, as on a FLOW step.
        if (onFailStep.discardSay === true) {
          engine.resetFlowState();
          logger.info(`onFail reboot: discardSay, queued messages dropped`);
        } else {
          engine.initializeFlowStacks();
        }

        // Start the onFail flow as a new root flow
        if (onFailStep.type === "FLOW") {
          const rebootFlow = flowsMenu?.find(f => f.name === onFailStep.value || f.id === onFailStep.value);
          if (rebootFlow) {
            const transaction = TransactionManager.create(rebootFlow.name, 'reboot-recovery', currentFlowFrame.userId);

            const variables = getInitialVariables(engine, rebootFlow);
            Object.assign(variables, flowParameters); // Inject interpolated parameters

            pushToCurrentStack(engine, {
              flowName: rebootFlow.name,
              flowId: rebootFlow.id,
              flowVersion: rebootFlow.version,
              safetyRevision: rebootFlow.safetyRevision,
              flowStepsStack: cloneFlowValue(rebootFlow.steps).reverse(),
              contextStack: [{ role: 'user', content: input, timestamp: Date.now() }],
              inputStack: [input],
              variables: variables, // Fresh variables for reboot flow (with injected params)
              transaction,
              userId: currentFlowFrame.userId,
              startTime: Date.now()
            });
            auditLogger.logFlowStart(rebootFlow.name, input, currentFlowFrame.userId, transaction.id);
          } else {
            logger.error(`Reboot flow ${onFailStep.value} in onFail: ${onFailStep.id || onFailStep.name} not found in flows menu`);
          }
        } else {
          // Handle non-FLOW onFail steps in reboot mode
          currentFlowFrame.flowStepsStack = [onFailStep];
        }

        logger.info(`System completely rebooted due to onFail step for tool ${step.tool}. Exited flows: ${exitedFlows.join(', ')}`);
        return `System rebooted due to onFail step for tool ${step.tool}. Starting recovery flow ${onFailStep.name}`;

      } else if (callType === "replace") {
        logger.info(`Replacing current flow steps with onFail step(s) for tool ${step.tool}`);

        // Current behavior - replace remaining steps in current flow
        if (Array.isArray(effectiveOnFail)) {
          currentFlowFrame.flowStepsStack = effectiveOnFail;
        } else {
          currentFlowFrame.flowStepsStack = [effectiveOnFail];
        }

        // Inject parameters into current variables
        if (Object.keys(flowParameters).length > 0) {
          Object.assign(currentFlowFrame.variables, flowParameters);
        }

        return `Tool ${step.tool} failed, executing onFail step`;

      } else if (callType === "call") {
        logger.info(`Calling onFail step as sub-flow for tool ${step.tool}`);

        // New behavior - call onFail as sub-flow (preserves current flow)
        if (onFailStep.type === "FLOW") {
          // Push onFail flow as sub-flow. A FLOW step names its target in `value` (id or name), exactly
          // as the reboot path and handleFlowStep resolve it. This looked up `onFailStep.name` — a field
          // a FLOW step does not carry — so the handler was never found, nothing was logged, and the
          // flow simply continued past the failed tool.
          const target = onFailStep.value ?? onFailStep.name;
          const onFailFlow = flowsMenu?.find(f => f.id === target || f.name === target);
          if (!onFailFlow) {
            logger.error(`onFail flow ${target} (callType call) for tool ${step.tool} not found in flows menu`);
          }
          if (onFailFlow) {
            const transaction = TransactionManager.create(onFailFlow.name, 'onFail-recovery', currentFlowFrame.userId);

            const variables = { ...currentFlowFrame.variables }; // Inherit variables
            Object.assign(variables, flowParameters); // Inject interpolated parameters

            pushToCurrentStack(engine, {
              flowName: onFailFlow.name,
              flowId: onFailFlow.id,
              flowVersion: onFailFlow.version,
              safetyRevision: onFailFlow.safetyRevision,
              flowStepsStack: cloneFlowValue(onFailFlow.steps).reverse(),
              contextStack: [...currentFlowFrame.contextStack], // Inherit context
              inputStack: [...currentFlowFrame.inputStack],
              variables: variables,
              transaction,
              userId: currentFlowFrame.userId,
              startTime: Date.now()
            });
            auditLogger.logFlowStart(onFailFlow.name, input, currentFlowFrame.userId, transaction.id);
            return `Tool ${step.tool} failed, calling recovery flow ${onFailFlow.name}`;
          }
        } else {
          // Non-FLOW onFail runs NEXT. flowStepsStack is read with pop(), so the next step is pushed
          // (as a CASE branch and a tool retry are). This was unshift(), which put the onFail step at
          // the BOTTOM: it ran after every remaining step — a SAY arrived a turn late or never, and a
          // SET left the CALL-TOOL variable holding the error text while later steps read it.
          currentFlowFrame.flowStepsStack.push(onFailStep);
          return `Tool ${step.tool} failed, executing onFail step`;
        }
      } else {
        logger.info(`Adding non FLOW onFail step: ${onFailStep.id || onFailStep.name} to current flow stack for tool ${step.tool}`);
        // Non-FLOW onFail runs NEXT — push, not unshift (see the call-mode branch above).
        currentFlowFrame.flowStepsStack.push(onFailStep);
        return `Tool ${step.tool} failed, executing onFail step`;
      }
    }

    // CANCEL remaining steps if no effective onFail handler is available and tool failed
    if (!effectiveOnFail) {
      // Remove all remaining steps from the stack
      currentFlowFrame.flowStepsStack = [];
      logger.info(`Cancelling flow ${currentFlowFrame.flowName} due to unrecoverable error: ${error.message}`);
    }

    // No onFail handler available - use default error message
    const defaultMessage = getSystemMessage(engine, 'tool_failed', {
      toolName: step.tool,
      errorMessage: error.message
    });
    return defaultMessage;
  }
}

function handleSayStep(currentFlowFrame: FlowFrame, engine: Engine): null {
  // Extract what we need from the currentFlowFrame
  const step = currentFlowFrame.flowStepsStack.pop()!; // This handler pops its own step
  const contextStack = currentFlowFrame.contextStack;

  // Check for session language first, then fallback to engine language
  let lang = engine.language;
  lang = engine.getSessionLanguage() || lang;

  const message = (lang && step[`value_${lang}`]) || step.value || '';
  const interpolated = interpolateMessage(String(message), contextStack, currentFlowFrame?.variables, engine || undefined);
  logger.info(`SAY step executed (non-blocking): "${interpolated}"`);

  // Add assistant message to context stack
  addToContextStack(contextStack, 'assistant', interpolated, step.id);

  // Use global accumulation when engine is available
  if (engine && typeof engine.addAccumulatedMessage === 'function') {
    engine.addAccumulatedMessage(interpolated);
    logger.info(`SAY message globally accumulated.`);
    logger.debug(`Current globally accumulated messages: ${JSON.stringify(engine.globalAccumulatedMessages)}`);
  } else {
    // This case should ideally not happen in the main engine, but is a fallback.
    logger.warn(`Engine not available for SAY step. Message may be lost: "${interpolated}"`);
  }

  // Non-blocking: return null to continue processing next step
  return null;
}

// SAY-GET step: outputs all accumulated messages + waits for user input
function handleSayGetStep(currentFlowFrame: FlowFrame, engine: Engine): string | null {
  // IMPORTANT: Don't pop the step yet! We need to defer the pop until after user input is processed
  // This prevents the SAY-GET step from being lost during flow interruption/resumption
  const step = currentFlowFrame.flowStepsStack[currentFlowFrame.flowStepsStack.length - 1]; // Peek at step without popping
  const contextStack = currentFlowFrame.contextStack;

  // Check for session language first, then fallback to engine language
  let lang = engine.language;
  lang = engine.getSessionLanguage() || lang;

  const message = (lang && step[`value_${lang}`]) || step.value || '';
  const interpolated = interpolateMessage(String(message), contextStack, currentFlowFrame?.variables, engine || undefined);
  logger.info(`SAY-GET step executed (blocking): "${interpolated}"`);

  // Combine accumulated messages with current message
  let finalMessage = interpolated;

  // Use global accumulated messages (simplified - no local fallback)
  if (engine.hasAccumulatedMessages()) {
    const globalMessages = engine.getAndClearAccumulatedMessages!();
    logger.info(`SAY-GET retrieved ${globalMessages.length} globally accumulated messages.`);

    // Check if we have a tentative flow_init that should be dropped
    const hasTentativeFlowInit = engine.getTentativeFlowInit();

    if (hasTentativeFlowInit) {
      logger.info(`SAY-GET detected tentative flow_init, replacing with current message.`);

      // Clear the flag
      engine.setTentativeFlowInit(false);
      logger.debug(`SAY-GET cleared tentative flow_init flag.`);

      // Replace tentative flow_init with SAY messages only (guidance will be added by addFlowContextGuidance)
      if (globalMessages.length > 1) {
        // Drop the first message (tentative flow_init) and keep the rest (SAY messages)
        finalMessage = `${globalMessages.slice(1).join('\n\n')}\n\n${interpolated}`;
        logger.info(`SAY-GET combined ${globalMessages.length} messages, dropping tentative flow_init.`);
      } else {
        finalMessage = interpolated; // Only had flow_init, so just use current message
        logger.info(`SAY-GET replaced tentative flow_init with current message.`);
      }
    } else {
      finalMessage = `${globalMessages.join('\n\n')}\n\n${interpolated}`;
      logger.info(`SAY-GET combined ${globalMessages.length + 1} messages globally`);
    }
  }

  // Store the final message for future context pairing
  if (currentFlowFrame) {
    currentFlowFrame.lastSayMessage = finalMessage;

    // Add assistant message to context stack
    addToContextStack(contextStack, 'assistant', finalMessage, step.id);

    // If this step has a variable attribute, it expects user input to be stored in that variable
    if (step.variable) {
      currentFlowFrame.pendingVariable = step.variable;
      currentFlowFrame.pendingVariableContext = finalMessage; // Store question context for AI voice cleanup
      const asSpoken = sayGetAsSpoken(step, currentFlowFrame, engine);
      if (asSpoken) {
        currentFlowFrame.pendingVariableAsSpoken = true;
        logger.info(`SAY-GET step '${step.id}' keeps its answer as spoken (asSpoken)`);
      } else {
        delete currentFlowFrame.pendingVariableAsSpoken;
      }
      if (sayGetFlag(step, 'pii', currentFlowFrame, engine)) {
        currentFlowFrame.pendingVariablePii = true;
        logger.info(`SAY-GET step '${step.id}' awaits a sensitive answer (pii)`);
      } else {
        delete currentFlowFrame.pendingVariablePii;
      }
      logger.info(`SAY-GET step will store next user input in variable '${step.variable}' (step will be popped after input)`);

      // Expose digits setting to sessionContext.cargo for Twilio ConversationRelay integration. A string value holding a
      // {{path}} is filled from the flow's variables, as FLOW parameters are (paths, not expressions), so a generic step
      // can take e.g. its `complete` shapes from the calling flow; a step without templates is passed exactly as before.
      if (step.digits && engine.cargo) {
        engine.cargo.digits = JSON.stringify(step.digits).includes('{{')
          ? interpolateObject(step.digits, { ...currentFlowFrame.variables, ...getEngineSessionVariables(engine, currentFlowFrame.contextStack) }, {}, engine)
          : step.digits;
        logger.info(`SAY-GET step exposed digits setting to cargo: ${JSON.stringify(step.digits)}`);
      }

      // Enhanced user guidance: Add contextual help to SAY-GET messages that expect input
      const contextualMessage = addFlowContextGuidance(finalMessage, currentFlowFrame, engine);
      currentFlowFrame.lastSayMessage = contextualMessage;
      return contextualMessage;
    } else {
      // No variable to collect, pop the step now
      currentFlowFrame.flowStepsStack.pop();
    }
  }

  return finalMessage;
}

/**
 * A SAY-GET's `asSpoken`: `true`, or a condition evaluated against the flow's variables (so a worker flow can
 * switch it with a parameter). Anything else — absent, false, a condition that is false or fails — is false.
 */
function sayGetAsSpoken(step: FlowStep, frame: FlowFrame, engine: Engine): boolean {
  return sayGetFlag(step, 'asSpoken', frame, engine);
}

/**
 * A SAY-GET flag (`asSpoken`, `pii`): `true`, or a condition evaluated against the flow's variables (so a worker flow
 * can switch it with a parameter). Anything else — absent, false, a condition that is false or fails — is false.
 */
function sayGetFlag(step: FlowStep, name: 'asSpoken' | 'pii', frame: FlowFrame, engine: Engine): boolean {
  const flag = step[name];
  if (flag === true) {
    return true;
  } else if (typeof flag === 'string' && flag.trim() !== '') {
    try {
      return evaluateSafeCondition(flag, frame.variables || {}, engine);
    } catch (error: any) {
      logger.warn(`SAY-GET '${step.id}': ${name} condition failed, treated as false: ${error.message}`);
      return false;
    }
  } else {
    return false;
  }
}

// Add contextual guidance to SAY messages when user input is expected
function addFlowContextGuidance(message: string, flowFrame: FlowFrame, engine: Engine): string {
  // Check if guidance is disabled OR commands are disabled
  if (!engine.guidanceConfig?.enabled || engine.getEnabledCommands().length === 0) {
    return message;
  }

  // Check if this flow frame was just resumed - if so, skip regular guidance since
  // consolidated resumption guidance was already provided
  if (flowFrame.justResumed === true) {
    flowFrame.justResumed = false; // Clear the flag after first use
    return message;
  }

  const config = engine.guidanceConfig;

  // Use root flow name for guidance context (first flow in stack)
  const currentStack = getCurrentStack(engine);
  const rootFlow = currentStack && currentStack.length > 0 ? currentStack[0] : null;
  const flowName = rootFlow?.flowName || flowFrame.flowName; // Fallback to current if no root

  // Determine context type
  let contextType: 'general' | 'payment';
  if (config.contextSelector === 'auto') {
    const isFinancialFlow = flowName.toLowerCase().includes('payment') ||
      flowName.toLowerCase().includes('transfer') ||
      flowName.toLowerCase().includes('financial');
    contextType = isFinancialFlow ? 'payment' : 'general';
  } else {
    contextType = config.contextSelector || 'general';
  }

  let guidance = '';

  // Get guidance message
  if (config.guidanceMessages) {
    // Check if it's multi-language format (has language keys like 'en', 'es')
    // Check for session language first, then fallback to engine language
    let language = engine.language || 'en';
    language = engine.getSessionLanguage() || language;

    // Check if guidanceMessages has language properties (multi-language format)
    if (typeof config.guidanceMessages === 'object' &&
      (config.guidanceMessages as any)[language] &&
      typeof (config.guidanceMessages as any)[language] === 'object') {
      // Multi-language format: { en: { general: "...", payment: "..." }, es: { ... } }
      const languageMessages = (config.guidanceMessages as MessageRegistry)[language];
      guidance = languageMessages?.[contextType] || '';
    } else if (typeof config.guidanceMessages === 'object' &&
      (config.guidanceMessages as any)[contextType] &&
      typeof (config.guidanceMessages as any)[contextType] === 'string') {
      // Single-language format: { general: "...", payment: "..." }
      guidance = (config.guidanceMessages as any)[contextType];
    }
  }

  // Fallback to centralized messaging system if no custom guidance found
  if (!guidance) {
    // Try centralized messaging system first
    const messageId = contextType === 'payment' ? 'flow_help_payment' : 'flow_help_general';
    guidance = getSystemMessage(engine, messageId, {
      flowName,
      flowPrompt: getFlowPrompt(engine, flowName)
    });

    // If still no guidance from system messages, try command-based fallback
    if (!guidance) {
      // Generate dynamic guidance messages based on enabled commands
      let availableOptions: string[] = [];

      if (engine.isCommandEnabled('cancel')) {
        availableOptions.push("'cancel flow'");
      }
      if (engine.isCommandEnabled('help')) {
        availableOptions.push("'help'");
      }
      if (engine.isCommandEnabled('status')) {
        availableOptions.push("'status'");
      }

      if (availableOptions.length > 0) {
        guidance = `Type ${availableOptions.join(' or ')} for options.`;
      }
    }

    // If no guidance found, leave guidance empty - respect implementer's intent!
    // DO NOT force "Continue with your response" - that's unwanted prompt injection!
  }

  // Apply template interpolation to guidance if needed
  if (guidance && guidance.includes('{{')) {
    guidance = guidance.replace(/\{\{([^}]+)\}\}/g, (match, key) => {
      const context: any = {
        flowName,
        flowPrompt: getFlowPrompt(engine, flowName),
        message
      };
      return context[key] || match;
    });
  }

  // If no guidance content, return original message (respect implementer's intent for no prompts)
  if (!guidance || guidance.trim() === '') {
    return message;
  }

  // Apply integration mode
  switch (config.mode) {
    case 'none':
      return message;

    case 'prepend':
      const separator = config.separator || '\n\n';
      return guidance + separator + message;

    case 'append':
      const appendSeparator = config.separator || '\n\n';
      return message + appendSeparator + guidance;

    case 'template':
      if (config.template) {
        return config.template
          .replace(/\{\{message\}\}/g, message)
          .replace(/\{\{guidance\}\}/g, guidance)
          .replace(/\{\{flowName\}\}/g, flowName);
      }
    // Fall through to append if no template provided

    default:
      const defaultSeparator = config.separator || '\n\n';
      return message + defaultSeparator + guidance;
  }
}

function handleSetStep(currentFlowFrame: FlowFrame, engine: Engine): string {
  // Extract what we need from the currentFlowFrame
  const step = currentFlowFrame.flowStepsStack.pop()!; // This handler pops its own step

  if (!step.variable || step.value === undefined) {
    throw new Error(`SET step requires both 'variable' and 'value' attributes`);
  }

  // Support interpolation in SET values
  // Use JavaScript evaluation context for security - strings will be properly quoted
  let interpolatedValue: unknown;
  try {
    interpolatedValue = typeof step.value === 'string'
      ? evaluateExpression(step.value, currentFlowFrame?.variables || {}, [], {
        securityLevel: 'basic',
        context: 'javascript-evaluation', // Force JavaScript context for SET values
        returnType: 'auto',
        throwOnError: true
      }, engine)
      : step.value;
  } catch (error: any) {
    if (step.requireTrue === true) {
      interpolatedValue = undefined; // a required step that threw is reported as the required step it is (below)
    } else if (error instanceof Error && error.name === 'JSFEStepExpressionFailed') {
      error.message = `SET step ${step.id || ''} in ${currentFlowFrame?.flowName || ''}: ${error.message}`; // names the failing step for the host's log
      throw error;
    } else {
      throw error;
    }
  }

  if (step.requireTrue === true && interpolatedValue !== true) {
    const error = new Error(`Required SET step ${step.id || ''} did not complete successfully`);
    error.name = 'JSFERequiredSetFailed';
    throw error;
  }
  if (currentFlowFrame && currentFlowFrame.variables !== undefined) {
    currentFlowFrame.variables[step.variable] = interpolatedValue;
    logger.info(`SET step: stored '${interpolatedValue}' in variable '${step.variable}'`);
  }

  return `Variable '${step.variable}' set to '${interpolatedValue}'`;
}

async function handleSwitchStep(currentFlowFrame: FlowFrame, engine: Engine): Promise<string> {
  // Extract what we need from the currentFlowFrame
  const step = currentFlowFrame.flowStepsStack.pop()!; // This handler pops its own step

  if (!step.variable || !step.branches) {
    throw new Error(`SWITCH step requires both 'variable' and 'branches' attributes`);
  }

  // Get the variable value to switch on
  let switchValue = currentFlowFrame.variables ? currentFlowFrame.variables[step.variable] : undefined;

  // Handle user input wrapper objects
  if (isUserInputVariable(switchValue)) {
    switchValue = (switchValue as Record<string, unknown>).value;
  }

  logger.info(`SWITCH step: evaluating variable '${step.variable}' with value '${switchValue}'`);

  // Find the matching branch (exact value matching only)
  let selectedStep: FlowStep | null = null;
  let selectedBranch: string | null = null;

  // SWITCH now supports exact value matching for strings, booleans, and numbers
  // For conditional logic, use the CASE step instead
  if (switchValue !== undefined && step.branches[String(switchValue)]) {
    selectedStep = step.branches[String(switchValue)];
    selectedBranch = String(switchValue);
    logger.info(`SWITCH: selected exact match branch '${switchValue}' (converted to string key '${String(switchValue)}')`);
  }

  // If no exact match found, use default
  if (!selectedStep && step.branches.default) {
    selectedStep = step.branches.default;
    selectedBranch = 'default';
    logger.info(`SWITCH: using default branch (no exact match for '${switchValue}')`);
  }

  // If still no match, throw error
  if (!selectedStep) {
    const errorMessage = getSystemMessage(engine, 'switch_no_branch_found', { switchValue });
    throw new Error(errorMessage);
  }

  // SWITCH branches must contain exactly ONE step, not arrays
  // If multiple steps are needed, use a FLOW step that references a sub-flow
  logger.info(`SWITCH: executing step ${selectedStep.id || selectedStep.type} in branch '${selectedBranch}'`);

  // Add the branch step to the current flow frame's stack
  // This integrates properly with the playFlowFrame architecture
  currentFlowFrame.flowStepsStack.push(selectedStep);

  logger.info(`SWITCH: added branch step to stack. currentFlowFrame.flowStepsStack.length: ${currentFlowFrame.flowStepsStack.length}`);

  // Return message indicating which branch was selected
  return `SWITCH executed branch '${selectedBranch}', added step '${selectedStep.id || selectedStep.type}' to flow`;
}

async function handleCaseStep(currentFlowFrame: FlowFrame, engine: Engine): Promise<string> {
  // Extract what we need from the currentFlowFrame
  const step = currentFlowFrame.flowStepsStack.pop()!; // This handler pops its own step

  if (!step.branches) {
    throw new Error(`CASE step requires 'branches' attribute`);
  }

  logger.info(`CASE step: evaluating conditions`);

  // Find the matching branch by evaluating conditions
  let selectedStep: FlowStep | null = null;
  let selectedBranch: string | null = null;

  // Use _branchOrder if available to guarantee correct evaluation order.
  // DynamoDB Maps are unordered — without _branchOrder, Object.keys/entries
  // may return branches in arbitrary order after deserialization.
  const branchKeys = step._branchOrder || Object.keys(step.branches);
  if (!step._branchOrder) {
    logger.warn(`CASE step "${step.id}": missing _branchOrder — branch evaluation order may be incorrect after deserialization`);
  }

  // Try condition-based matching (CASE only supports conditions, no variable matching)
  for (const branchKey of branchKeys) {
    if (branchKey === 'default') continue; // Skip default, handle later

    const branchStep = step.branches[branchKey];
    if (!branchStep) {
      logger.warn(`CASE: _branchOrder references missing branch '${branchKey}' — skipping`);
      continue;
    }

    // Check if this is a condition branch
    if (branchKey.startsWith('condition:')) {
      const condition = branchKey.slice(10); // Remove 'condition:' prefix
      logger.info(`CASE: evaluating condition '${condition}'`);

      try {
        // Evaluate the condition expression
        const conditionResult = evaluateSafeCondition(condition, currentFlowFrame.variables || {}, engine);
        logger.info(`CASE: condition '${condition}' evaluated to: ${conditionResult}`);

        if (conditionResult) {
          selectedStep = branchStep;
          selectedBranch = branchKey;
          logger.info(`CASE: selected condition branch '${branchKey}'`);
          break;
        }
      } catch (error: any) {
        logger.warn(`CASE: condition evaluation failed for '${condition}':`, error.message);
        continue; // Try next condition
      }
    } else {
      // CASE step only supports condition branches, warn about invalid branches
      logger.warn(`CASE: ignoring non-condition branch '${branchKey}' - CASE step only supports 'condition:' branches and 'default'`);
    }
  }

  // If no match found, use default
  if (!selectedStep && step.branches.default) {
    selectedStep = step.branches.default;
    selectedBranch = 'default';
    logger.info(`CASE: using default branch (no conditions matched)`);
  }

  // If still no match, throw error
  if (!selectedStep) {
    throw new Error(`CASE step: no conditions matched and no default branch provided`);
  }

  // CASE branches must contain exactly ONE step, not arrays
  // If multiple steps are needed, use a FLOW step that references a sub-flow
  logger.info(`CASE: executing step ${selectedStep.id || selectedStep.type} in branch '${selectedBranch}'`);

  // Add the branch step to the current flow frame's stack
  // This integrates properly with the playFlowFrame architecture
  currentFlowFrame.flowStepsStack.push(selectedStep);

  logger.info(`CASE: added branch step to stack. currentFlowFrame.flowStepsStack.length: ${currentFlowFrame.flowStepsStack.length}`);

  // Return message indicating which branch was selected
  return `CASE executed branch '${selectedBranch}', added step '${selectedStep.id || selectedStep.type}' to flow`;
}

function handleReturnStep(currentFlowFrame: FlowFrame, engine: Engine): string {
  // Extract what we need from the currentFlowFrame
  const step = currentFlowFrame.flowStepsStack.pop()!; // This handler pops its own step

  // Declared outcome (see FlowOutcome) — applies to the flow executing this RETURN;
  // parent flows it terminates finalize with their own (usually absent) declaration.
  if (step.outcome !== undefined) {
    currentFlowFrame.declaredOutcome = resolveDeclaredOutcome(step, currentFlowFrame, engine);
  }

  // Evaluate the value expression if provided
  let returnValue: unknown = '';
  if (step.value !== undefined) {
    // Use JavaScript evaluation context for expressions (like SET handler)
    returnValue = typeof step.value === 'string'
      ? evaluateExpression(step.value, currentFlowFrame?.variables || {}, [], {
        securityLevel: 'basic',
        context: 'javascript-evaluation', // Force JavaScript context for RETURN values
        returnType: 'auto'
      }, engine)
      : step.value;
    logger.info(`RETURN step: evaluated value expression '${step.value}' to '${returnValue}'`);
  } else {
    logger.info(`RETURN step: no value expression provided, returning empty string`);
  }

  // `keepSay: true` delivers the SAY text queued before this RETURN — in this flow or one that rebooted into
  // it — ahead of the value. Default (as before): initializeFlowStacks below clears the buffer, so queued text
  // is not delivered. An empty value still hands the turn to the host, with or without keepSay; the tentative
  // flow_init placeholder is never delivered.
  if (step.keepSay === true) {
    const value = String(returnValue);
    let pending: string[] = engine.hasAccumulatedMessages() ? engine.getAndClearAccumulatedMessages!() : [];
    if (engine.getTentativeFlowInit() && pending.length > 0) {
      pending = pending.slice(1);
      engine.setTentativeFlowInit(false);
    }
    if (value && pending.length > 0) {
      returnValue = [...pending, value].join('\n\n');
      logger.info(`RETURN step: keepSay, delivering ${pending.length} queued message(s) ahead of the value`);
    } else {
      logger.info(`RETURN step: keepSay, nothing delivered (${pending.length} queued, empty value: ${!value})`);
    }
  } else {
    logger.debug(`RETURN step: queued messages, if any, are not delivered (no keepSay)`);
  }

  // Terminate all flows by clearing all stacks
  logger.info(`RETURN step: terminating all flows`);
  while (engine.flowStacks.length > 0) {
    const poppedStack = engine.flowStacks.pop();
    if (poppedStack && poppedStack.length > 0) {
      for (const flow of poppedStack) {
        finalizeFlowTransaction(engine, flow, 'return');
        auditLogger.logFlowExit(flow.flowName, currentFlowFrame.userId, flow.transaction.id, 'return_step');
      }
    }
  }

  // Re-initialize the flow stacks to ensure clean state
  initializeFlowStacks(engine);

  // Return the evaluated value as string
  return String(returnValue);
}

async function handleDispatchStep(currentFlowFrame: FlowFrame, engine: Engine): Promise<string> {
  const pending = currentFlowFrame.flowStepsStack[currentFlowFrame.flowStepsStack.length - 1];
  if (pending.onResponse === 'continue') {
    // Detection precedes any pop, declaration, transaction finalization or state reset.
    // A model error leaves this live continuation available to the caller's error policy.
    const matched = engine.dispatchIfMatched ? await engine.dispatchIfMatched(currentFlowFrame,pending) : false;
    if (!matched) currentFlowFrame.flowStepsStack.pop();
    return '';
  }
  return terminateForDispatch(currentFlowFrame,engine);
}

/**
 * The global exit (owner 2026-11-11). The flow that answers a caller who exits, after every flow has ended: the
 * system set's `global-exit`, or the tenant flow that `wraps` it. It receives the outcome in force before the flows ended, so
 * a caller who leaves after being served is thanked. Null when the set has neither a wrapper nor `global-exit`: the generic reply answers.
 */
export const GLOBAL_EXIT_FLOW = 'global-exit';
function globalExitStart(engine: Engine): { flow: string; arguments: Record<string, unknown> } | null {
  const menu = engine.flowsMenu || [];
  // What the waiting stack declared about leaving (shared workers' own parameters), nearest frame first: an exit destination
  // other than the default (cancel_flow, e.g. the retry menu's) is the flow's own exit and starts as its local exit did; the
  // question's exit_context (ask-choice, forms) tells contact-support what the caller needed help with.
  const frames = [...(engine.flowStacks[engine.flowStacks.length - 1] || [])].reverse();
  const declared = (name: string) => frames.map(f => (f as any)?.variables?.[name]).find(v => typeof v === 'string' && v.trim()) as string | undefined;
  const cancelFlow = declared('cancel_flow');
  if (cancelFlow && cancelFlow !== 'contact-support' && menu.some(f => f.id === cancelFlow || f.name === cancelFlow)) {
    return { flow: cancelFlow, arguments: {} };
  } else {
    // no declared destination of its own: the global exit
  }
  const base = menu.find(f => f.id === GLOBAL_EXIT_FLOW);
  const wrapper = base ? menu.find(f => f.wraps === base.id || f.wraps === base.name) : undefined;
  // The default answers on its own (1.52.0); a set without `global-exit` keeps the generic reply.
  const flow = wrapper || base;
  const context = declared('exit_context'), contextEs = declared('exit_context_es');
  return flow ? { flow: flow.id, arguments: { exit_outcome: outcomeInForce(engine)?.outcome || '', ...(context ? { support_context: context, support_context_es: contextEs || context } : {}) } } : null;
}

/**
 * Keypad 9 switches a call to text (owner 2026-10-31, global since 1.42.0), as keypad 8 changes the language in the host: a call,
 * the whole answer "9", a caller number that can take texts, the set has `switch-to-text`, and the waiting question neither
 * declares a choice for 9 nor asks for an amount (ask-choice `amount`). The flows end and `switch-to-text` starts.
 */
const TEXT_SWITCH_FLOW = 'switch-to-text';
function textSwitchStart(input: string, frame: FlowFrame | undefined, engine: Engine): { flow: string; arguments: Record<string, unknown> } | null {
  const cargo: any = engine.cargo || {};
  if (!cargo.voice || String(input ?? '').trim().replace(/[.,!?;:]+$/, '') !== '9') return null;
  else if (!callerTextNumber(cargo)) return null;
  else if (!(engine.flowsMenu || []).some(f => f.id === TEXT_SWITCH_FLOW)) return null;
  else if (frame?.variables?.amount === true || frame?.variables?.amount === 'true') return null;
  else if (declaresChoiceFor(frame, p => String(p).trim() === '9')) return null;
  else return { flow: TEXT_SWITCH_FLOW, arguments: {} };
}

/**
 * What the process does, for the reply ranker's `concern` ('' offers nothing): the step's responseConcern rendered in the step's
 * scope, or (responseConcernForm) the user_description of the nearest form in that form's chain that declares one, rendered with
 * the engine's own {{...}} expressions and that form's data and values in scope, in the session language.
 */
function renderConcern(declaration: any, frame: FlowFrame, engine: Engine): string {
  if (declaration?.concernForm) {
    const formId = interpolateMessage(declaration.concernForm, frame.contextStack, frame.variables, engine).trim();
    const es = (engine.getSessionLanguage() || engine.language || 'en') === 'es';
    const source = formUserDescriptionSource(engine.cargo, formId, es);
    const state = source ? (engine.cargo as any)?.forms?.[source.form] : null;
    if (!source || !state) return '';
    // Every input the form declares is in scope ('' until answered), so an expression over a value not given yet reads ''.
    const declared: Record<string, unknown> = {};
    for (const spec of state.specs || []) for (const name of [spec?.name, ...((spec?.any_of || []).map((i: any) => i?.name))]) if (typeof name === 'string' && name) declared[name] = '';
    return interpolateMessage(source.text, frame.contextStack, { ...declared, ...(state.data || {}), ...(state.values || {}) }, engine).replace(/\s+/g, ' ').trim();
  } else if (declaration?.concern) {
    return interpolateMessage(declaration.concern, frame.contextStack, frame.variables, engine).trim();
  } else {
    return '';
  }
}

/** Whether the question waiting in this frame declares a choice (its key or a phrase) that this test accepts. */
function declaresChoiceFor(frame: FlowFrame | undefined, test: (p: string) => boolean): boolean {
  const choices = frame?.variables?.choices;
  return Array.isArray(choices) && choices.some((c: any) => c && [c.key, ...(Array.isArray(c.phrases) ? c.phrases : [])].some(p => typeof p === 'string' || typeof p === 'number' ? test(String(p)) : false));
}

/** Whether the question waiting in this frame declares its own choice for an exit word: that choice takes the answer. */
function declaresExitChoice(frame: FlowFrame | undefined): boolean {
  return declaresChoiceFor(frame, p => isGlobalExit(p));
}

/**
 * A scheduled outage (engine.scheduledOutage): while a window is open, a flow it names never starts and a tool it names is
 * never called; the turn ends every flow and answers the window's message (message_es in a Spanish session). Windows are
 * absolute ISO times with their offset, so an outage switches itself on and off; outside every window nothing changes.
 */
export interface ScheduledOutageWindow { start: string; end: string; message: string; message_es?: string }
export interface ScheduledOutage { windows: ScheduledOutageWindow[]; flows: string[]; tools: string[] }

/** The outage as given, validated: a malformed one throws, so a typo is never a window that silently never opens. */
export function validateScheduledOutage(value: any): ScheduledOutage {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('scheduledOutage must be an object {windows, flows, tools}');
  if (!Array.isArray(value.windows) || !value.windows.length) throw new Error('scheduledOutage.windows must be a non-empty list');
  const stamped = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;
  const windows = value.windows.map((w: any, i: number) => {
    if (!w || typeof w !== 'object') throw new Error(`scheduledOutage.windows[${i}] must be an object`);
    for (const k of ['start', 'end']) {
      if (typeof w[k] !== 'string' || !stamped.test(w[k]) || Number.isNaN(Date.parse(w[k]))) throw new Error(`scheduledOutage.windows[${i}].${k} must be an ISO time with its offset (e.g. 2026-11-11T22:30:00-08:00)`);
    }
    if (Date.parse(w.end) <= Date.parse(w.start)) throw new Error(`scheduledOutage.windows[${i}] ends before it starts`);
    if (typeof w.message !== 'string' || !w.message.trim()) throw new Error(`scheduledOutage.windows[${i}].message must be a non-empty string`);
    if (w.message_es !== undefined && (typeof w.message_es !== 'string' || !w.message_es.trim())) throw new Error(`scheduledOutage.windows[${i}].message_es must be a non-empty string when given`);
    return Object.freeze({ start: w.start, end: w.end, message: w.message.trim(), ...(w.message_es !== undefined ? { message_es: w.message_es.trim() } : {}) });
  });
  for (const k of ['flows', 'tools']) {
    if (!Array.isArray(value[k]) || value[k].some((x: any) => typeof x !== 'string' || !x)) throw new Error(`scheduledOutage.${k} must be a list of ids`);
  }
  return Object.freeze({ windows: Object.freeze(windows), flows: Object.freeze([...value.flows]), tools: Object.freeze([...value.tools]) }) as ScheduledOutage;
}

/** The window open at `now`, or null. */
export function openOutageWindow(outage: ScheduledOutage | null, now: number = Date.now()): ScheduledOutageWindow | null {
  if (!outage) return null;
  else return outage.windows.find(w => Date.parse(w.start) <= now && now < Date.parse(w.end)) || null;
}

/** The open window's message in the session's language. */
function outageMessage(engine: Engine, window: ScheduledOutageWindow): string {
  const es = String(engine.getSessionLanguage() || engine.language || 'en').toLowerCase().startsWith('es');
  return es && window.message_es ? window.message_es : window.message;
}

/** Thrown by a tool step the open window names; processActivity ends every flow and answers the message. */
class JSFEScheduledOutage extends Error {
  constructor(public readonly reply: string, tool: string) { super(`Scheduled outage: tool ${tool} is not called`); this.name = 'JSFEScheduledOutage'; }
}

/** Every flow ends for the outage, each transaction failed (nothing it started can finish now). */
function endFlowsForOutage(engine: Engine, userId: string): void {
  while (engine.flowStacks.length > 0) {
    for (const flow of engine.flowStacks.pop() || []) {
      TransactionManager.fail(flow.transaction, 'scheduled_outage');
      auditLogger.logFlowExit(flow.flowName, userId, flow.transaction.id, 'scheduled_outage');
    }
  }
  initializeFlowStacks(engine);
}

/** Every flow ends (finalized, audited with `reason`), with no outcome declared: the flow started next declares its own. */
function endFlowsFor(currentFlowFrame: FlowFrame, engine: Engine, reason: string): void {
  while (engine.flowStacks.length > 0) {
    const poppedStack = engine.flowStacks.pop();
    for (const flow of poppedStack || []) {
      finalizeFlowTransaction(engine, flow, 'return');
      auditLogger.logFlowExit(flow.flowName, currentFlowFrame.userId, flow.transaction.id, reason);
    }
  }
  initializeFlowStacks(engine);
}

/** The whole answer is the global exit: every flow ends as a withdrawal does, before any reader or the reply ranker sees it. */
function terminateForExit(currentFlowFrame: FlowFrame, engine: Engine): void {
  currentFlowFrame.declaredOutcome = { outcome: 'user_aborted', reason: 'exit_requested' };
  while (engine.flowStacks.length > 0) {
    const poppedStack = engine.flowStacks.pop();
    for (const flow of poppedStack || []) {
      finalizeFlowTransaction(engine, flow, 'return');
      auditLogger.logFlowExit(flow.flowName, currentFlowFrame.userId, flow.transaction.id, 'exit_requested');
    }
  }
  initializeFlowStacks(engine);
}

/** A withdrawn request ends as a RETURN does: the DISPATCH step is consumed and every flow finalizes and ends. */
function terminateForAbort(currentFlowFrame: FlowFrame, engine: Engine): void {
  const step = currentFlowFrame.flowStepsStack.pop()!;
  // The caller chose to stop: `user_aborted`, whatever the step declared for an unanswered question; its reason says where.
  const declared = step.outcome !== undefined ? resolveDeclaredOutcome(step, currentFlowFrame, engine) : currentFlowFrame.declaredOutcome;
  currentFlowFrame.declaredOutcome = { outcome: 'user_aborted', reason: declared?.reason || 'request_withdrawn' };
  while (engine.flowStacks.length > 0) {
    const poppedStack = engine.flowStacks.pop();
    for (const flow of poppedStack || []) {
      finalizeFlowTransaction(engine, flow, 'return');
      auditLogger.logFlowExit(flow.flowName, currentFlowFrame.userId, flow.transaction.id, 'request_withdrawn');
    }
  }
  initializeFlowStacks(engine);
}

/**
 * The exchange a flow's reply answered, for intent detection when the reply ranker sends the reply on (owner 2026-11-15):
 * the caller's previous words and what the flow said after them: the engine's record of the last turn answered in a flow,
 * else the active frames' context, oldest first.
 * Intent detection otherwise reads lastChatTurn, which holds no turn said inside a flow, so a reply that named something
 * from the flow's own list ("y un ..., ¿en cuánto está?" at a product list) was judged with no conversation at all.
 */
function flowExchangeBefore(engine: Engine, input: string): { user?: ContextEntry; assistant?: ContextEntry } {
  // The engine records each turn answered inside a flow; the frames that said it may have ended since.
  const recorded = (engine as any).sessionContext?.lastFlowTurn as { user?: ContextEntry; assistant?: ContextEntry } | undefined;
  if (recorded?.assistant) return { ...(recorded.user ? { user: { ...recorded.user } } : {}), assistant: { ...recorded.assistant } };
  else { /* a session from before lastFlowTurn: read the active frames */ }
  const entries = engine.flowStacks.flat().flatMap(frame => frame.contextStack || [])
    .filter(e => (e.role === 'user' || e.role === 'assistant') && typeof e.content === 'string' && e.content.trim())
    .map((e, i) => ({ e, i })).sort((a, b) => (a.e.timestamp - b.e.timestamp) || (a.i - b.i)).map(x => x.e);
  // this turn's reply is already recorded as the frame's latest user entry
  if (entries.length && entries[entries.length - 1].role === 'user' && String(entries[entries.length - 1].content) === input) {
    entries.pop();
  } else {
    // not recorded yet
  }
  const said: string[] = [];
  while (entries.length && entries[entries.length - 1].role === 'assistant') said.unshift(String(entries.pop()!.content));
  const user = entries.length ? entries[entries.length - 1] : undefined;
  const now = Date.now();
  return {
    ...(user ? { user: { role: 'user', content: String(user.content), timestamp: user.timestamp } } : {}),
    ...(said.length ? { assistant: { role: 'assistant', content: said.join('\n\n'), timestamp: now } } : {})
  };
}

function terminateForDispatch(currentFlowFrame: FlowFrame, engine: Engine): string {
  // DISPATCH = forget every flow and treat THIS turn's input as if no flow had been active:
  // processActivity runs intent detection on the input the turn started with (never a flow
  // variable a step may have rewritten). It resets ALL engine flow state — every stack, the
  // queued messages and the tentative flow_init flag — so nothing said by the ended flows is
  // delivered. The ended flows finalize as any terminating flow does, so an outcome they
  // declared — on this DISPATCH step itself or earlier — is stamped (endedBy 'dispatch').
  // processActivity keeps that outcome when intent detection matches no flow (the flows'
  // ending stands) and swallows it when a flow matches (the user is being served). Tool calls
  // already attempted this turn stay recorded (lastTurnToolCalls) — the host must still see them.
  const step = currentFlowFrame.flowStepsStack.pop()!; // This handler pops its own step
  const fromFlow = currentFlowFrame.flowName;

  if (step.outcome !== undefined) {
    currentFlowFrame.declaredOutcome = resolveDeclaredOutcome(step, currentFlowFrame, engine);
  } else {
    // no outcome on the DISPATCH step — any earlier declaration on this frame stands
  }

  // Bottom frames first, the dispatching frame last: when several declared, the dispatching
  // flow's own declaration is the one the host sees (as RETURN's last-stamp-wins does).
  const exitedFlows: string[] = [];
  for (const stack of engine.flowStacks) {
    for (const flow of stack) {
      if (flow.declaredOutcome) {
        finalizeFlowTransaction(engine, flow, 'dispatch');
      } else if (currentFlowFrame.declaredOutcome?.outcome === 'pending') {
        TransactionManager.yield(flow.transaction);
      } else {
        TransactionManager.fail(flow.transaction, `Dispatched: flow ended by DISPATCH in ${fromFlow}`);
      }
      exitedFlows.push(flow.flowName);
      auditLogger.logFlowExit(flow.flowName, currentFlowFrame.userId, flow.transaction.id, 'dispatch_step');
    }
  }

  engine.resetFlowState();
  engine.pendingDispatchFrom = fromFlow;

  logger.info(`DISPATCH step in '${fromFlow}': ended flows [${exitedFlows.join(', ')}]; this turn's input goes to intent detection.`);
  return '';
}

function handleEndStep(currentFlowFrame: FlowFrame): string {
  // END = return from the CURRENT flow only (a functional `return`), in contrast
  // to RETURN which terminates ALL flows (effectively an EXIT). Clearing this
  // frame's remaining steps lets the playFlowFrame loop's normal completion path
  // pop the frame, flush any pending accumulated messages (and drop the tentative
  // flow_init), and resume the parent flow if there is one. So END inherits all
  // of that behavior for free. No value is evaluated — variables are already
  // shared with the parent flow.
  const flowName = currentFlowFrame.flowName;
  currentFlowFrame.flowStepsStack.length = 0;
  logger.info(`END step: ending flow '${flowName}', returning control to the parent flow (if any).`);
  return `Flow '${flowName}' ended`;
}

async function handleSubFlowStep(currentFlowFrame: FlowFrame, engine: Engine): Promise<string> {
  try {
    logger.info(`Handling sub-flow step in flow: ${currentFlowFrame.flowName}`);

    // Extract what we need from the currentFlowFrame
    const step = currentFlowFrame.flowStepsStack.pop()!; // This handler pops its own step
    const input = currentFlowFrame.inputStack[currentFlowFrame.inputStack.length - 1];
    const flowsMenu = engine.flowsMenu; // Access the global flows menu

    // Get raw flow name, then interpolate if it contains template syntax
    const rawFlowName = step.value || step.name;
    const subFlowName = rawFlowName && rawFlowName.includes('{{')
      ? interpolateMessage(rawFlowName, currentFlowFrame.contextStack, currentFlowFrame.variables, engine)
      : rawFlowName;

    logger.debug(`Sub-flow name resolution: raw="${rawFlowName}" -> interpolated="${subFlowName}"`);

    const subFlow = flowsMenu?.find(f => f.name === subFlowName || f.id === subFlowName);

    if (!subFlow) {
      logger.warn(`Sub-flow not found: ${subFlowName}`);
      return getSystemMessage(engine, 'subflow_not_found', { subFlowName });
    }

    const callType = step.callType || "call"; // Default to normal sub-flow call

    // === PARAMETER HANDLING ===
    // Extract parameters from the step definition
    let flowParameters: Record<string, unknown> = {};
    // `parameters` is an object of named values, or one "{{variable}}" that holds such an object (a menu's pick passes the arguments read
    // from the caller's words to whatever flow it starts).
    if (step.parameters && (typeof step.parameters === 'object' || typeof step.parameters === 'string' && /^\{\{[^{}]+\}\}$/.test(step.parameters.trim()))) {
      logger.info(`Processing parameters for sub-flow ${subFlow.name}:`, step.parameters);
      
      // Interpolate parameters using current context
      const combinedVariables = {
        ...currentFlowFrame.variables,
        ...getEngineSessionVariables(engine, currentFlowFrame.contextStack)
      };
      
      const passed = interpolateObject(step.parameters, combinedVariables, {}, engine);
      flowParameters = passed && typeof passed === 'object' && !Array.isArray(passed) ? passed as Record<string, unknown> : {};
      logger.debug(`Interpolated flow parameters:`, flowParameters);
    }

    logger.info(`Starting sub-flow ${subFlow.name} with callType: ${callType}, input: ${input}`);

    if (callType === "reboot") {
      // Clear ALL flows across ALL stacks and start completely fresh
      logger.info(`Rebooting system with flow: ${subFlow.name}`);

      // Clean up ALL existing flows across ALL stacks (using proven user exit pattern)
      const exitedFlows: string[] = [];
      while (engine.flowStacks.length > 0) {
        const poppedStack = engine.flowStacks.pop();
        if (!poppedStack || poppedStack.length === 0) {
          continue;
        }
        // Process all flows in this stack
        for (const flow of poppedStack) {
          TransactionManager.fail(flow.transaction, `System rebooted to flow ${subFlow.name}`);
          exitedFlows.push(flow.flowName);
          auditLogger.logFlowExit(flow.flowName, currentFlowFrame.userId, flow.transaction.id, 'system_reboot');
        }
      }

      // Also fail the current flow frame that initiated the reboot
      TransactionManager.fail(currentFlowFrame.transaction, `System rebooted to flow ${subFlow.name}`);
      exitedFlows.push(currentFlowFrame.flowName);
      auditLogger.logFlowExit(currentFlowFrame.flowName, currentFlowFrame.userId, currentFlowFrame.transaction.id, 'system_reboot');

      // Reset the stacks only — NOT the accumulated message buffer. Any SAY
      // emitted before this reboot (e.g. "our live agent team isn't available
      // right now") must carry into the reboot target and be delivered with its
      // output. The free initializeFlowStacks(engine) ALSO calls
      // getAndClearAccumulatedMessages(), which silently dropped those pending
      // user-facing messages. `discardSay: true` opts out: the target starts with
      // nothing queued (and no tentative flow_init placeholder).
      if (step.discardSay === true) {
        engine.resetFlowState();
        logger.info(`Reboot to ${subFlow.name}: discardSay, queued messages dropped`);
      } else {
        engine.initializeFlowStacks();
      }

      // Start the reboot flow as the only flow in the system
      const transaction = TransactionManager.create(subFlow.name, 'reboot', currentFlowFrame.userId);

      const variables = getInitialVariables(engine, subFlow);
      Object.assign(variables, flowParameters); // Inject parameters

      pushToCurrentStack(engine, {
        flowName: subFlow.name,
        flowId: subFlow.id,
        flowVersion: subFlow.version,
        safetyRevision: subFlow.safetyRevision,
        flowStepsStack: cloneFlowValue(subFlow.steps).reverse(),
        contextStack: [{ role: 'user', content: input, timestamp: Date.now() }],
        inputStack: [input],
        variables, // Fresh variables for reboot flow
        transaction,
        userId: currentFlowFrame.userId,
        startTime: Date.now()
      });

      auditLogger.logFlowStart(subFlow.name, input, currentFlowFrame.userId, transaction.id);
      logger.info(`System completely rebooted to flow ${subFlow.name}. Exited flows: ${exitedFlows.join(', ')}`);
      return `System rebooted to flow ${subFlow.name}`;

    } else if (callType === "replace") {
      // Replace current flow's steps with the sub-flow's steps
      logger.info(`Replacing current flow ${currentFlowFrame.flowName} with ${subFlow.name}`);
      // A step's toParent asks to restart a flow waiting below it, and the flow must declare replaceTarget: the REPLACE
      // returns to its waiting frame and takes its place, dropping what ran above it. Any other REPLACE swaps the top frame.
      if (step.toParent === true && subFlow.replaceTarget === true) {
        const stack = getCurrentStack(engine);
        let waiting = stack.length - 2;
        while (waiting > -1 && stack[waiting].flowId !== subFlow.id) waiting--;
        if (waiting > -1) {
          const dropped = stack.splice(waiting, stack.length - 1 - waiting);
          for (const frame of dropped) TransactionManager.fail(frame.transaction, `Restarted by ${subFlow.name}`);
          logger.info(`Restarting ${subFlow.name}: returned to its waiting frame, dropped ${dropped.length}`);
        } else {
          logger.debug(`${subFlow.name} has no waiting frame: a local replace`);
        }
      } else {
        logger.debug(`Replacing ${subFlow.name} in place (toParent ${step.toParent === true}, replaceTarget ${subFlow.replaceTarget === true})`);
      }
      logger.debug(`Current flowStepsStack length before replace: ${currentFlowFrame.flowStepsStack.length}`);

      // Update current frame to become the new flow
      currentFlowFrame.flowName = subFlow.name;
      currentFlowFrame.flowId = subFlow.id;
      currentFlowFrame.flowVersion = subFlow.version;
      currentFlowFrame.safetyRevision = subFlow.safetyRevision;
      currentFlowFrame.flowStepsStack = cloneFlowValue(subFlow.steps).reverse();
      // The reply may already be consumed (input is null) by the flow that starts this one: it passes the caller's words as `userInput`,
      // and the started flow reads them there as a flow intent detection starts does.
      addToContextStack(currentFlowFrame.contextStack, 'user', typeof flowParameters.userInput === 'string' ? flowParameters.userInput : input);
      currentFlowFrame.inputStack.push(input);

      // Inject parameters into current variables — or, for an isolated flow, start this frame's own scope
      if (subFlow.scope === 'isolated') {
         currentFlowFrame.variables = Object.assign(getInitialVariables(engine, subFlow), flowParameters);
         currentFlowFrame.isolatedScope = true;
      } else {
         // Legacy shared replacement preserves the current variable container. New workers may
         // explicitly initialize target defaults that are still undefined; accepted progress stays.
         currentFlowFrame.variables ||= {};
         if (step.initializeDefaults === true) {
           for (const [name, definition] of Object.entries(subFlow.variables || {})) {
             if (currentFlowFrame.variables[name] === undefined && definition.value !== undefined) {
               currentFlowFrame.variables[name] = cloneFlowValue(definition.value);
             }
           }
         }
         Object.assign(currentFlowFrame.variables, flowParameters);
      }

      // Update transaction
      TransactionManager.fail(currentFlowFrame.transaction, `Replaced by flow ${subFlow.name}`);
      currentFlowFrame.transaction = TransactionManager.create(subFlow.name, 'replacement', currentFlowFrame.userId);

      auditLogger.logFlowStart(subFlow.name, input, currentFlowFrame.userId, currentFlowFrame.transaction.id);
      logger.debug(`About to return from handleSubFlowStep replacement, flowStepsStack length: ${currentFlowFrame.flowStepsStack.length}`);
      return `Flow replaced with ${subFlow.name}`;

    } else { // callType === "call" (default)
      // Normal sub-flow call - create new transaction for sub-flow
      const subTransaction = TransactionManager.create(subFlow.name, 'sub-flow', currentFlowFrame.userId);

      const isolated = subFlow.scope === 'isolated';
      const variables = isolated ? getInitialVariables(engine, subFlow) : getInitialVariables(engine, subFlow, currentFlowFrame.variables);
      Object.assign(variables, flowParameters); // Inject parameters

      // Push sub-flow onto stack - INHERIT parent's variables for unified scope, unless the flow is isolated
      pushToCurrentStack(engine, {
        flowName: subFlow.name,
        flowId: subFlow.id,
        flowVersion: subFlow.version,
        safetyRevision: subFlow.safetyRevision,
        flowStepsStack: cloneFlowValue(subFlow.steps).reverse(),
        contextStack: [{ role: 'user', content: input, timestamp: Date.now() }],
        inputStack: [input],
        variables, // Inherit + merge flow definition variables (isolated: its own)
        ...(isolated ? { isolatedScope: true } : {}),
        transaction: subTransaction,
        userId: currentFlowFrame.userId,
        startTime: Date.now(),
        parentTransaction: currentFlowFrame.transaction.id
      });

      auditLogger.logFlowStart(subFlow.name, input, currentFlowFrame.userId, subTransaction.id);

      // Sub-flow has been pushed to stack - let playFlowFrame's loop handle it
      logger.info(`Sub-flow ${subFlow.name} pushed to stack, will be processed by main loop`);
      return `Sub-flow ${subFlow.name} started`;
    }
  } catch (error: any) {
    logger.error(`Error handling sub-flow step: ${error.message}`);
    logger.info(`Stack trace: ${error.stack}`);
    throw new Error(`Failed to handle sub-flow step: ${error.message}`);
  }
}

// === TOOL CALLING AND ARGUMENT GENERATION SYSTEM ===
async function generateToolCallAndResponse(
  engine: Engine,
  toolName: string,
  input: unknown,
  contextStack: ContextEntry[] = [],
  userId: string = 'anonymous',
  transactionId: string | null = null,
  flowFrame: FlowFrame,
  explicitArgs?: Record<string, unknown>
): Promise<unknown> {
  try {
    const toolsRegistry = engine.toolsRegistry;
    if (!toolsRegistry) {
      throw new Error('Tools registry not found in engine');
    }
    const tool = toolsRegistry.find((t: any) => t.id === toolName);
    if (!tool) {
      throw new Error(`Tool ${toolName} not found in registry`);
    }

    // Use explicit args if provided, otherwise generate them
    let rawArgs: any;
    if (explicitArgs && Object.keys(explicitArgs).length > 0) {
      logger.info('Using explicit args from step definition:', explicitArgs);
      rawArgs = explicitArgs;
    } else {
      // Generate and validate arguments with conversation context
      rawArgs = await generateToolArgs(tool.schema || tool.parameters, input, contextStack, flowFrame, engine);
    }

    // === TEMPLATE INTERPOLATION FOR ARGS ===
    // Interpolate {{variable}} templates in the args using current flow variables
    if (flowFrame && rawArgs && typeof rawArgs === 'object') {
      try {
        const variables = flowFrame.variables || {};
        const contextStack = flowFrame.contextStack || [];

        logger.debug(`Interpolating args templates:`, rawArgs);

        // Combine flow variables with session cargo for template interpolation
        const combinedVariables = {
          ...variables,
          ...getEngineSessionVariables(engine, contextStack)
        };

        logger.debug(`Combined variables for interpolation: ${JSON.stringify(combinedVariables)}`);

        rawArgs = interpolateObject(rawArgs, combinedVariables, {}, engine);

        // SAFETY: Convert null values to appropriate defaults for schema-typed fields
        // This handles production environments where default values get converted to null during config processing
        const schema = tool.schema || tool.parameters;
        logger.debug(`SAFETY CHECK CONDITIONS: schema: ${JSON.stringify(schema)} rawArgs=${!!rawArgs}, typeof=${typeof rawArgs}, schema=${!!schema}, schema.properties=${!!schema?.properties}`);

        if (rawArgs && typeof rawArgs === 'object' && schema?.properties) {
          for (const [key, value] of Object.entries(rawArgs)) {
            const schemaType = schema.properties[key]?.type as string;

            // Convert null values to appropriate defaults for schema-typed fields
            const isNullValue = value === null || value === undefined;


            if (isNullValue && schemaType) {
              logger.debug(`SAFETY CHECK: ${key} = ${JSON.stringify(value)}, isNull=${isNullValue}, schemaType=${schemaType}`);
              switch (schemaType) {
                case 'string':
                  (rawArgs as any)[key] = '';
                  logger.debug(`Converted null/empty object to empty string for ${key} (string field)`);
                  break;
                case 'number':
                case 'integer':
                  (rawArgs as any)[key] = 0;
                  logger.debug(`Converted null/empty object to 0 for ${key} (${schemaType} field)`);
                  break;
                case 'boolean':
                  (rawArgs as any)[key] = false;
                  logger.debug(`Converted null/empty object to false for ${key} (boolean field)`);
                  break;
                case 'array':
                  (rawArgs as any)[key] = [];
                  logger.debug(`Converted null/empty object to empty array for ${key} (array field)`);
                  break;
                case 'object':
                  (rawArgs as any)[key] = {};
                  logger.debug(`Converted null/empty object to empty object for ${key} (object field)`);
                  break;
                default:
                  logger.warn(`No conversion rule for null value of type ${schemaType} for key ${key}`);
              }
            }
          }
        }

        logger.debug(`Interpolated args:`, rawArgs);

        // Debug each property specifically to see what's happening
        if (rawArgs && typeof rawArgs === 'object') {
          for (const [key, value] of Object.entries(rawArgs)) {
            logger.debug(`Interpolated args - ${key}: ${JSON.stringify(value)} (type: ${typeof value})`);
          }
        }
      } catch (error: any) {
        logger.warn(`Failed to interpolate args templates: ${error.message}`);
        // Continue with original args if interpolation fails
      }
    }

    const validatedArgs = validateToolArgs(tool, rawArgs);

    const result = await callTool(engine, tool, validatedArgs, userId, transactionId);
    checkToolReturns(engine, tool, result);
    reportToolFailure(engine, tool, result);
    return result;
  } catch (error: any) {
    logger.info(`Error generating tool call for ${toolName}: ${error.message}`);
    throw error;
  }
}

async function generateToolArgs(schema: any, input: any, contextStack: ContextEntry[] = [], flowFrame: FlowFrame, engine: Engine): Promise<any> {
  try {
    if (!schema || typeof schema !== 'object') {
      logger.warn(`Invalid schema provided for argument generation: ${schema}`);
      return {};
    }

    logger.info(`Generating tool arguments for schema: ${schema.name || schema.title || 'unknown'}`);

    // Preserve raw null until validation can distinguish an absent bag from a supplied {}.
    // Undefined retains the existing flow-variable and AI inference path below.
    if (typeof input === 'object') {
      // the caller passed the arguments already built: used as given (keys only, never the values: they can be personal data)
      logger.info(`Using input object directly for args: ${Object.keys(input || {}).join(', ')}`);
      return input;
    }

    logger.info(`Generating args for schema with input: "${input}"`);

    if (schema && schema.properties && Object.keys(schema.properties).length > 0) {
      const args = generateEnhancedFallbackArgs(schema, input, flowFrame);
      logger.info(`Generated args:`, args);

      if (Object.keys(args).length > 0) {
        return args;
      }

      // Fallback to AI argument generation
      logger.info('Enhanced fallback failed, trying AI argument generation...');
      try {
        const aiArgs = await generateArgsWithAI(schema, input, contextStack, flowFrame, engine);
        if (Object.keys(aiArgs).length > 0) {
          logger.info('AI argument generation succeeded:', aiArgs);
          return aiArgs;
        }
      } catch (error: any) {
        logger.warn('AI argument generation failed:', error.message);
      }
    }

    // Final fallback to generic mapping
    return { userInput: input };
  } catch (error: any) {
    logger.error(`Error generating tool arguments: ${error.message}`);
    logger.info(`Stack trace: ${error.stack}`);
    throw new Error(`Failed to generate tool arguments: ${error.message}`);
  }
}

async function generateArgsWithAI(schema: any, input: any, contextStack: ContextEntry[], flowFrame: FlowFrame, engine: Engine): Promise<any> {
  const properties = schema.properties || {};
  const required = schema.required || [];

  const schemaDescription = Object.entries(properties)
    .map(([key, prop]: [string, any]) => {
      const req = required.includes(key) ? ' (required)' : ' (optional)';
      const desc = prop.description || '';
      const pattern = prop.pattern ? ` Pattern: ${prop.pattern}` : '';
      const range = prop.minimum !== undefined && prop.maximum !== undefined
        ? ` Range: ${prop.minimum}-${prop.maximum}` : '';
      return `${key}: ${prop.type}${req} - ${desc}${pattern}${range}`;
    })
    .join('\n');

  // Build variables context for intelligent argument generation
  let variablesContext = '';
  if (flowFrame && flowFrame.variables && Object.keys(flowFrame.variables).length > 0) {
    variablesContext = '<variables-context>:\n' +
      Object.entries(flowFrame.variables)
        .map(([key, value]) => `${key}: ${typeof value === 'object' ? JSON.stringify(value) : value}`)
        .join('\n');

    variablesContext += '\n</variables-context>';
  }

  // Use the enhanced fetchAiTask worker with JSON schema
  const task = "You are a tool argument generator. Extract arguments from the current context based on the schema.";

  const rules = `Instructions:
1. PRIORITIZE available variables - use them to auto-fill required parameters
2. Extract remaining fields from the current context data
3. Return ONLY a valid JSON object with the schema fields
4. If a required field cannot be determined, use reasonable defaults or null

Variable Usage Priority:
- accountNumber: Use variables like "accountNumber", "accountInfo.accountId", etc.
- amount: Use variables like "amount", "paymentAmount", etc.
- Other fields: Check for exact variable name matches first

Context Extraction Examples:
- For accountNumber: extract numbers from context like "my account is 123456" → "123456"
- For amount: extract currency amounts like "$50.00" or "50 dollars" → 50.00  
- For city: use location names directly like "London" → "London"`;

  // Flatten the chat context for AI processing using enhanced role-aware formatting
  let chatContext = '';
  if (contextStack && contextStack.length > 0) {
    // Use the new enhanced flattening with role information
    chatContext = flattenContextStack(contextStack, true);
  } else {
    chatContext = 'No previous context available';
  }

  // Wrap the chat context for AI processing
  chatContext = '<chat-context>:\n' +
    chatContext + '\n' +
    '</chat-context>';

  const context = variablesContext || 'No variables available';

  try {
    const aiResponse = await fetchAiTask(task, rules, context, String(input), [], schemaDescription, engine.aiCallback, engine.aiTimeOut);

    // When we expect JSON args, the response should be parsed as an object
    const args = typeof aiResponse === 'string' ? JSON.parse(aiResponse) : aiResponse;

    // Type coercion and validation
    const validatedArgs: Record<string, unknown> = {};
    for (const [key, prop] of Object.entries(properties) as [string, PropertySchema][]) {
      if (args && typeof args === 'object' && key in args) {
        const argValue = (args as Record<string, unknown>)[key];
        if (argValue !== undefined && argValue !== null) {
          if (prop.type === 'number' && typeof argValue === 'string') {
            const num = parseFloat(argValue);
            if (!isNaN(num)) {
              validatedArgs[key] = num;
            }
          } else if (prop.type === 'string') {
            validatedArgs[key] = String(argValue);
          } else if (typeof argValue === prop.type) {
            validatedArgs[key] = argValue;
          }
        }
      }
    }

    return validatedArgs;
  } catch (error: any) {
    logger.warn(`Error in AI argument generation: ${error.message}`);
    logger.info(`Stack trace: ${error.stack}`);
    return {}; // Return empty object on failure
  }
}

// Enhanced pattern-based fallback that uses variables and input parsing
function generateEnhancedFallbackArgs(schema: any, input: any, flowFrame: FlowFrame): any {
  const properties = schema.properties || {};
  const required = schema.required || [];
  const args: any = {};

  // First priority - try to extract from unified variables
  if (flowFrame && flowFrame.variables && Object.keys(flowFrame.variables).length > 0) {
    for (const [key, prop] of Object.entries(properties) as [string, any][]) {
      if (args[key]) continue; // Already found this property

      // Direct variable match
      if (flowFrame.variables[key] !== undefined) {
        let value: any = flowFrame.variables[key];

        // Handle user input wrapper objects
        if (isUserInputVariable(value)) {
          const userInputObj = value as Record<string, unknown>;
          value = userInputObj.value;
        }

        // Type conversion if needed
        if (prop.type === 'number' && typeof value === 'string') {
          const num = parseFloat(value);
          if (!isNaN(num)) {
            value = num;
          }
        }
        args[key] = value;
        continue;
      }

    }
  }

  // If enhanced fallback didn't find anything useful, try simple pattern matching
  if (Object.keys(args).length === 0) {
    const simpleArgs = generateSimpleFallbackArgs(schema, input);
    Object.assign(args, simpleArgs);
  }

  logger.info(`Enhanced fallback generated args:`, args);
  return args;
}

// Simple pattern-based fallback for common cases
function generateSimpleFallbackArgs(schema: any, input: any): any {
  const properties = schema.properties || {};
  const required = schema.required || [];
  const args: any = {};

  // Look for common patterns
  for (const [key, prop] of Object.entries(properties) as [string, any][]) {
    if (prop.type === 'string') {
      // For city/location queries
      if (key === 'q' || key.includes('city') || key.includes('location')) {
        args[key] = String(input).trim();
        break;
      }
      // For account numbers
      if (key.includes('account') && /^\d+$/.test(input.trim())) {
        args[key] = input.trim();
        break;
      }
    } else if (prop.type === 'number') {
      // For amounts
      if (key.includes('amount') || key.includes('price')) {
        const match = input.match(/[\d.]+/);
        if (match) {
          const num = parseFloat(match[0]);
          if (!isNaN(num)) {
            args[key] = num;
            break;
          }
        }
      }
    }
  }

  // If no specific pattern matched, use the first required property
  if (Object.keys(args).length === 0 && required.length > 0) {
    const firstRequired = required[0];
    const prop = properties[firstRequired];
    if (prop.type === 'string') {
      args[firstRequired] = String(input).trim();
    }
  }

  return args;
}

/**
 * How long one tool call may take: its declared timeout, bounded by the time the host says is left (engine.toolTimeLeft;
 * owner 2026-12-17: a tool never runs past the host's deadline, so the turn that called it is still answered and saved).
 * Read when each call or retry starts. No time left: the tool is NOT started, since a call that cannot finish could still
 * take effect remotely with nobody told; the throw is the call's failure (onFail), and it is never retried.
 */
function toolTimeout(engine: Engine, declared: number, toolName: string): number {
  let left: number | null = null;
  try {
    left = engine && typeof engine.toolTimeLeft === 'function' ? engine.toolTimeLeft() : null;
  } catch (error: any) {
    // The host's clock failed: the declared timeout stands, as with no clock, and the failure is visible.
    logger.warn(`Tool ${toolName}: engine.toolTimeLeft failed (${error?.message}); its declared timeout applies`);
    left = null;
  }
  if (typeof left !== 'number' || !Number.isFinite(left)) {
    return declared;
  } else if (left <= 0) {
    logger.warn(`Tool ${toolName} not called: no time left before the host's deadline`);
    throw new Error(`Tool ${toolName} not called: no time left before the host's deadline`);
  } else if (left < declared) {
    logger.info(`Tool ${toolName} given ${Math.floor(left)}ms of its ${declared}ms: the time left before the host's deadline`);
    return Math.floor(left);
  } else {
    return declared;
  }
}
async function callTool(engine: Engine, tool: any, args: any, userId: string = 'anonymous', transactionId: string | null = null): Promise<any> {
  // Recorded BEFORE the try, so every attempt is visible to the host — including one that
  // throws or times out, which may still have taken effect remotely. This is the single
  // entry point for local and HTTP tools and for retries (see the retry path below), so a
  // host that reads lastTurnToolCalls sees every external action this turn may have taken.
  engine.recordToolCall({
    tool: String(tool?.name ?? tool?.id ?? 'unknown'),
    implementation: String(tool?.implementation?.type ?? 'unknown'),
    transactionId,
    at: Date.now(),
  });

  try {
    logger.info(`Calling tool ${tool.name} with args:`, args);

    const APPROVED_FUNCTIONS = engine.APPROVED_FUNCTIONS;
    // === SECURE LOCAL FUNCTION MODE ===
    if (tool.implementation?.type === 'local' && tool.implementation?.function) {
      if (!APPROVED_FUNCTIONS) {
        throw new Error(`Approved functions registry not available`);
      }
      const fn = APPROVED_FUNCTIONS[tool.implementation.function];
      if (!fn) {
        throw new Error(`Function "${tool.implementation.function}" not found in approved functions registry`);
      }

      // Apply timeout if configured
      // const timeout = tool.implementation.timeout || 5000; // until 2026-12-17
      // A session-only action's outcome is recorded even when the action used up the host's time (2026-12-24): it is a write in memory, and
      // left unrecorded, a finished or timed-out action stays claimed and blocks the caller's next message. A durable journal's write is
      // remote, so it stays within the host's deadline.
      const timeout = tool.id === 'jsfe:action-complete' && engine.actionPersistence === 'session-only' ? tool.implementation.timeout
        : toolTimeout(engine, tool.implementation.timeout || 5000, String(tool.name ?? tool.id));
      let timeoutId: NodeJS.Timeout | undefined;
      const timeoutPromise = new Promise((_, reject) => {
        timeoutId = setTimeout(() => reject(new Error(`Tool execution timeout after ${timeout}ms - ${tool.implementation.function}`)), timeout);
      });

      try {
        // Determine how to call the function based on its signature and tool schema
        let result;

        // Check if the tool schema indicates individual parameters vs object parameter
        const toolSchema = tool.schema || tool.parameters || tool;

        // Handle different schema formats:
        // Format 1: JSONSchema with type="object" -> single object parameter
        // Format 2: Direct parameters object -> individual parameters
        let schemaProperties: Record<string, any> = {};
        let useObjectParameter = false;

        if (tool.parameters?.type === "object" && tool.parameters?.properties) {
          // Format 1: JSONSchema format { type: "object", properties: {...} }
          // Function expects single object parameter
          schemaProperties = tool.parameters.properties;
          useObjectParameter = true;
          logger.debug(`Detected JSONSchema format (type: object) - will use object parameter`);
        } else if (tool.parameters && typeof tool.parameters === 'object' && !tool.parameters.type) {
          // Format 2: Direct parameters { param1: {...}, param2: {...} }
          // Function expects individual parameters
          schemaProperties = tool.parameters;
          useObjectParameter = false;
          logger.debug(`Detected direct parameters format - will use individual parameters`);
        } else if (toolSchema?.properties) {
          // Fallback: Standard JSONSchema format
          schemaProperties = toolSchema.properties;
          useObjectParameter = toolSchema.type === "object";
          logger.debug(`Detected schema.properties format - object parameter: ${useObjectParameter}`);
        }

        const propertyNames = Object.keys(schemaProperties);

        // Get function parameter count
        const fnParamCount = fn.length;

        logger.debug(`Function ${tool.implementation.function} parameter count: ${fnParamCount}`);
        logger.debug(`Schema properties count: ${propertyNames.length}`);
        logger.debug(`Schema properties: ${propertyNames.join(', ')}`);
        logger.debug(`Use object parameter: ${useObjectParameter}`);

        // Strategy 1: Schema explicitly indicates object parameter (JSONSchema format with type: "object")
        if (useObjectParameter) {
          logger.debug(`Calling function with single object parameter`);
          result = await Promise.race([fn(args), timeoutPromise]);
        }
        // Strategy 2: Flat schema format OR multiple params - use individual parameters
        // Note: function.length only counts params WITHOUT defaults, so we rely on schema properties count
        else if (propertyNames.length > 0) {
          logger.debug(`Calling function with individual parameters (schema has ${propertyNames.length} properties)`);

          // For tools with 'parameters' property, use the required array or property order
          let orderedParamNames: string[];
          if (tool.required && Array.isArray(tool.required)) {
            // Use required array order first, then add any optional parameters
            const optionalParams = propertyNames.filter(name => !tool.required.includes(name));
            orderedParamNames = [...tool.required, ...optionalParams];
          } else {
            // Fall back to property definition order (note: this may not be reliable in all JS engines)
            orderedParamNames = propertyNames;
          }

          logger.debug(`Parameter order: ${orderedParamNames.join(', ')}`);
          const orderedArgs = orderedParamNames.map(propName => {
            const value = args[propName];
            logger.debug(`Parameter ${propName}: ${JSON.stringify(value)}`);
            return value;
          });

          logger.debug(`Calling ${tool.implementation.function}(${orderedArgs.map(arg => typeof arg === 'object' ? '[object]' : arg).join(', ')})`);
          result = await Promise.race([fn(...orderedArgs), timeoutPromise]);
        }
        // Strategy 3: Function expects 0 parameters, call without arguments
        else if (fnParamCount === 0) {
          logger.debug(`Calling function with no parameters`);
          result = await Promise.race([fn(), timeoutPromise]);
        }
        // Fallback: Use object approach
        else {
          logger.debug(`Calling function with object parameter (fallback)`);
          result = await Promise.race([fn(args), timeoutPromise]);
        }

        // Clear the timeout since function completed successfully
        if (timeoutId) {
          clearTimeout(timeoutId);
        }
        return result;
      } catch (error: any) {
        // Clear the timeout on error as well
        if (timeoutId) {
          clearTimeout(timeoutId);
        }

        // Unconditional Retry logic for local functions
        const retries = tool.implementation.retries || 0;
        if (retries > 0) {
          logger.info(`Retrying tool ${tool.name}, attempts remaining: ${retries}`);
          const retryTool = { ...tool, implementation: { ...tool.implementation, retries: retries - 1 } };
          return await callTool(engine, retryTool, args, userId, transactionId);
        }
        throw error;
      }
    }

    // === ENHANCED HTTP TOOL CALL MODE ===
    return await callHttpTool(tool, args, userId, transactionId, engine);
  } catch (error: any) {
    logger.info(`Error calling tool ${tool.name}: ${error.message}`);
    logger.info(`Stack trace: ${error.stack}`);
    throw error; // Re-throw to propagate error
  }
}

async function callHttpTool(tool: any, args: any, userId: string = 'anonymous', transactionId: string | null = null, engine: Engine): Promise<any> {
  try {
    logger.info(`Calling HTTP tool ${tool.name} with args: ${JSON.stringify(args)}`);

    const implementation = tool.implementation;

    // === MOCK RESPONSE SUPPORT FOR TESTING ===
    if (implementation.type === 'mock' && implementation.mockResponse) {
      logger.info(`[MOCK] Simulating HTTP call for tool ${tool.name}`);

      // Simulate API delay
      await new Promise(resolve => setTimeout(resolve, 100));

      let mockData = implementation.mockResponse;

      // Handle conditional mock responses based on args
      if (args.testType && typeof mockData === 'object' && mockData[args.testType]) {
        mockData = mockData[args.testType];
      }

      // Apply response mapping if configured
      if (implementation.responseMapping) {
        try {
          const mappedResult = applyResponseMapping(mockData, implementation.responseMapping, args, engine);
          logger.info(`[MOCK] Response mapping applied for ${tool.name}`);
          return mappedResult;
        } catch (error: any) {
          logger.error(`[MOCK] Response mapping failed for ${tool.name}:`, error.message);
          return mockData; // Fallback to raw mock data
        }
      }

      return mockData;
    }

    const method = (tool.method || implementation.method || 'POST').toUpperCase();
    let baseUrl = implementation.url || tool.url;

    if (!baseUrl) {
      throw new Error(`No URL specified for HTTP tool ${tool.name}`);
    }

    // === TEMPLATE INTERPOLATION FOR URL ===
    // Interpolate {{variable}} templates in the URL using current flow variables
    if (engine && baseUrl.includes('{{')) {
      try {
        const currentFlowFrame = getCurrentFlowFrame(engine);
        const variables = currentFlowFrame?.variables || {};
        const contextStack = currentFlowFrame?.contextStack || [];

        logger.debug(`Interpolating URL template: ${baseUrl}`);
        logger.debug(`Available variables:`, variables);

        baseUrl = interpolateMessage(baseUrl, contextStack, variables, engine);
        logger.debug(`Interpolated URL: ${baseUrl}`);
      } catch (error: any) {
        logger.warn(`Failed to interpolate URL template: ${error.message}`);
        // Continue with original URL if interpolation fails
      }
    }

    // === COMPREHENSIVE HEADER HANDLING ===
    const headers: Record<string, string> = {
      'User-Agent': implementation.userAgent || 'WorkflowEngine/1.0',
      ...implementation.defaultHeaders || {}
    };

    // Content-Type handling based on data format
    const contentType = implementation.contentType || 'application/json';
    if (method !== 'GET' && method !== 'HEAD') {
      headers['Content-Type'] = contentType;
    }

    // === AUTHENTICATION HANDLING ===
    // Bearer Token Authentication
    if (tool.apiKey) {
      headers['Authorization'] = `Bearer ${tool.apiKey}`;
    }

    // Basic Authentication
    if (implementation.basicAuth) {
      const credentials = btoa(`${implementation.basicAuth.username}:${implementation.basicAuth.password}`);
      headers['Authorization'] = `Basic ${credentials}`;
    }

    // API Key in Header
    if (implementation.apiKeyHeader) {
      headers[implementation.apiKeyHeader.name] = implementation.apiKeyHeader.value;
    }

    // Custom Headers
    if (implementation.headers) {
      Object.assign(headers, implementation.headers);
    }

    // === HMAC/HASH AUTHENTICATION ===
    if (tool.hashAuth || implementation.hashAuth) {
      const hashConfig = tool.hashAuth || implementation.hashAuth;
      const hash = await generateHash(hashConfig, args);

      if (hashConfig.location === 'header') {
        headers[hashConfig.keyName] = hash;
      } else {
        args[hashConfig.keyName] = hash;
      }
    }

    // === URL CONSTRUCTION WITH PATH PARAMETERS ===
    let finalUrl = baseUrl;

    // We may need another pass later
    const argsCopy = { ...args }; // Copy args for request body
    const mappingArgs = { ...args }; // Preserve original args for response mapping

    // Handle path parameters (e.g., /users/{userId}/posts/{postId})
    if (finalUrl.includes('{')) {
      logger.info(`Processing path parameters in URL: ${finalUrl}`);
      const pathParams = implementation.pathParams || [];
      pathParams.forEach((paramName: string) => {
        logger.debug(`Checking path parameter: ${paramName}`);
        if (args[paramName] !== undefined) {
          finalUrl = finalUrl.replace(`{${paramName}}`, encodeURIComponent(args[paramName]));
          delete args[paramName]; // Remove from body/query params
          logger.debug(`Resolved path parameter: ${paramName} = ${finalUrl}`);
        } else {
          logger.warn(`Missing path parameter: ${paramName}`);
        }
      });

      // Handle any remaining placeholders in URL
      finalUrl = finalUrl.replace(/\{([^}]+)\}/g, function (match: string, paramName: string): string {
        if (args[paramName] !== undefined) {
          const value = args[paramName];
          delete args[paramName];
          return encodeURIComponent(value);
        }
        throw new Error(`Missing required path parameter: ${paramName}`);
      });
    }

    // === QUERY PARAMETERS ===
    const queryParams = new URLSearchParams();

    // Handle different parameter placement strategies
    if (method === 'GET' || method === 'HEAD' || implementation.useQueryParams) {
      // For GET requests or when explicitly specified, all args go to query params
      Object.entries(args).forEach(([key, value]) => {
        if (value !== undefined && value !== null) {
          if (Array.isArray(value)) {
            // Handle array parameters (e.g., tags=red&tags=blue or tags=red,blue)
            if (implementation.arrayFormat === 'comma') {
              queryParams.append(key, value.join(','));
            } else {
              value.forEach((v: any) => queryParams.append(key, v));
            }
          } else {
            queryParams.append(key, String(value));
          }
        }
      });

      // Add query params to URL
      if (queryParams.toString()) {
        finalUrl += (finalUrl.includes('?') ? '&' : '?') + queryParams.toString();
      }
    } else {
      // For POST/PUT/PATCH, some params might still go to query string
      if (implementation.queryParams) {
        implementation.queryParams.forEach((paramName: string) => {
          if (args[paramName] !== undefined) {
            queryParams.append(paramName, String(args[paramName]));
            delete args[paramName];
          }
        });

        if (queryParams.toString()) {
          finalUrl += (finalUrl.includes('?') ? '&' : '?') + queryParams.toString();
        }
      }
    }
    logger.info(`After query parameter processing, final URL is: ${finalUrl}`);

    // === REQUEST BODY CONSTRUCTION ===
    let requestBody: any;

    if (method !== 'GET' && method !== 'HEAD' && Object.keys(args).length > 0) {
      switch (contentType.toLowerCase()) {
        case 'application/json':
          requestBody = JSON.stringify(args);
          break;

        case 'application/x-www-form-urlencoded':
          const formData = new URLSearchParams();
          Object.entries(args).forEach(([key, value]) => {
            if (value !== undefined && value !== null) {
              formData.append(key, String(value));
            }
          });
          requestBody = formData.toString();
          break;

        case 'multipart/form-data':
          const formDataMultipart = new FormData();
          Object.entries(args).forEach(([key, value]) => {
            if (value !== undefined && value !== null) {
              if (value instanceof File || value instanceof Blob) {
                formDataMultipart.append(key, value);
              } else {
                formDataMultipart.append(key, String(value));
              }
            }
          });
          requestBody = formDataMultipart;
          // Remove Content-Type header to let browser set it with boundary
          delete headers['Content-Type'];
          break;

        case 'text/plain':
        case 'text/xml':
        case 'application/xml':
          // For text/XML, assume args contain a 'body' or 'data' field
          requestBody = args.body || args.data || JSON.stringify(args);
          break;

        default:
          // Default to JSON for unknown content types
          requestBody = JSON.stringify(args);
      }
    }

    // === ADD CUSTOM QUERY STRING ===
    if (implementation.customQuery) {
      finalUrl += (finalUrl.includes('?') ? '&' : '?') + implementation.customQuery;
      logger.info(`Added custom query string to URL: ${finalUrl}`);
    }

    // Restore args from copy after processing URL
    Object.assign(args, argsCopy);

    // Handle query parameters in URL if they are still present
    if (finalUrl.includes('{')) {
      logger.info(`Processing query parameters in URL: ${finalUrl}`);

      const pathParams = implementation.pathParams || [];
      pathParams.forEach((paramName: string) => {
        logger.debug(`Checking path parameter: ${paramName}`);
        if (args[paramName] !== undefined) {
          const paramValue = args[paramName];
          finalUrl = finalUrl.replace(`{${paramName}}`, encodeURIComponent(paramValue));
          delete args[paramName]; // Remove from body/query params
          logger.debug(`Resolved path parameter: ${paramName} = ${paramValue}`);
        } else {
          logger.warn(`Missing path parameter: ${paramName}`);
        }
      });

      // Handle any remaining placeholders in URL
      finalUrl = finalUrl.replace(/\{([^}]+)\}/g, function (match: string, paramName: string): string {
        if (args[paramName] !== undefined) {
          const value = args[paramName];
          delete args[paramName];
          return encodeURIComponent(value);
        }
        throw new Error(`Missing required path parameter: ${paramName}`);
      });
    } else {
      logger.info(`No query parameters to process in URL: ${finalUrl}`);
    }

    // === EXECUTE REQUEST WITH TIMEOUT AND RETRIES ===
    // const timeout = implementation.timeout || 20000; // until 2026-12-17
    const maxRetries = implementation.retries || 0;

    // Unconditional retry logic
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      // Each attempt's timeout is read when it starts, outside the try: no time left ends the call without a retry.
      const timeout = toolTimeout(engine, implementation.timeout || 20000, String(tool.name ?? tool.id));
      try {
        logger.info(`HTTP ${method} ${finalUrl} (attempt ${attempt + 1}/${maxRetries + 1})`);

        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), timeout);

        const fetchOptions: RequestInit = {
          method,
          headers,
          signal: controller.signal,
          ...(requestBody && { body: requestBody })
        };

        // Remove undefined headers
        Object.keys(fetchOptions.headers as Record<string, any>).forEach(key => {
          if ((fetchOptions.headers as Record<string, any>)[key] === undefined) {
            delete (fetchOptions.headers as Record<string, any>)[key];
          }
        });

        const response = await fetch(finalUrl, fetchOptions);
        clearTimeout(timeoutId);
        logger.info(`HTTP ${method} ${finalUrl} completed with status ${response.status}`);

        // === RESPONSE HANDLING ===
        const accepted = !response.ok && Array.isArray(implementation.acceptStatus) && implementation.acceptStatus.includes(response.status);
        if (accepted) {
          logger.info(`HTTP ${response.status} from ${tool.name} is in acceptStatus: read as the tool's result`);
        } else {
          // a 2xx, or a failure handled below
        }
        if (!response.ok && !accepted) {
          const errorText = await response.text();
          const error = new Error(`HTTP ${response.status} ${response.statusText}: ${errorText}`) as any;
          error.status = response.status;
          error.statusText = response.statusText;
          error.response = response;

          // Don't retry on 4xx client errors (except 429 rate limit)
          if (response.status >= 400 && response.status < 500 && response.status !== 429) {
            throw error;
          }

          // Retry on 5xx server errors and 429 rate limit
          if (attempt < maxRetries) {
            const delay = implementation.retryDelay || Math.pow(2, attempt) * 1000; // Exponential backoff
            logger.info(`Retrying after ${delay}ms...`);
            await new Promise(resolve => setTimeout(resolve, delay));
            continue;
          }

          throw error;
        }

        // === RESPONSE PARSING ===
        const responseContentType = response.headers.get('content-type') || '';

        if (responseContentType.includes('application/json')) {
          const data = await response.json();
          logger.info(`Received JSON response from ${tool.name} Response: ${JSON.stringify(data)}`);

          // Apply declarative response mapping if configured (preferred)
          if (implementation.responseMapping) {
            try {
              return applyResponseMapping(data, implementation.responseMapping, mappingArgs, engine);
            } catch (error: any) {
              logger.error(`Response mapping failed:`, error.message);
              return data; // Fall back to original response
            }
          }

          return data;
        } else if (responseContentType.includes('text/')) {
          logger.info(`Received text response from ${tool.name}`);
          return await response.text();
        } else if (responseContentType.includes('application/xml') || responseContentType.includes('text/xml')) {
          logger.info(`Received XML response from ${tool.name} Response: ${await response.text()}`);
          return await response.text(); // Return XML as text for now
        } else {
          logger.info(`Received response from ${tool.name} with content type: ${responseContentType}`);
          // For other content types, try to parse as JSON first, then fallback to text
          try {
            return await response.json();
          } catch {
            return await response.text();
          }
        }

      } catch (error: any) {
        if (error.name === 'AbortError') {
          // Create new error with timeout message instead of modifying existing
          const timeoutError = new Error(`Request timeout after ${timeout}ms`);
          timeoutError.name = 'AbortError';
          error = timeoutError;
        }

        if (attempt < maxRetries && error.status !== 401 && error.status !== 403) {
          const delay = implementation.retryDelay || Math.pow(2, attempt) * 1000;
          logger.info(`Request failed: ${error.message}. Retrying after ${delay}ms...`);
          await new Promise(resolve => setTimeout(resolve, delay));
          continue;
        }

        throw error;
      }
    }
  } catch (error: any) {
    logger.info(`Error calling HTTP tool ${tool.name}: ${error.message}`);
    logger.info(`Stack trace: ${error.stack}`);
    throw error; // Re-throw to propagate error
  }
}

// === AUTH HELPERS ===
async function generateHash(hashConfig: any, args: any): Promise<string> {
  const { secret, fields, algorithm = 'sha256', encoding = 'hex' } = hashConfig;

  if (!secret || !fields) {
    throw new Error('Hash authentication requires secret and fields configuration');
  }

  // Build the raw string from specified fields
  const raw = fields.map((field: string) => {
    const value = field.split('.').reduce((obj: any, part: string) => obj?.[part], args);
    return value ?? '';
  }).join('|');

  // Generate HMAC using Web Crypto API (host-agnostic: Node.js 19+, browser, CF Worker)
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error('No crypto.subtle available in this environment');

  const enc = new TextEncoder();
  const algoMap: Record<string, string> = { 'sha256': 'SHA-256', 'sha512': 'SHA-512', 'sha1': 'SHA-1' };
  const algoName = algoMap[algorithm.toLowerCase().replace('-', '')] || 'SHA-256';

  const key = await subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: { name: algoName } }, false, ['sign']);
  const sig = await subtle.sign('HMAC', key, enc.encode(raw));
  const bytes = new Uint8Array(sig);

  if (encoding === 'base64') {
    return btoa(String.fromCharCode(...bytes));
  }
  return Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
}


// === UTILITIES ===
// ===============================================
// TWO-PHASE EXPRESSION EVALUATOR
// ===============================================

/**
 * Security configuration for expression evaluation
 */
interface SecurityConfig {
  readonly allowedMethods: readonly string[];
  readonly blockedPatterns: readonly RegExp[];
  readonly maxExpressionLength: number;
  readonly sanitizeUserInput: boolean;
}

/**
 * Options for expression evaluation
 */
interface ExpressionOptions {
  securityLevel?: 'basic' | 'none'; // Simplified: 'basic' for minimal protection, 'none' for templates
  allowLogicalOperators?: boolean;
  allowMathOperators?: boolean;
  allowComparisons?: boolean;
  allowTernary?: boolean;
  context?: string; // For logging/debugging
  returnType?: 'string' | 'boolean' | 'auto';
  // A SET value that throws is a failed step, never a value (owner 2026-11-11: never a silent failure). It is thrown as
  // JSFEStepExpressionFailed and reaches the host as a JSFEExecutionError, which tells the caller; before, the step stored
  // '[error: …]' and the flow ran on, ending the turn with nothing said.
  throwOnError?: boolean;
}

/**
 * Security validation result
 */
interface SecurityValidationResult {
  readonly isValid: boolean;
  readonly reason?: string;
}


/**
 * Resolve variable path like "cargo.callerId" or "user.profile.name"
 * Supports variables, context stack, engine session variables, and global variables
 */
function resolveVariablePath(
  path: string,
  variables: Record<string, unknown>,
  contextStack: ContextEntry[],
  engine: Engine
): unknown {
  const parts = path.split('.');
  const rootVar = parts[0];

  // 1. Try to find in flow variables first
  let rootValue = variables[rootVar];

  // Handle user input variables as pure literals
  if (rootValue && typeof rootValue === 'object' && rootValue !== null) {
    const userInputObj = rootValue as Record<string, unknown>;
    if (userInputObj.__userInput === true && userInputObj.__literal === true) {
      // Extract the literal value and treat it as a normal variable
      // This allows normal property access like userInput.length
      rootValue = userInputObj.value;
    } else {
      logger.debug(`resolveVariablePath - Found user input object, but not a literal: ${JSON.stringify(userInputObj)}`);
    }
  }

  // 2. If not found in variables, try context stack
  if (rootValue === undefined && contextStack.length > 0) {
    for (const context of contextStack) {
      if (context && typeof context === 'object' && rootVar in context) {
        rootValue = (context as unknown as Record<string, unknown>)[rootVar];
        break;
      }
    }
  }

  // 3. If not found and engine available, try engine session variables
  if (rootValue === undefined && engine) {
    // Use the centralized session variable logic
    const sessionVars = getEngineSessionVariables(engine, contextStack);

    // Handle property access (e.g., cargo.someVar)
    if (path.includes('.')) {
      const parts = path.split('.');
      const baseVariable = parts[0];
      const propertyPath = parts.slice(1).join('.');

      // Get the base session variable
      const baseValue = sessionVars[baseVariable];

      // If we found a base value, navigate the remaining path
      if (baseValue !== undefined) {
        return resolveVariablePath(propertyPath, { root: baseValue }, [], engine);
      }
    } else {
      // Handle direct variable access (no dots)
      rootValue = sessionVars[path];
    }
  }

  // 4. If not found and engine available, try global variables
  if (rootValue === undefined && engine?.globalVariables) {
    rootValue = engine.globalVariables[rootVar];
  }

  // If still not found, return undefined
  if (rootValue === undefined) {
    return undefined;
  }

  // Navigate the remaining path safely
  let current: unknown = rootValue;
  for (let i = 1; i < parts.length; i++) {
    if (current === null || current === undefined) {
      return undefined;
    }
    if (typeof current === 'object' && current !== null) {
      current = (current as Record<string, unknown>)[parts[i]];
    } else {
      return undefined;
    }
  }

  return current;
}

/**
 * Check if a variable value is marked as user input (literal data)
 * User input should never be evaluated as code for security
 */
function isUserInputVariable(value: unknown): boolean {
  return (
    value !== null &&
    typeof value === 'object' &&
    (value as Record<string, unknown>).__userInput === true &&
    (value as Record<string, unknown>).__literal === true
  );
}

/**
 * Simplified Expression Evaluator 
 * Replaced complex two-phase parser with regex + JavaScript evaluation for 100% reliability
 */
function evaluateExpression(
  expression: string,
  variables: Record<string, unknown> = {},
  contextStack: ContextEntry[] = [],
  options: ExpressionOptions = {},
  engine: Engine
): unknown {
  const opts: Required<ExpressionOptions> = {
    securityLevel: 'basic',
    allowLogicalOperators: true,
    allowMathOperators: true,
    allowComparisons: true,
    allowTernary: true,
    context: 'template',
    returnType: 'auto',
    ...options,
    throwOnError: options.throwOnError === true
  };

  try {
    logger.debug(`Simplified evaluation starting: ${expression}`);

    // If not a string, return as-is
    if (typeof expression !== 'string') {
      return expression;
    }

    // Simple regex to find {{expression}} patterns
    //const expressionRegex = /\{\{([^}]+)\}\}/g;
    // Above does not allow inner curly braces, so we use a more permissive regex
    const expressionRegex = /\{\{([\s\S]*?)\}\}/g;

    // Create evaluation context by merging all available variables
    const context = createSimplifiedEvaluationContext(variables, contextStack, engine);

    // Check if the entire expression is a single interpolation
    // A single interpolation only when nothing inside reopens a template: '{{a}} text {{b}}' starts with '{{' and ends
    // with '}}' but is two expressions and text (it used to be evaluated as the one expression "a}} text {{b" — an
    // error). An IIFE may contain '}}'; it never contains '{{'.
    const inner = expression.startsWith('{{') && expression.endsWith('}}') ? expression.slice(2, -2) : null;
    let singleExpressionMatch = inner !== null && !inner.includes('{{') ? inner.trim() : null;
    if (singleExpressionMatch || !expression.includes('{{')) {

      // If no brackets (e.g. CASE condition:) then the whole expression is a single expression - as-if it was {{expression}}
      if (singleExpressionMatch === null) {
        singleExpressionMatch = expression;
      }

      // Single expression - return the evaluated result directly to preserve type
      try {
        // Preserve objects for SET steps (javascript-evaluation context) so flow variables can hold objects
        // RETURN steps also use this context but String() is applied later in handleReturnStep
        const preserveObjects = opts.context === 'javascript-evaluation';
        const evaluationResult = evaluateJavaScriptExpression(singleExpressionMatch.trim(), context, preserveObjects, engine);
        logger.debug(`Simplified evaluation complete (single): ${expression} -> ${evaluationResult}`);
        return convertReturnType(evaluationResult, opts.returnType);
      } catch (error: unknown) {
        const errorMessage = error instanceof Error ? error.message : 'Unknown error';
        logger.warn(`Single expression evaluation failed: ${singleExpressionMatch} - ${errorMessage}`);
        if (opts.throwOnError) {
          const failed = new Error(`Step expression failed: ${errorMessage}`);
          failed.name = 'JSFEStepExpressionFailed';
          throw failed;
        } else {
          return opts.returnType === 'boolean' ? false : `[error: ${expression}]`;
        }
      }
    }

    // Multiple expressions or mixed content - convert to string
    const result = expression.replace(expressionRegex, (match, expr) => {
      try {
        // Direct JavaScript evaluation with injected variables
        logger.debug(`Evaluating expression: ${expr.trim()}`);
        const evaluationResult = evaluateJavaScriptExpression(expr.trim(), context, false, engine);
        logger.debug(`Expression evaluated: ${expr.trim()} -> ${evaluationResult}`);
        return String(evaluationResult);
      } catch (error: unknown) {
        const errorMessage = error instanceof Error ? error.message : 'Unknown error';
        logger.warn(`Expression evaluation failed: ${expr} - ${errorMessage}`);
        return match; // Return original if evaluation fails
      }
    });

    logger.debug(`Simplified evaluation complete: ${expression} -> ${result}`);
    return convertReturnType(result, opts.returnType);

  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    if (error instanceof Error && error.name === 'JSFEStepExpressionFailed') {
      throw error; // already logged where it failed; the step fails (handleSetStep's caller tells the caller)
    } else {
      logger.warn(`Simplified evaluation error: ${errorMessage}`);
      if (opts.throwOnError) {
        const failed = new Error(`Step expression failed: ${errorMessage}`);
        failed.name = 'JSFEStepExpressionFailed';
        throw failed;
      } else {
        return opts.returnType === 'boolean' ? false : `[error: ${expression}]`;
      }
    }
  }
}

/**
 * Convert result to requested return type
 * Enhanced version with better type handling
 */
function convertReturnType(value: unknown, returnType: string): unknown {
  switch (returnType) {
    case 'boolean':
      return !!value;
    case 'string':
      return typeof value === 'object' ? JSON.stringify(value) : String(value);
    case 'auto':
    default:
      return value;
  }
}

/**
 * Get engine session variables for simplified evaluator
 * This is the SINGLE SOURCE OF TRUTH for session variable logic
 */
function getEngineSessionVariables(engine: Engine, contextStack: ContextEntry[]): Record<string, unknown> {
  const sessionVars: Record<string, unknown> = {};

  try {
    const currentFlowFrame = getCurrentFlowFrame(engine);

    // Get userInput from the most recent user entry in context stack
    const userEntries = currentFlowFrame.contextStack.filter(entry => entry.role === 'user');
    if (userEntries.length > 0) {
      const lastUserEntry = userEntries[userEntries.length - 1];
      const userInputValue = typeof lastUserEntry.content === 'string' ? lastUserEntry.content : String(lastUserEntry.content);
      sessionVars.userInput = userInputValue;
      sessionVars.lastUserInput = userInputValue; // alias
    }

    // Add other engine session variables
    sessionVars.cargo = engine.cargo || {};
    sessionVars.sessionId = engine.sessionId;
    sessionVars.userId = currentFlowFrame.userId;
    sessionVars.flowName = currentFlowFrame.flowName;
    // The SESSION language first: a step's value_<lang> text is chosen by it (getSessionLanguage), and
    // `language` in an expression must agree with it. engine.language is shared by every session the
    // engine serves and is never restored from a saved session, so on a later turn it held the
    // tenant default (or another session's language): Spanish prompts, then an English RETURN built
    // with `language === 'es'` (prod 2026-09-24, a receipt reply).
    sessionVars.language = engine.getSessionLanguage() || engine.language;

    // $outcome: the declared outcome in force for the running flow (see FlowOutcome) — its own declaration, else the
    // nearest one among the flows that called it on this stack; null when none declared. A flow that starts declares
    // nothing, and a called flow's declaration ends with it, so the caller it resumes reads its own again.
    sessionVars.$outcome = outcomeInForce(engine);

    // Special function-like variables
    sessionVars['currentTime()'] = new Date().toISOString();

    // Add global variables if available
    if (engine.globalVariables) {
      Object.assign(sessionVars, engine.globalVariables);
    }

  } catch (error) {
    logger.debug(`Error getting engine session variables: ${error}`);
  }

  return sessionVars;
}

// The nearest declared outcome on the current stack, from the running flow down to the first flow of the stack.
function outcomeInForce(engine: Engine): { outcome: string; reason?: string; flowName: string } | null {
  const stack = getCurrentStack(engine);
  for (let i = stack.length - 1; i > -1; i--) {
    const declared = stack[i].declaredOutcome;
    if (declared) {
      return { outcome: declared.outcome, reason: declared.reason, flowName: stack[i].flowName };
    } else {
      continue;
    }
  }
  return null;
}

/**
 * Create evaluation context with all available variables for simplified evaluator
 */
/** The declared parameter names of the flow whose variables these are (the frame holding this very container), else none. */
function declaredParametersOf(engine: Engine, variables: Record<string, unknown>): string[] {
  const frame = (engine.flowStacks || []).flat().find((f: any) => f?.variables === variables) as FlowFrame | undefined;
  if (!frame) return [];
  const flow: any = engine.flowsMenu?.find(f => f.id === frame.flowId);
  const declared = flow?.parameters;
  if (Array.isArray(declared)) return declared.map((p: any) => (typeof p === 'string' ? p : p?.name)).filter(Boolean);
  else if (declared && typeof declared === 'object') return Object.keys(declared.properties || declared);
  else return [];
}

function createSimplifiedEvaluationContext(
  variables: Record<string, unknown>,
  contextStack: ContextEntry[],
  engine: Engine
): Record<string, unknown> {
  // Just use the provided variables - contextStack is primarily for conversation history
  const allVars = variables || {};

  // Get engine session variables
  const engineSessionVars = getEngineSessionVariables(engine, contextStack);

  const context: Record<string, unknown> = {
    // All variables as top-level properties
    ...allVars,

    // Engine session variables (userInput, cargo, sessionId, etc.)
    ...engineSessionVars,

    // Special variables that should always be available
    $args: variables?.$args || {},
    xml_result: variables?.xml_result,
    json_result: variables?.json_result,

    // Add context object for Object.keys() patterns (avoid 'this' keyword issues)
    currentContext: { ...allVars, ...engineSessionVars },

    // Include approved functions so they can be called in expressions
    ...engine.APPROVED_FUNCTIONS,

    // Utility objects available in expressions
    Object,
    Date,
    Math,
    String,
    Number,
    Boolean,
    Array,
    JSON
  };
  // A declared parameter the caller did not pass is undefined, never a missing name: the host's JSON save of the
  // session drops an undefined variable, and a later turn's bare read of it threw (prod 2026-11-26, done_by_ai).
  for (const name of declaredParametersOf(engine, allVars)) {
    if (!(name in context)) context[name] = undefined; else { /* the flow holds a value: kept as given */ }
  }
  const functions = engine.getNamedFunctionNamespace();
  if (functions) context.fn = functions;
  if (engine.sharedData) context.$data = engine.sharedData;
  if (engine.primaryCallers) context.$callers = engine.primaryCallers;
  context.$gateExits = engine.gateExits || {};

  return context;
}

/**
 * Evaluate a flow expression in the engine's QuickJS sandbox (docs/expression-sandbox-design.md): it reaches only the
 * names in its context, never the host's globals.
 */
function evaluateJavaScriptExpression(expression: string, context: Record<string, unknown>, preserveObjects: boolean = false, engine?: Engine): unknown {
  // Filter to only valid JavaScript identifiers (root variables only)
  const validParamNames = Object.keys(context).filter(key =>
    /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(key)
  );

  // Unwrap user input variables before passing to function
  const paramValues = validParamNames.map(name => {
    const value = context[name];
    // Unwrap user input wrapper objects
    if (value && typeof value === 'object' &&
      (value as any).__userInput === true &&
      (value as any).__literal === true) {
      return (value as any).value;
    }
    return value;
  });

  try {
    const evaluated: any = expressionSandboxOf(engine).evaluate(expression, validParamNames, paramValues, engine?.APPROVED_FUNCTIONS);
    if (!preserveObjects && typeof evaluated === 'object' && evaluated !== null &&
        !(evaluated.__userInput === true && evaluated.__literal === true)) {
      return JSON.stringify(evaluated);
    }
    return evaluated;
  } catch (error: any) {
    throw new Error('Expression evaluation failed: ' + error.message);
  }
}

// The process's sandbox (every engine shares it; an engine may carry another as expressionSandbox).
function expressionSandboxOf(engine?: Engine): ExpressionSandbox {
  return (engine as any)?.expressionSandbox || sharedSandbox();
}

/**
 * Security-aware variable setter for user input with AI-powered voice cleanup
 * Integrates with the variable resolution system and handles voice input processing
 */
async function setUserInputVariable(
  variables: Record<string, unknown>,
  key: string,
  value: unknown,
  sanitize: boolean = true,
  engine: Engine,
  questionContext?: string,
  asSpoken: boolean = false
): Promise<void> {
  let processedValue = value;

  // A digit step (SAY-GET `digits: { min, max }`) whose answer carries a digit count within that range
  // is taken as heard: its digits, in order, whatever words surround them ("es 41 34 …", "mi código es
  // 1 2 3 4 5 6"). The AI cleaner never rewrites them: gpt-4o-mini dropped or swapped a pair in about a
  // third of 16-digit card numbers spoken in groups, and no instruction or context line fixed that
  // (measured 2026-10-09; prod refused a valid card in ~34 calls in 7 days). An answer whose digit
  // count does not fit — a number said twice, a word, a number in words — still goes to the cleaner.
  // It also keeps card numbers, codes and account numbers away from the AI vendor.
  // A SAY-GET with `asSpoken` (opt-in) keeps a voice answer exactly as heard: neither reduced to its digits nor sent
  // to the AI cleaner, whose rule is also "extract only the digits". For an answer whose words carry meaning the
  // digits lose — an amount: "$1" reduced to "1" read as a keypad choice (2026-10-14), "$12.50" as "1250".
  // A ONE-key question (digits max 1) takes a key only when the WHOLE answer is that key: a digit inside a sentence is
  // never a key press, so such an answer is kept as spoken and never sent to the cleaner, which would extract its digit.
  // Dev 2026-10-14: "No, I want to make a payment for 1." at "press 1 for a receipt" was reduced to "1".
  const range = expectedDigits(engine.cargo?.digits);
  const digits = typeof value === 'string' ? value.replace(/\D/g, '') : '';
  const keyPress = typeof value === 'string' ? value.replace(/^[\s.,;:!?¿¡'"]+|[\s.,;:!?¿¡'"]+$/g, '') : '';
  if (sanitize && engine.cargo?.voice && asSpoken) {
    processedValue = value;
    logger.info('Voice answer kept as spoken (asSpoken)');
  } else if (sanitize && engine.cargo?.voice && range && range.max === 1) {
    processedValue = /^[0-9*#]$/.test(keyPress) ? keyPress : value;
    logger.info(/^[0-9*#]$/.test(keyPress) ? 'Voice key taken as heard' : 'Voice answer to a one-key question kept as spoken (not a key)');
  } else if (sanitize && engine.cargo?.voice && range && digits.length >= range.min && digits.length <= range.max) {
    processedValue = digits;
    logger.info(`Voice digits taken as heard (no AI cleanup): ${(processedValue as string).length} digits`);
  } else if (sanitize && typeof value === 'string' && engine.cargo?.voice && questionContext) {
    // Apply AI-powered voice cleanup if voice input is detected and AI is available
    try {
      processedValue = await cleanVoiceInput(value, questionContext, engine);
      logger.info(`Voice input processed: "${value}" → "${processedValue}"`);
    } catch (error: any) {
      logger.warn(`Voice cleanup failed, using original value: ${error.message}`);
      processedValue = value;
    }
  }

  // Mark user input as static literal data that should never be evaluated as code. It is stored as given: expressions
  // receive it as a value in the sandbox, never pasted into code, so escaping it protected nothing and every reader had
  // to undo it (a typed line break reached the readers as the two characters \n: prod 2026-11-21, an email and a phone
  // number on separate lines read as one international number).
  variables[key] = {
    __userInput: true,
    __literal: true,
    value: processedValue
  };
}

// ===============================================
// LEGACY COMPATIBILITY FUNCTIONS
// ===============================================

/**
 * Clean unified expression interface functions  
 * Maintains backward compatibility with existing code
 */
function interpolateMessage(
  template: string,
  contextStack: ContextEntry[],
  variables: Record<string, unknown> = {},
  engine: Engine
): string {
  if (!template) {
    logger.warn(`Empty template provided for interpolation`);
    return template;
  }

  if (template.includes("{{") && template.includes("}}")) {
    logger.debug(`Interpolating message template: ${template} with variables: ${JSON.stringify(variables)}`);
  } else {
    logger.debug(`No template placeholders found in: ${template}`);
    return template; // No interpolation needed
  }

  // For template interpolation, we should NOT apply security restrictions
  // Templates are developer-controlled, not user input
  const result = evaluateExpression(template, variables, contextStack, {
    securityLevel: 'none', // No security restrictions for templates
    allowLogicalOperators: true,
    allowMathOperators: true,
    allowComparisons: true,
    allowTernary: true,
    context: 'template-interpolation',
    returnType: 'string'
  }, engine);

  return String(result);
}

/**
 * Safe condition evaluation for boolean contexts
 * Maintains backward compatibility
 */
function evaluateSafeCondition(
  condition: string,
  variables: Record<string, unknown>,
  engine: Engine
): boolean {
  logger.debug(`Evaluating safe condition: ${condition} with variables: ${JSON.stringify(variables)}`);

  const result = evaluateExpression(condition, variables, [], {
    securityLevel: 'basic',
    context: 'condition-evaluation',
    returnType: 'boolean',
    allowComparisons: true,
    allowLogicalOperators: true
  }, engine);

  return Boolean(result);
}

// === ENHANCED FLOW CONTROL COMMANDS ===
// Universal commands that work during any flow
async function handleFlowControlCommands(input: string, engine: Engine, userId: string): Promise<string | null> {
  if (!input || typeof input !== 'string') {
    logger.warn(`handleFlowControlCommands received invalid input: ${typeof input} ${input}`);
    return null;
  }

  const currentFlowFrame = getCurrentFlowFrame(engine);
  const detectedCommand = detectSystemCommand(engine, input);

  if (!detectedCommand) {
    return null; // No system command detected
  }

  // Cancel/Abort commands - highest priority
  if (detectedCommand === 'cancel') {
    return await handleFlowExit(engine, userId, input);
  }

  // Handle pending interruption confirmations
  if (currentFlowFrame.pendingInterruption) {
    if (detectedCommand === 'switch') {
      return await handlePendingInterruptionSwitch(engine, userId);
    } else if (detectedCommand === 'continue') {
      return await handlePendingInterruptionContinue(engine, userId);
    }
  }

  // Help commands
  if (detectedCommand === 'help') {
    const helpResponse = handleFlowHelp(currentFlowFrame, engine);
    return helpResponse; // May be null if help is disabled or no guidance wanted
  }

  // Status/Where am I commands
  if (detectedCommand === 'status') {
    return handleFlowStatus(engine);
  }

  return null; // Command detected but not handled (shouldn't happen)
}

// Help handler for active flows
function handleFlowHelp(currentFlowFrame: FlowFrame, engine: Engine): string | null {
  // If help command is disabled, return null (no response)
  if (!engine.isCommandEnabled('help')) {
    return null;
  }

  const flowName = currentFlowFrame.flowName;
  const isFinancialFlow = flowName.toLowerCase().includes('payment') ||
    flowName.toLowerCase().includes('transfer') ||
    flowName.toLowerCase().includes('financial');

  const helpTitle = getSystemMessage(engine, 'cmd_help_title', { flowName });
  const availableCommands = getSystemMessage(engine, 'cmd_help_available_commands');

  let helpMessage = `${helpTitle}\n\n`;

  // Check if we have any enabled commands to show
  const enabledCommands = engine.getEnabledCommands();
  if (enabledCommands.length === 0) {
    // No commands available - return minimal response or null based on guidance config
    if (engine.guidanceConfig?.enabled === false) {
      return null; // Implementer wants no additional prompts at all
    }
    return `${helpTitle}\n\nNo commands are currently available.`;
  }

  helpMessage += `${availableCommands}\n`;

  // Only show commands that are enabled
  if (engine.isCommandEnabled('cancel')) {
    const cancelHelp = getSystemMessage(engine, 'cmd_help_cancel');
    helpMessage += `${cancelHelp}\n`;
  }
  if (engine.isCommandEnabled('status')) {
    const statusHelp = getSystemMessage(engine, 'cmd_help_status');
    helpMessage += `${statusHelp}\n`;
  }
  if (engine.isCommandEnabled('help')) {
    const helpHelp = getSystemMessage(engine, 'cmd_help_help');
    helpMessage += `${helpHelp}\n`;
  }

  helpMessage += `\n`;

  if (isFinancialFlow) {
    const financialWarning = getSystemMessage(engine, 'cmd_help_financial_warning');
    helpMessage += `${financialWarning}\n\n`;
  }

  // Show the last SAY message instead of generic "Continue with your response"
  if (currentFlowFrame.lastSayMessage) {
    const currentQuestion = getSystemMessage(engine, 'cmd_help_current_question');
    const respondInstruction = getSystemMessage(engine, 'cmd_help_respond_instruction');
    helpMessage += `${currentQuestion}\n${currentFlowFrame.lastSayMessage}\n\n`;
    helpMessage += respondInstruction;
  } else {
    const continueInstruction = getSystemMessage(engine, 'cmd_help_continue_instruction');
    helpMessage += continueInstruction;
  }

  return helpMessage;
}

// Status handler for active flows
function handleFlowStatus(engine: Engine): string {
  const currentFlowFrame = getCurrentFlowFrame(engine);
  const flowName = currentFlowFrame.flowName;
  const stepsRemaining = currentFlowFrame.flowStepsStack.length;
  const stackDepth = getCurrentStackLength(engine);
  const transactionId = currentFlowFrame.transaction.id.slice(0, 8);

  //TODO: Use the new centralized internationalization system!!!

  let statusMessage = `📊 **Flow Status**\n\n`;
  statusMessage += `Current Flow: ${flowName}\n`;
  statusMessage += `Steps Remaining: ${stepsRemaining}\n`;
  statusMessage += `Stack Depth: ${stackDepth}\n`;
  statusMessage += `Transaction ID: ${transactionId}\n\n`;

  if (currentFlowFrame.variables && Object.keys(currentFlowFrame.variables).length > 0) {
    statusMessage += `Collected Information:\n`;
    Object.entries(currentFlowFrame.variables).forEach(([key, value]) => {
      if (key.toLowerCase().includes('password') || key.toLowerCase().includes('secret')) {
        statusMessage += `• ${key}: [HIDDEN]\n`;
      } else {
        statusMessage += `• ${key}: ${value}\n`;
      }
    });
  }

  statusMessage += `\nContinue with your response to proceed.`;

  return statusMessage;
}

// === INTENT INTERRUPTION HANDLER ===
// Check if user input represents a strong intent to start a new flow
async function handleIntentInterruption(input: string, engine: Engine, userId: string): Promise<string | null> {
  const currentFlowFrame = getCurrentFlowFrame(engine);
  const currentFlowName = currentFlowFrame.flowName;

  logger.info(`handleIntentInterruption called with input: "${input}", currentFlow: "${currentFlowName}"`);

  // Check if we're waiting for user input to a SAY-GET or similar step
  // In this case, simple responses like "1", "2", etc. should not trigger intent interruption
  const isWaitingForInput = currentFlowFrame.pendingVariable ||
    currentFlowFrame.lastSayMessage ||
    currentFlowFrame.flowStepsStack.length > 0;

  logger.debug(`Interrupt intent analysis for: ${input} pendingVariable: ${currentFlowFrame.pendingVariable}, lastSayMessage: ${!!currentFlowFrame.lastSayMessage}, stepsLeft: ${currentFlowFrame.flowStepsStack.length}`);


  // The same intent detection as a new request (two-stage when the host configured it): a detected flow interrupts,
  // started with the arguments detection extracted.
  const detected = await detectFlowWithParameters(input, engine);
  const intentAnalysis = { isStrongIntent: !!detected, targetFlow: detected ? detected.flow.name : null, parameters: detected?.parameters || {}, originalInput: input };
  logger.debug(`Interruption detection: ${JSON.stringify({ targetFlow: intentAnalysis.targetFlow, parameters: intentAnalysis.parameters })}`);

  if (intentAnalysis.isStrongIntent && intentAnalysis.targetFlow) {
    // Check if the target flow is different from current flow
    if (intentAnalysis.targetFlow !== currentFlowName) {

      // For financial flows, require explicit confirmation
      const isCurrentFinancial = currentFlowName.toLowerCase().includes('payment') ||
        currentFlowName.toLowerCase().includes('transfer');

      return await handleRegularFlowInterruption(intentAnalysis, engine, userId);
    }
  }

  return null; // No strong intent interruption detected
}

// Analyze intent strength using AI
// Handle confirmed switch from pending interruption
async function handlePendingInterruptionSwitch(engine: Engine, userId: string): Promise<string> {
  const currentFlowFrame = getCurrentFlowFrame(engine);
  const targetFlow = currentFlowFrame.pendingInterruption?.targetFlow;
  const currentFlowName = currentFlowFrame.flowName;

  if (!targetFlow || typeof targetFlow !== 'string') {
    return getSystemMessage(engine, 'flow_switch_error', { targetFlow: 'unknown' });
  }

  // Clean up current flow
  TransactionManager.fail(currentFlowFrame.transaction, "User confirmed flow switch");
  popFromCurrentStack(engine);

  logger.info(`🔄 User confirmed switch from "${currentFlowName}" to "${targetFlow}"`);

  // Find and activate the target flow
  const targetFlowDefinition = engine.flowsMenu?.find(f => f.name === targetFlow);
  if (!targetFlowDefinition) {
    return getSystemMessage(engine, 'flow_switch_error', { targetFlow });
  }

  const newTransaction = TransactionManager.create(targetFlow, 'confirmed-switch', userId);

  const newFlowFrame: FlowFrame = {
    flowName: targetFlow,
    flowId: targetFlowDefinition.id,
    flowVersion: targetFlowDefinition.version || '1.0',
    safetyRevision: targetFlowDefinition.safetyRevision,
    flowStepsStack: cloneFlowValue(targetFlowDefinition.steps).reverse(),
    contextStack: [],
    inputStack: [],
    variables: getInitialVariables(engine, targetFlowDefinition), // Fresh variables for first flow activation
    transaction: newTransaction,
    userId: userId,
    startTime: Date.now()
  };

  pushToCurrentStack(engine, newFlowFrame);

  // Start the new flow
  const response = await playFlowFrame(engine);
  return `✅ **Switched to ${targetFlow}**\n\n${response}`;
}

// Handle continue from pending interruption
async function handlePendingInterruptionContinue(engine: Engine, userId: string): Promise<string> {
  const currentFlowFrame = getCurrentFlowFrame(engine);
  const currentFlowName = currentFlowFrame.flowName;

  // Clear the pending interruption
  delete currentFlowFrame.pendingInterruption;

  logger.info(`↩️ User chose to continue in "${currentFlowName}"`);

  let continueMessage = `✅ **Continuing ${currentFlowName}**\n\n`;

  // Show the last SAY message if we have one
  if (currentFlowFrame.lastSayMessage) {
    continueMessage += `${currentFlowFrame.lastSayMessage}`;
  } else {
    continueMessage += `Please continue with your response to proceed.`;
  }

  return continueMessage;
}

// Handle interruption of regular flows (more permissive)
async function handleRegularFlowInterruption(intentAnalysis: any, engine: Engine, userId: string): Promise<string> {
  try {
    logger.info(`🔄 Handling regular flow interruption for user ${userId}: ${intentAnalysis.originalInput}`);

    const currentFlowFrame = getCurrentFlowFrame(engine);
    const currentFlowName = currentFlowFrame.flowName;
    const targetFlow = intentAnalysis.targetFlow;
    const userInput = intentAnalysis.originalInput || '';
    const flowsMenu = engine.flowsMenu; // Access the global flows menu

    logger.info(`🔄 Processing flow interruption: "${userInput}" -> ${targetFlow}`);

    // For non-financial flows, allow graceful switching with option to resume
    TransactionManager.complete(currentFlowFrame.transaction);

    // IMPORTANT: Clear pendingVariable from interrupted flow to avoid stale state when resuming
    if (currentFlowFrame.pendingVariable) {
      logger.info(`🧹 Clearing stale pendingVariable '${currentFlowFrame.pendingVariable}' from interrupted flow`);
      delete currentFlowFrame.pendingVariable;

      // DON'T pop the SAY-GET step! Leave it on the stack so it can re-prompt when resumed
      logger.info(`🧹 Cleared pendingVariable but kept SAY-GET step on stack for proper resumption`);
    }

    // NEW: Instead of storing interrupted flows separately, create a new stack
    logger.info(`🔄 Creating new stack for interrupting flow: ${targetFlow}`);
    logger.info(`Current stack ${engine.flowStacks.length - 1} has ${getCurrentStackLength(engine)} flows, creating stack ${engine.flowStacks.length}`);

    // Create new stack and switch to it
    createNewStack(engine);

    // Remove current flow from original stack would be wrong here - we want to preserve it!
    // The flow will remain on its original stack and resume when we switch back

    logger.info(`🔄 Switching from "${currentFlowName}" to "${targetFlow}" (flow saved for potential resumption)`);

    // Activate the new flow
    const targetFlowDefinition = flowsMenu?.find(f => f.name === targetFlow);
    if (targetFlowDefinition) {
      const newTransaction = TransactionManager.create(targetFlow, 'intent-switch', userId);

      const newFlowFrame: FlowFrame = {
        flowName: targetFlow,
        flowId: targetFlowDefinition.id,
        flowVersion: targetFlowDefinition.version || '1.0',
        safetyRevision: targetFlowDefinition.safetyRevision,
        flowStepsStack: cloneFlowValue(targetFlowDefinition.steps).reverse(),
        contextStack: [], // Start with empty context - don't use interruption input
        inputStack: [],   // Start with empty input stack - new flow will get proper input next
        variables: { ...getInitialVariables(engine, targetFlowDefinition), ...(intentAnalysis.parameters || {}), __extracted_arguments: Object.keys(intentAnalysis.parameters || {}) }, // fresh variables + the arguments detection extracted (a model's: see formInitialReadings)
        transaction: newTransaction,
        userId: userId,
        startTime: Date.now()
      };

      // Start the new flow on the new stack
      pushToCurrentStack(engine, newFlowFrame);

      const response = await playFlowFrame(engine);

      // Use centralized messaging system for flow interruption
      const switchMessage = getSystemMessage(engine, 'flow_interrupted', {
        flowName: targetFlow,
        flowPrompt: getFlowPrompt(engine, targetFlow),
        previousFlowName: currentFlowName,
        previousFlowPrompt: getFlowPrompt(engine, currentFlowName)
      });

      return switchMessage + '\n\n' + response;
    }
    return getSystemMessage(engine, 'flow_not_found', { targetFlow });
  } catch (error: any) {
    logger.error(`Error handling regular flow interruption: ${error.message}`);
    logger.info(`Stack trace: ${error.stack}`);
    return getSystemMessage(engine, 'flow_switch_general_error', { errorMessage: error.message });
  }
}

// === EXIT HANDLING ===
async function handleFlowExit(engine: Engine, userId: string, input: string): Promise<string> {
  const currentStack = getCurrentStack(engine);
  const currentFlow = currentStack[currentStack.length - 1];
  const flowName = currentFlow?.flowName || 'unknown';

  // TODO Review if needed.
  /*
  const isFinancialFlow = flowName.toLowerCase().includes('payment') || 
                         flowName.toLowerCase().includes('transfer') ||
                         flowName.toLowerCase().includes('financial');
  */

  logger.info(`User requested exit from flow: ${flowName}`);

  // Clean up all flows with proper transaction logging
  const exitedFlows: string[] = [];
  let flow: FlowFrame;
  while (engine.flowStacks.length > 0) {
    const poppedStack = engine.flowStacks.pop();
    if (!poppedStack || poppedStack.length === 0) {
      break;
    }
    flow = poppedStack[0];
    logger.info(`Exiting flow: ${flow.flowName} due to user request`);
    TransactionManager.fail(flow.transaction, `User requested exit: ${input}`);
    exitedFlows.push(flow.flowName);
    auditLogger.logFlowExit(flow.flowName, userId, flow.transaction.id, 'user_requested');
  }
  initializeFlowStacks(engine); // Reset stacks after exit

  //const flowList = exitedFlows.length > 1 ? exitedFlows.join(', ') : exitedFlows[0];
  return getSystemMessage(engine, 'cmd_flow_exited', { flowName: exitedFlows[exitedFlows.length - 1] });
}

async function processActivity(input: string, userId: string, engine: WorkflowEngine): Promise<string | null> {
  try {
    // Custom logic for processing user activity
    logger.info(`Processing activity for user ${userId}: ${input}`);

    // Sanitize input
    const sanitizedInput = sanitizeInput(input);
    // A form submission's marker is not what the caller said: the models that judge the turn read the submitted text
    // (owner 2026-11-19: prod 'Busco GTA' sent from a product card was ranked as the marker, irrelevant 0.78).
    const submitted = engine.APPROVED_FUNCTIONS?.formSubmissionText?.(String(sanitizedInput));
    const judgedInput = typeof submitted === 'string' && submitted.trim() ? String(sanitizeInput(submitted)) : String(sanitizedInput);

    // Debug logging
    logger.info(`processActivity received input: ${JSON.stringify(input)}, sanitized: ${JSON.stringify(sanitizedInput)}`);
    logger.debug(`Current stack length: ${getCurrentStackLength(engine)}`);

    // A DISPATCH is consumed within the call that raised it; never carry one into another turn.
    engine.pendingDispatchFrom = null;
    let activatedThisTurn = false;
    // The reply ranker's verdict this turn. Only a new request is routed: after `answers` a later ordinary DISPATCH
    // (e.g. an answer with nothing usable in it) hands the turn to the host, so an answer never restarts its own flow.
    let ranked: ReplyOption | null = null;
    // `abort` is a RETURN: every flow ends and this is the turn's reply.
    let abortReply: string | null = null;
    // The global exit's flow, started once every flow has ended (a withdrawal, or *, EXIT, QUIT or SALIR).
    let exitStart: { flow: string; arguments: Record<string, unknown> } | null = null;
    let guardedRoutingFailed = false;
    let preDetected: any = undefined;
    // The reply the last contextual DISPATCH judged: a new request it found is detected from the same text.
    let dispatchReply: string = judgedInput;
    engine.dispatchIfMatched = async (frame,step) => {
      if(activatedThisTurn && step.responseParameters === undefined && step.responseVariable === undefined && step.responseChoices === undefined)return false;
      let declaration;
      // The message that started a flow answers no question yet, so it is not judged as a reply. A step that names the words to read
      // (responseInput: a value extracted from it) and keeps the question (responseStay) reads that value and can route nowhere (owner 2026-12-28).
      const readsNamedValue = step.responseInput !== undefined && !!step.responseChoices && !!step.responseStay && frame.variables[step.responseStay] === true
        && String(interpolateMessage(step.responseInput,frame.contextStack,frame.variables,engine)).trim() !== '';
      try { declaration = validateContextualResponseStep(step,engine.flowsMenu.find(flow=>flow.id===frame.flowId)); if(activatedThisTurn && declaration && !readsNamedValue)throw new Error('Typed contextual response cannot classify after a flow activation this turn'); } catch(error) { guardedRoutingFailed = true; throw error; }
      const question = interpolateMessage(step.responseContext,frame.contextStack,frame.variables,engine).trim();
      // The reply judged: the turn's own input, or the reply the flow names (responseInput, owner 2026-12-19). A flow that
      // keeps its reply and runs another flow first (an identity gate) names it, or the gate's last input is judged.
      const supplied = step.responseInput === undefined ? '' : String(sanitizeInput(interpolateMessage(step.responseInput,frame.contextStack,frame.variables,engine))).trim();
      let reply: string;
      if (supplied) { reply = supplied; logger.info(`Contextual DISPATCH in '${frame.flowName}': judging the reply the flow names (responseInput)`); }
      else if (step.responseInput !== undefined) { reply = judgedInput; logger.warn(`Contextual DISPATCH in '${frame.flowName}': responseInput resolved empty; judging this turn's input`); }
      else { reply = judgedInput; }
      dispatchReply = reply;
      // Parameters a question declares (responseParameters naming a variable) are read as they stand now; none is an empty list.
      if(declaration?.parametersFrom) {
        try { declaration.parameters = validateResponseParameters(frame.variables[declaration.parametersFrom] ?? []); } catch (error) { guardedRoutingFailed = true; throw error; }
      } else {
        // the step's own parameters, or none
      }
      if(declaration) {
        declaration.parameters = declaration.parameters.map((parameter: FlowParameterDefinition)=>({...parameter,description:interpolateMessage(parameter.description,frame.contextStack,frame.variables,engine).trim()}));
        if(declaration.parameters.some((parameter: FlowParameterDefinition)=>!parameter.description)) { guardedRoutingFailed=true; throw new Error('Contextual response parameter description resolved empty'); }
      }
      // The step's declared choices, as they stand now (a flow builds them for the question it asked).
      let choices: ReplyChoice[] = [];
      try { choices = declaration?.choices ? readResponseChoices(frame.variables[declaration.choices]) : []; } catch (error) { guardedRoutingFailed = true; throw error; }
      // A model error leaves this live continuation pending for the caller's error policy.
      let option: ReplyOption;
      let confident: boolean;
      let also: string[];
      // A reason question names what the caller does not want; empty (or no attribute) ranks the reply generically.
      const reasonFor = declaration?.reasonFor ? interpolateMessage(declaration.reasonFor,frame.contextStack,frame.variables,engine).trim() : '';
      // A question whose process is described (a form's user_description) offers `concern`; empty offers nothing more.
      const concern = renderConcern(declaration, frame, engine);
      // A rules question (responseRules): the question heard and the answers rule, interpolated; an empty one is a flow error.
      let rules: ReplyRules | null = null;
      if (step.responseRules) {
        rules = { heard: interpolateMessage(step.responseRules.heard,frame.contextStack,frame.variables,engine).trim(), answers: interpolateMessage(step.responseRules.answers,frame.contextStack,frame.variables,engine).trim(), none: step.responseRules.none ? interpolateMessage(step.responseRules.none,frame.contextStack,frame.variables,engine).trim() : '', new_request: step.responseRules.new_request ? interpolateMessage(step.responseRules.new_request,frame.contextStack,frame.variables,engine).trim() : '' };
        if (!rules.heard || !rules.answers) { guardedRoutingFailed = true; throw new Error('Contextual response rules resolved empty'); }
      } else {
        // the generic reply ranker
      }
      // A field's own question (responseGate): the process, the question and what it expects, interpolated.
      let gate: ReplyGate | null = null;
      if (step.responseGate) {
        const text = (value: unknown) => interpolateMessage(String(value || ''),frame.contextStack,frame.variables,engine).trim();
        gate = { process: text(step.responseGate.process), question: text(step.responseGate.question), expects: text(step.responseGate.expects) };
        if (!gate.question || !gate.expects) { guardedRoutingFailed = true; throw new Error('Contextual response gate resolved empty'); }
      } else {
        // the generic reply ranker, or a rules question
      }
      const shape = declaration?.shape ? frame.variables[declaration.shape] : undefined;
      // { classes: { about } }: the reply is one of the exclusive classes (buildReplyClasses)
      const classes = shape && typeof shape === 'object' && 'classes' in shape ? (shape as { classes: ReplyClasses }).classes : undefined;
      const grouped = shape && typeof shape === 'object' && !classes ? shape as { groups: ReplyGroup[], decline?: string, numericParameters?: Record<string,string>, questions?: Record<string,{label:string}>, agreements?: Record<string,{label:string}> } : undefined;
      let picks: Record<string,string> | undefined;
      try { ({ option, confident, also, picks } = await rankReply(reply,engine,question,choices,reasonFor,concern,shape === 'choice' ? 'choice' : 'noul',rules,gate,grouped?.groups,grouped?.questions,grouped?.agreements,classes)); } catch (error) {
        // A field's own question fails open (owner 2026-12-22): with no verdict the reply is an answer, and the field's validator still reads it.
        if (gate) {
          logger.warn(`Contextual DISPATCH in '${frame.flowName}': no verdict (${(error as Error)?.message}); the reply is taken as an answer`);
          option = 'answers'; confident = false; also = [];
        } else {
          guardedRoutingFailed = true; throw error;
        }
      }
      // A declared choice routed as a new request (route: 'new_request') leaves like one.
      const pickedChoice = option.startsWith(CHOICE_PREFIX) ? choices.find(c => CHOICE_PREFIX + c.key === option) : undefined;
      if (pickedChoice?.route === 'new_request') {
        logger.info(`Contextual DISPATCH in '${frame.flowName}': the reply picks '${pickedChoice.key}', declared a new request`);
        option = 'new_request';
      } else {
        // an ordinary option or choice
      }
      // responseStay: a new request cannot leave the question, it is one more reply that picked nothing. A clear withdrawal still ends the flows.
      if (option === 'new_request' && step.responseStay && frame.variables[step.responseStay] === true) {
        logger.info(`Contextual DISPATCH in '${frame.flowName}': a new request, and the question must be completed; the flow continues`);
        ranked = 'answers';
        frame.variables[declaration!.variable] = declaration!.parameters.length ? (step.responseGate || (frame.variables[declaration!.shape!] as any)?.groups ? { stayed: true } : {}) : { key: '', stayed: true };
        return false;
      } else {
        // the reply may leave, or it did not ask to
      }
      ranked = option.startsWith(CHOICE_PREFIX) ? 'answers' : option;
      // A menu with its own finish choice handles a withdrawal locally, without extracting any edits.
      if (picks && grouped?.decline && declaration && option === 'abort') {
        frame.variables[declaration.variable] = { groups: picks };
        return false;
      }
      if (picks && grouped && declaration && option === 'answers') {
        // Extract the union once, even when several choices share parameters.
        const selected = choices.filter(c => grouped.groups.some(g => picks[g.field] === c.key));
        // Always extract a directly requested number. For an optional numeric
        // argument, look for a number beyond any choices already identified.
        const numeric = grouped.numericParameters;
        const numbers = numeric ? findNumbers(reply) : [];
        for (const c of selected) {
          const index = numbers.findIndex(n => n.value === c.key);
          if (index >= 0) numbers.splice(index, 1);
        }
        const params = selected.flatMap(c => (c.parameters || []).filter(p =>
          !numeric?.[p.name] || numeric[p.name] === c.key || numbers.length > 0));
        const wanted = [...new Map(params.map(p=>[p.name,p])).values()];
        let args = {};
        if (wanted.length) {
          try {
            const context = question + '\nSelected options: ' + selected.map(c=>c.key).join(', ') +
              '. Extract only values explicitly supplied in the latest reply. Never infer a value from an option price or reuse a choice identifier.';
            args = await extractReplyParameters(reply, engine, context, wanted);
          } catch (error) {
            logger.warn(`Contextual DISPATCH in '${frame.flowName}': grouped argument extraction failed (${(error as Error)?.message}); ask for missing values`);
          }
        }
        frame.variables[declaration.variable] = { groups: picks, arguments: args };
        return false;
      }
      if (option.startsWith(CHOICE_PREFIX)) {
        // A declared choice is the whole answer, unless it declares arguments: they are extracted like a flow's, and the
        // pick stands when extraction finds none or fails (the flow asks for what is missing).
        let extractedArguments: Record<string, any> | null = null;
        // The choice's own arguments, or the parameters of the flow it starts (parameters_of).
        const flowNamed = pickedChoice?.parameters_of;
        const startedFlow = flowNamed ? engine.flowsMenu.find((f: FlowDefinition) => f.id === flowNamed || f.name === flowNamed) : undefined;
        const wantedParameters = (startedFlow ? startedFlow.parameters : pickedChoice?.parameters) as FlowParameterDefinition[] | undefined;
        if (flowNamed && !startedFlow) logger.warn(`Contextual DISPATCH in '${frame.flowName}': '${option}' names the unknown flow '${flowNamed}'; the pick stands without arguments`);
        else { /* no flow named, or a known one */ }
        if (wantedParameters?.length) {
          try {
            extractedArguments = await extractReplyParameters(reply,engine,question,wantedParameters);
          } catch (error) {
            logger.warn(`Contextual DISPATCH in '${frame.flowName}': extracting the arguments of '${pickedChoice?.key}' failed (${(error as Error)?.message}); the pick stands`);
            extractedArguments = {};
          }
        } else {
          // no arguments declared
        }
        frame.variables[declaration!.variable] = { key: option.slice(CHOICE_PREFIX.length), ...(also.length ? { also } : {}), ...(extractedArguments ? { arguments: extractedArguments } : {}) };
        logger.info(`Contextual DISPATCH in '${frame.flowName}': the reply picks '${option.slice(CHOICE_PREFIX.length)}'; the flow continues`);
        return false;
      } else if (option === 'answers') {
        if (declaration && !declaration.parameters.length) {
          // choices only: the reply picks none of them, so the flow asks again
          frame.variables[declaration.variable] = { key: '' };
        } else if (declaration) {
          // A confident answer is never lost: when extraction finds nothing (or fails) in a `verbatim` field, the
          // field is the reply as said. A default `answers` keeps extraction as the judge, so an empty field
          // stays empty and the flow asks again.
          const verbatim = confident ? verbatimReplyField(declaration.parameters) : null;
          let extracted: Record<string, any>;
          try {
            extracted = await extractReplyParameters(reply,engine,question,declaration.parameters);
          } catch (error) {
            if (verbatim) {
              logger.warn(`Contextual DISPATCH in '${frame.flowName}': extraction failed (${(error as Error)?.message}); the confident answer is kept as said`);
              extracted = {};
            } else if (step.responseGate) {
              // a field's own question: its validator still reads the reply
              logger.warn(`Contextual DISPATCH in '${frame.flowName}': extraction failed (${(error as Error)?.message}); the reply is an answer with nothing extracted`);
              extracted = {};
            } else {
              guardedRoutingFailed = true; throw error;
            }
          }
          if (verbatim && !(typeof extracted[verbatim] === 'string' && extracted[verbatim].trim())) {
            logger.info(`Contextual DISPATCH in '${frame.flowName}': nothing extracted from a confident answer; '${verbatim}' is the reply as said`);
            extracted = { ...extracted, [verbatim]: supplied || String(sanitizedInput) };
          } else {
            // extraction carried the field, or the answer was not confident or not open
          }
          frame.variables[declaration.variable] = extracted;
        } else {
          // no typed response: the flow reads the reply itself
        }
        logger.info(`Contextual DISPATCH in '${frame.flowName}': the reply answers the current question; the flow continues`);
        return false;
      } else if (option === 'concern') {
        // The caller objects to or misunderstands what the process does: nothing is extracted and no flow moves; the flow
        // reads `concern: true`, says what the process does and how to cancel, and asks again.
        ranked = 'concern';
        if (declaration) frame.variables[declaration.variable] = declaration.parameters.length ? { concern: true, concern_text: concern } : { key: '', concern: true, concern_text: concern };
        else { /* no typed response: the flow reads the reply itself */ }
        logger.info(`Contextual DISPATCH in '${frame.flowName}': the reply questions what this process does; the flow continues`);
        return false;
      } else if (option === 'asks') {
        // The reply is about the question itself: nothing is extracted and no flow moves; the flow that asked answers it or asks again.
        ranked = 'answers';
        frame.variables[declaration!.variable] = declaration!.parameters.length ? { asks: true } : { key: '', asks: true };
        logger.info(`Contextual DISPATCH in '${frame.flowName}': the reply asks about the question; the flow continues`);
        return false;
      } else if (option === 'unknown' || option === 'acknowledged' || option === 'stalling' || option === 'doubt' || option === 'unclear') {
        // A classes question: the flow reads the class and takes the exit it declares for it. No flow moves here.
        ranked = 'answers';
        frame.variables[declaration!.variable] = { key: '', class: option };
        logger.info(`Contextual DISPATCH in '${frame.flowName}': the reply is '${option}'; the flow takes its exit`);
        return false;
      } else if (option === 'irrelevant') {
        // The reply means nothing here: nothing is extracted, so the flow asks again, and no flow moves.
        ranked = 'answers';
        if (declaration) frame.variables[declaration.variable] = declaration.parameters.length ? (step.responseGate ? { irrelevant: true } : {}) : { key: '', irrelevant: true };
        else { /* no typed response: the flow reads the reply itself */ }
        logger.info(`Contextual DISPATCH in '${frame.flowName}': the reply means nothing here; the flow continues`);
        return false;
      } else if (option === 'none') {
        // A rules question's reply that fits no rule (owner 2026-12-16): the host answers it, no flow is started, and the
        // flows end as at a new request, with this step's recovery (a retained form is resumable).
        ranked = 'none';
        stampStepRecovery(step,frame,engine);
        terminateForDispatch(frame,engine);
        logger.info(`Contextual DISPATCH in '${frame.flowName}': the reply fits no rule; the host answers this turn`);
        return true;
      } else if (option === 'abort') {
        // No recovery stamp: the caller chose to stop, so the host has nothing to resume or post-mortem. The generic reply
        // answers, never the global exit (owner 2026-11-11: a model's reading of a withdrawal is not the caller's EXIT).
        abortReply = getSystemMessage(engine,'cmd_request_aborted');
        terminateForAbort(frame,engine);
        logger.info(`Contextual DISPATCH in '${frame.flowName}': the caller withdrew the request; every flow ended`);
        return true;
      } else {
        // Intent detection judges the reply with the exchange it answered, as the ranker did.
        const chatTurn = engine.lastChatTurn, chatTurnBefore = { ...chatTurn };
        const setChatTurn = (turn: { user?: ContextEntry; assistant?: ContextEntry }) => { delete chatTurn.user; delete chatTurn.assistant; Object.assign(chatTurn, turn); };
        // A reply the step names (responseInput) answered the step's own question, not the last exchange said in a flow (that
        // may be a gate's, such as the code question): intent detection reads that question with it.
        if (supplied) setChatTurn({ assistant: { role: 'assistant', content: question, timestamp: Date.now() } });
        else setChatTurn(flowExchangeBefore(engine, String(sanitizedInput)));
        if (step.onNoIntent === 'stay') {
          // Only a request a flow serves leaves (onNoIntent: 'stay'): intent detection decides now, and a reply it routes to
          // no flow (noise, a remark) is an answer to this question, so the flow continues. The decision is reused below.
          let detected: any;
          try { detected = await detectFlowWithParameters(reply, engine); } catch (error) { setChatTurn(chatTurnBefore); guardedRoutingFailed = true; throw error; }
          if (!detected || !detected.flow) {
            setChatTurn(chatTurnBefore);
            ranked = 'answers';
            if (declaration) frame.variables[declaration.variable] = declaration.parameters.length ? {} : { key: '' };
            else { /* no typed response: the flow reads the reply itself */ }
            logger.info(`Contextual DISPATCH in '${frame.flowName}': a new request no flow serves; the flow continues (onNoIntent: stay)`);
            return false;
          } else {
            preDetected = detected;
          }
        } else {
          // the ordinary new request: intent detection runs after the flows end
        }
        stampStepRecovery(step,frame,engine);
        terminateForDispatch(frame,engine);
        logger.info(`Contextual DISPATCH in '${frame.flowName}': a new request; this turn's input goes to intent detection`);
        return true;
      }
    };

    // The global exit (owner 2026-11-11): the whole answer *, EXIT, QUIT or SALIR ends every flow at any question, before any
    // reader, command or the reply ranker. The global exit's flow answers, else the generic reply. A question that declares a
    // choice of its own for an exit word (its key or a phrase is *, EXIT, QUIT or SALIR) reads the answer itself.
    if (getCurrentStackLength(engine) > 0 && isGlobalExit(String(sanitizedInput)) && !declaresExitChoice(getCurrentFlowFrame(engine))) {
      const exitFrame = getCurrentFlowFrame(engine);
      exitStart = globalExitStart(engine);
      terminateForExit(exitFrame, engine);
      logger.info(`Global exit ${JSON.stringify(sanitizedInput)} in '${exitFrame.flowName}': every flow ended; ${exitStart ? `'${exitStart.flow}' answers` : 'the generic reply answers'}`);
      if (!exitStart) return getSystemMessage(engine,'cmd_request_aborted');
      else { /* fall through: the global exit's flow starts below */ }
    } else if (getCurrentStackLength(engine) > 0 && (exitStart = textSwitchStart(String(sanitizedInput), getCurrentFlowFrame(engine), engine))) {
      // keypad 9 (see textSwitchStart): every flow ends and switch-to-text starts below
      const textFrame = getCurrentFlowFrame(engine);
      endFlowsFor(textFrame, engine, 'text_requested');
      logger.info(`Keypad 9 in '${textFrame.flowName}': every flow ended; '${exitStart.flow}' answers`);
    } else {
      // not an exit or a text switch, or no flow is active
    }

    // Check if we're already in a flow (using new stack-of-stacks)
    if (getCurrentStackLength(engine) > 0) {
      logger.info(`\n=== [${new Date().toISOString()}] Flow Handling query: ${input} ===`);
      logger.info(`Session: ${engine.sessionId?.slice(0, 8)}, User: ${userId}`);
      logger.info(`Current flow stack depth: ${getCurrentStackLength(engine)}`);

      const currentFlowFrame = getCurrentFlowFrame(engine);
      logger.info(`In flow: ${currentFlowFrame.flowName} (${currentFlowFrame.transaction.id.slice(0, 8)})`);

      // Check for universal flow control commands
      const flowControlResult = await handleFlowControlCommands(String(sanitizedInput), engine, userId);
      if (flowControlResult) {
        return flowControlResult;
      }

      // Check for strong intent interruption (new flows) - only if current flow AND all parent flows are interruptable
      const flowStacks = engine.flowStacks;
      const currentStackIndex = flowStacks.length - 1;
      const currentStack = flowStacks[currentStackIndex] || [];

      let isAnyFlowNonInterruptable = false;
      for (const flowFrame of currentStack) {
        const flowDefinition = engine.flowsMenu.find((f: FlowDefinition) => f.name === flowFrame.flowName);
        const isFlowInterruptable = flowDefinition?.interruptable ?? false; // Default to false

        if (!isFlowInterruptable) {
          isAnyFlowNonInterruptable = true;
          logger.debug(`Flow "${flowFrame.flowName}" in stack is not interruptable`);
          break;
        }
      }

      if (!isAnyFlowNonInterruptable) {
        const interruptionResult = await handleIntentInterruption(String(sanitizedInput), engine, userId);
        if (interruptionResult) {
          return interruptionResult;
        }
      } else {
        logger.debug(`Skipping intent interruption check - one or more flows in the stack are not interruptable`);
      }

      // Clear the last SAY message if we had one
      if (currentFlowFrame.lastSayMessage) {
        logger.info(`User responded to: "${currentFlowFrame.lastSayMessage}"`);
        delete currentFlowFrame.lastSayMessage;
      }

      // Add new input to enhanced context stack with role information
      addToContextStack(currentFlowFrame.contextStack, 'user', sanitizedInput);
      currentFlowFrame.inputStack = [sanitizedInput];

      logger.info(`Flow context updated. inputStack: ${JSON.stringify(currentFlowFrame.inputStack)}, contextStack length: ${currentFlowFrame.contextStack.length}`);

      try {
        const response = await playFlowFrame(engine);
        if (abortReply !== null) {
          logger.info(`Flow response (request withdrawn): ${abortReply}`);
          return abortReply;
        } else if (engine.pendingDispatchFrom === null) {
          logger.info(`Flow response: ${response}`);
          return response;
        } else {
          // DISPATCH ended every flow: fall through to the no-active-flow routing below with
          // this same input, exactly as if no flow had been active when the user spoke.
          logger.info(`DISPATCH from '${engine.pendingDispatchFrom}': routing ${JSON.stringify(sanitizedInput)} through intent detection`);
        }
      } catch (error: any) {
        if (!(error instanceof JSFEScheduledOutage)) logger.error(`Flow execution error: ${error.message}`);
        else { /* logged at warn where the tool was refused */ }
        logger.info(`Stack trace: ${error.stack}`);

        if (error instanceof JSFEScheduledOutage) {
          endFlowsForOutage(engine, userId);
          return error.reply;
        } else {
          // any other failure is reported below
        }
        if (error?.name === 'JSFEStepExpressionFailed' || error?.name === 'JSFERequiredSetFailed') {
          // A required SET that failed is the same (prod 2026-11-11 CA6619feed): popping only its frame left a resumable
          // stack that failed again on every turn.
          // A step whose expression threw (owner 2026-11-11): the host tells the caller, so every flow ends here, each
          // transaction failed — a frame left below the failed one would resume mid-task on the caller's next words.
          while (engine.flowStacks.length > 0) {
            for (const flow of engine.flowStacks.pop() || []) {
              TransactionManager.fail(flow.transaction, error.message);
              auditLogger.logFlowExit(flow.flowName, currentFlowFrame.userId, flow.transaction.id, 'flow_step_failed');
            }
          }
          initializeFlowStacks(engine);
        } else if (!guardedRoutingFailed && getCurrentStackLength(engine) > 0) {
          // Clean up failed flow
          const failedFrame = popFromCurrentStack(engine)!;
          TransactionManager.fail(failedFrame.transaction, error.message);
        } else {
          // no frame to clean up
        }

        throw new JSFEExecutionError(error.message, error);
      }
    }

    // Check if input should activate a new flow
    logger.debug(`No active flow, checking if input should activate new flow...`);

    // Set when we arrived here from a DISPATCH in the active-flow branch above.
    const dispatchedFrom = engine.pendingDispatchFrom;
    engine.pendingDispatchFrom = null;

    try {
      // The global exit's flow starts as a host start does: no intent detection.
      if (exitStart) engine.hostStart = exitStart;
      else { /* intent detection decides, or no activation this turn */ }
      const activatedFlow = exitStart ? await isFlowActivated(String(sanitizedInput), engine, userId) : activatedThisTurn || (ranked !== null && ranked !== 'new_request') ? null : await isFlowActivated(ranked === 'new_request' ? dispatchReply : String(sanitizedInput), engine, userId, preDetected);
      if (activatedFlow) activatedThisTurn = true;

      if (dispatchedFrom !== null) {
        engine.recordDispatch({ fromFlow: dispatchedFrom, matchedFlow: activatedFlow ? activatedFlow.name : null });
        if (activatedFlow) {
          // A flow serves the user now: the ended flows' outcome is swallowed.
          engine.clearFlowOutcome();
          logger.info(`DISPATCH from '${dispatchedFrom}': intent detection started '${activatedFlow.name}'; the ended flows' outcome (if any) is swallowed`);
        } else {
          // Nothing matched: the ended flows' ending stands — their outcome (if any) reaches the host.
          logger.info(`DISPATCH from '${dispatchedFrom}': intent detection matched no flow; the host answers this turn, with the ended flows' outcome (if any)`);
        }
      } else {
        // ordinary turn with no active flow — nothing to record
      }

      const activationOutage = activatedFlow ? openOutageWindow(engine.scheduledOutage) : null;
      if (activatedFlow && activationOutage && engine.scheduledOutage!.flows.includes(activatedFlow.id)) {
        logger.warn(`Scheduled outage until ${activationOutage.end}: '${activatedFlow.name}' does not start; the outage message answers`);
        endFlowsForOutage(engine, userId);
        return outageMessage(engine, activationOutage);
      } else {
        // no outage, or a flow it does not name
      }

      if (activatedFlow) {
        logger.info(`Flow activated: ${activatedFlow.name}`);

        // Clear lastChatTurn since we now have flow context
        const lastChatTurn = engine.lastChatTurn;
        if (lastChatTurn) {
          // Clear the existing properties
          delete lastChatTurn.user;
          delete lastChatTurn.assistant;
        }
        logger.debug(`Cleared lastChatTurn - now using flow context for AI operations`);

        const response = await playFlowFrame(engine);
        if (engine.pendingDispatchFrom === null) {
          logger.info(`Initial flow response: ${response}`);
          return response;
        } else {
          // A flow started by THIS turn's input reached DISPATCH before asking anything — it would
          // only re-route the words that just started it. The input is routed once per turn:
          // everything is already reset, so the host answers this turn. (Across turns there is no
          // limit: once a flow asks, the answer arrives as a new turn and may start another flow.)
          logger.error(`DISPATCH in '${engine.pendingDispatchFrom}' was reached before any SAY-GET after '${activatedFlow.name}' was activated by this same input — no second routing, the host answers this turn`);
          engine.pendingDispatchFrom = null;
          return null;
        }
      }
    } catch (error: any) {
      if (error instanceof JSFEScheduledOutage) {
        endFlowsForOutage(engine, userId);
        return error.reply;
      } else {
        // reported by the host
      }
      // Debug: re-thrown, and the host reports it (README, Host Responsibilities). At error here, with
      // processActivity's and updateActivity's lines, one AI timeout was four ERROR lines.
      logger.debug(`Flow activation error: ${error.message}`);
      logger.debug(`Stack trace: ${error.stack}`);

      // Let intent detection errors (AI timeout, communication failures) propagate to the host
      throw error;
    }

    logger.debug(`No flow activated for input: ${input}`);

    return null; // No flow activated - let the calling system handle this

  } catch (error: any) {
    // Debug: re-thrown to updateActivity and on to the host, which reports it.
    logger.debug(`Error processing activity for user ${userId}: ${error.message}`);
    logger.debug(`Stack trace: ${error.stack}`);

    // Re-throw as-is — let the host distinguish JSFEExecutionError from intent detection errors
    throw error;
  } finally {
    engine.dispatchIfMatched = null;
  }
}

// === WORKFLOW ENGINE CLASS ===
// Words an expression may use that are not flow variables: JavaScript keywords, literals and the built-ins the
// evaluation context provides (createSimplifiedEvaluationContext adds Object, Date, Math, String, Number, Boolean,
// Array and JSON; the global functions are the language's own).
const TEMPLATE_NON_VARIABLES = new Set([
  'true', 'false', 'null', 'undefined', 'NaN', 'Infinity', 'this', 'arguments',
  'typeof', 'instanceof', 'in', 'of', 'new', 'void', 'delete', 'return', 'function', 'var', 'let', 'const',
  'if', 'else', 'for', 'while', 'do', 'break', 'continue', 'switch', 'case', 'default', 'try', 'catch', 'finally', 'throw',
  'Object', 'Date', 'Math', 'String', 'Number', 'Boolean', 'Array', 'JSON', 'RegExp',
  'parseInt', 'parseFloat', 'isNaN', 'isFinite', 'encodeURIComponent', 'decodeURIComponent', 'encodeURI', 'decodeURI'
]);

/**
 * The root names a template expression reads — `{{ ... }}` without the braces — for the validator's
 * undefined-variable check. String literals are removed first; a name after `.` is a property, a name before a
 * `:` that follows `{` or `,` is an object key, and names the expression declares itself (function parameters,
 * var/let/const) are local. What is left are the variables and functions the expression needs from its scope.
 * Exported for tests.
 */
export function templateExpressionNames(expression: string): string[] {
  const code = String(expression || '')
    .replace(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g, '""')   // string literals
    .replace(/\/(?![*\/])(?:[^\/\\\n]|\\.)+\/[gimsuy]*/g, (m, offset, all) => {             // regex literals
      const before = all.slice(0, offset).trimEnd();
      return /(^|[=(,:!&|?{};]|return|typeof)$/.test(before) ? '""' : m;
    });
  const declared = new Set<string>();
  for (const m of code.matchAll(/function\s*[A-Za-z_$]*\s*\(([^)]*)\)/g)) {
    for (const p of m[1].split(',')) { const n = p.trim().split(/[\s=]/)[0]; if (n) declared.add(n); }
  }
  for (const m of code.matchAll(/\b(?:var|let|const)\s+([A-Za-z_$][\w$]*)/g)) declared.add(m[1]);
  for (const m of code.matchAll(/\(?\s*([A-Za-z_$][\w$]*(?:\s*,\s*[A-Za-z_$][\w$]*)*)\s*\)?\s*=>/g)) {
    for (const n of m[1].split(',')) declared.add(n.trim());
  }
  const names: string[] = [];
  const re = /[A-Za-z_$][\w$]*/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(code)) !== null) {
    const name = m[0];
    const before = code.slice(0, m.index);
    const after = code.slice(m.index + name.length);
    if (/\.\s*$/.test(before) && !/\.\.\.\s*$/.test(before)) continue;           // a property: x.name
    if (/^\s*:/.test(after) && /[{,]\s*$/.test(before)) continue;                  // an object key: { name: … }
    if (/[\w$]$/.test(before)) continue;                                              // inside a longer token
    if (TEMPLATE_NON_VARIABLES.has(name) || declared.has(name)) continue;
    if (!names.includes(name)) names.push(name);
  }
  return names;
}

/**
 * Thin wrappers (flow attribute `wraps`). A flow that wraps another (named by id or name) becomes the entry point in its
 * place: the wrapped flow loses `primary` and stays callable as a worker, and the wrapper takes the wrapped flow's
 * description, parameters, prompts and primary flag unless it declares its own, so intent detection reads one
 * description kept in one place. Copies are returned; the host's flow objects are not changed. A `wraps` that names no
 * flow in the menu is logged and ignored. Without any `wraps`, the menu is returned as given.
 */
/**
 * For each flow, the primaries whose call graph reaches it, each with its description up to its 'Not:' list as a label.
 * Edges are a flow's literal references to another flow (a FLOW step's value, a gate's or a call's flow, wraps); a
 * templated target is not followed. Frozen: read in expressions as $callers['<flow>'].
 */
/** $data.gate_exits, validated: {'<gate flow>': [{key, label}]}. Malformed fails at load; absent is {}. */
export function gateExitsOf(data: Record<string, unknown> | undefined): Record<string, { key: string; label: string }[]> {
  const declared = (data as any)?.gate_exits;
  if (declared === undefined) return Object.freeze({}) as Record<string, { key: string; label: string }[]>;
  if (!declared || typeof declared !== 'object' || Array.isArray(declared)) throw new Error('$data.gate_exits must be an object keyed by gate flow');
  const out: Record<string, { key: string; label: string }[]> = {};
  for (const [gate, exits] of Object.entries(declared)) {
    if (!Array.isArray(exits) || exits.some((e: any) => !e || typeof e.key !== 'string' || !e.key.trim() || typeof e.label !== 'string' || !e.label.trim())) throw new Error(`$data.gate_exits['${gate}'] must be a list of {key, label}`);
    out[gate] = Object.freeze(exits.map((e: any) => Object.freeze({ key: String(e.key).trim(), label: String(e.label).trim() }))) as { key: string; label: string }[];
  }
  return Object.freeze(out);
}

export function primaryCallersOf(flowsMenu: FlowDefinition[]): Record<string, { id: string; label: string }[]> {
  const ids = new Set(flowsMenu.map(f => f?.id).filter(Boolean));
  const edges = new Map<string, string[]>();
  for (const flow of flowsMenu) {
    if (!flow?.id) continue;
    const refs = new Set<string>();
    JSON.stringify(flow, (key, value) => {
      if (['value', 'flow', 'wraps', 'call'].includes(key) && typeof value === 'string' && ids.has(value) && value !== flow.id) refs.add(value);
      return value;
    });
    edges.set(flow.id, [...refs]);
  }
  const callers: Record<string, { id: string; label: string }[]> = {};
  for (const primary of flowsMenu.filter(f => f?.primary === true)) {
    const label = String(primary.description || primary.name || primary.id).split(/\s+Not:/)[0].trim().slice(0, 240);
    const seen = new Set<string>([primary.id]);
    const queue = [...(edges.get(primary.id) || [])];
    while (queue.length) {
      const id = queue.shift()!;
      if (seen.has(id)) continue;
      seen.add(id);
      (callers[id] = callers[id] || []).push({ id: primary.id, label });
      queue.push(...(edges.get(id) || []));
    }
  }
  return Object.freeze(Object.fromEntries(Object.entries(callers).map(([k, v]) => [k, Object.freeze(v.map(c => Object.freeze(c)))]))) as Record<string, { id: string; label: string }[]>;
}

export function applyWraps(flowsMenu: FlowDefinition[]): FlowDefinition[] {
  if (!Array.isArray(flowsMenu) || !flowsMenu.some(f => f && typeof f.wraps === 'string' && f.wraps)) {
    return flowsMenu;
  } else {
    const menu = flowsMenu.map(f => (f ? { ...f } : f));
    const find = (ref: string) => menu.find(f => f && (f.id === ref || f.name === ref));
    for (const wrapper of menu) {
      if (!wrapper || typeof wrapper.wraps !== 'string' || !wrapper.wraps) {
        continue;
      } else {
        const target = find(wrapper.wraps);
        if (!target || target === wrapper) {
          logger.warn(`Flow ${wrapper.id} wraps "${wrapper.wraps}", which is not in the flows menu: ignored`);
        } else {
          const inherit = <K extends keyof FlowDefinition>(k: K) => {
            if (wrapper[k] === undefined || wrapper[k] === '') {
              (wrapper as any)[k] = target[k];
            } else {
              // the wrapper's own value stands
            }
          };
          inherit('description');
          inherit('parameters');
          inherit('primary');
          for (const k of Object.keys(target).filter(k => /^prompt(_|$)/.test(k))) {
            inherit(k as keyof FlowDefinition);
          }
          target.primary = false;
          logger.info(`Flow ${wrapper.id} wraps ${target.id}: ${target.id} is a worker, ${wrapper.id} the entry point`);
        }
      }
    }
    return menu;
  }
}

/** Records the branch order of every CASE/SWITCH step, so it survives unordered serialization (e.g. DynamoDB Maps). */
function setBranchOrders(flows: FlowDefinition[]): void {
  const setBranchOrder = (step: FlowStep): void => {
    if (!step || typeof step !== 'object') return;

    // Set _branchOrder on CASE or SWITCH steps that have branches
    if ((step.type === 'CASE' || step.type === 'SWITCH') && step.branches && typeof step.branches === 'object') {
      step._branchOrder = Object.keys(step.branches);

      // Recurse into each branch step (branches may themselves contain CASE/SWITCH)
      for (const branchStep of Object.values(step.branches)) {
        setBranchOrder(branchStep as FlowStep);
      }
    }

    // Also recurse into onFail steps
    if (step.onFail) {
      setBranchOrder(step.onFail);
    }
  };

  for (const flow of flows) {
    if (flow.steps && Array.isArray(flow.steps)) {
      for (const step of flow.steps) {
        setBranchOrder(step);
      }
    }
  }
}

/** A flow set compiled once and shared by every engine of the process: definitions only, deep-frozen, no session or host state.
 *  Compiling is most of an engine's construction, so a host that serves many requests from one set prepares it once. */
export class PreparedFlowSet {
  declare readonly sourceFlowDeclarations: Array<FlowDefinition | FlowDeclaration>;
  declare readonly flowsMenu: FlowDefinition[];
  declare readonly toolsRegistry: ToolDefinition[];
  declare readonly sharedData?: Record<string, unknown>;
  declare readonly primaryCallers: Record<string, { id: string; label: string }[]>;
  declare readonly gateExits?: Record<string, { key: string; label: string }[]>;
  private recoveryIdentity?: Promise<{protocol:number;runtime:string;definitions:string}>;

  constructor(flowsMenu: Array<FlowDefinition | FlowDeclaration>, toolsRegistry: ToolDefinition[]) {
    this.sourceFlowDeclarations = cloneFlowValue(flowsMenu);
    const compiledFlows = compileFlowDeclarations(cloneFlowValue(this.sourceFlowDeclarations), {tools:toolsRegistry}) as FlowDefinition[];
    for (const flow of compiledFlows) {
      if (flow.safetyRevision !== undefined && (typeof flow.safetyRevision !== 'string' || !flow.safetyRevision.trim() || flow.safetyRevision !== flow.safetyRevision.trim())) throw new Error('Invalid safetyRevision for flow '+flow.id);
    }
    this.flowsMenu = applyWraps(compiledFlows.filter(flow => (flow as any)?.library === undefined)); // the shared data entry is read through $data, never run
    if(toolsRegistry.some(tool=>ACTION_TOOLS.some(internal=>internal.id===tool.id)))throw new Error('Internal JSFE action tool identities are reserved');
    this.toolsRegistry = [...toolsRegistry,...ACTION_TOOLS] as ToolDefinition[];
    this.sharedData = flowSetData(this.sourceFlowDeclarations, this.flowsMenu);
    this.primaryCallers = primaryCallersOf(this.flowsMenu);
    this.gateExits = gateExitsOf(this.sharedData);
    setBranchOrders(this.flowsMenu);
  }

  /** The same for every engine of the set: computed once. */
  actionRecoveryIdentity(): Promise<{protocol:number;runtime:string;definitions:string}> {
    if (!this.recoveryIdentity) this.recoveryIdentity = createActionRecoveryIdentity({flows:this.flowsMenu,tools:this.toolsRegistry});
    return this.recoveryIdentity;
  }
}

/** Compile a flow set for reuse: pass the result to `new WorkflowEngine` in place of the flows, one engine per request. */
export function prepareFlowSet(flowsMenu: Array<FlowDefinition | FlowDeclaration>, toolsRegistry: ToolDefinition[]): PreparedFlowSet {
  const set = new PreparedFlowSet(flowsMenu, cloneFlowValue(toolsRegistry));
  for (const part of [set.sourceFlowDeclarations, set.flowsMenu, set.toolsRegistry, set.primaryCallers, set.gateExits]) deepFreeze(part);
  return set;
}

function deepFreeze(value: any): void {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return;
  Object.freeze(value);
  for (const key of Reflect.ownKeys(value)) deepFreeze(value[key]);
}

export class WorkflowEngine implements Engine {
  /** Today's date in the tenant's time zone ("Wednesday, December 9, 2026"), set by the host: every rank_reply request carries it. Unset: none does. */
  public todaysDate?: string;
  private _actionPersistence: 'durable' | 'session-only' = 'durable';
  /** Native actions require durable storage unless the host deliberately selects session-only guards. */
  public get actionPersistence(): 'durable' | 'session-only' { return this._actionPersistence; }
  public set actionPersistence(mode: 'durable' | 'session-only') {
    actionPersistenceMode(mode);
    if (mode === 'session-only' && this.actionJournal) throw new Error('Session-only actions cannot attach a durable journal');
    this._actionPersistence = actionPersistenceMode(mode);
  }
  /** Host-injected durable action journal. Missing storage never implicitly enables session-only actions. */
  public actionJournal?: {
    claim(input: {sessionId:string;record:any;action:any;checkpoint?:any}): Promise<any>;
    complete(input: {sessionId:string;record:any;action:any;outcome:any;checkpoint?:any}): Promise<any>;
    checkpoint(input: {sessionId:string;keys?:string[];receipts?:Array<{key:string;sequence:number}>}): Promise<number>;
    pending(input: {sessionId:string}): Promise<any>;
  };
  private readonly flowSet!: PreparedFlowSet;
  /** Loaded definitions are immutable after activation. Hot reload constructs a new engine. */
  public async getActionRecoveryIdentity(): Promise<{protocol:number;runtime:string;definitions:string}> {
    if (this.actionJournal) {
      for (const method of ['claim','complete','checkpoint','pending']) {
        if (typeof (this.actionJournal as any)[method] !== 'function') throw new Error('Durable action journal requires ' + method);
      }
    }
    return this.flowSet.actionRecoveryIdentity();
  }
  public cargo: Record<string, unknown> | undefined;
  public flowsMenu: FlowDefinition[];
  private readonly sourceFlowDeclarations: Array<FlowDefinition | FlowDeclaration>;
  private readonly namedFunctionNamespaces = new Map<string, Record<string, unknown>>();
  declare readonly expressionSandbox: ExpressionSandbox;
  /** The flow set's shared data, read in expressions as $data.<name>: deep-frozen, never persisted in session variables. */
  public sharedData?: Record<string, unknown>;
  // $callers: for each flow, the primaries whose call graph reaches it ({id, label}); a gate offers them as its use cases.
  public primaryCallers?: Record<string, { id: string; label: string }[]>;
  // $gateExits: the set's declared exits from a gate ($data.gate_exits: {'<gate flow>': [{key, label}]}), what needs no
  // passage through it (a payment link); a gate offers them as choices that leave as a new request.
  public gateExits?: Record<string, { key: string; label: string }[]>;
  /** Sets the branch order of flows a host added to flowsMenu after construction (e.g. flowsMenu.unshift(...systemFlows)). */
  ensureBranchOrder(): void {
    setBranchOrders(this.flowsMenu);
  }

  /** A detached authoring copy; engine compilation and validation never become editor source. */
  public getFlowDeclarations(): Array<FlowDefinition | FlowDeclaration> {
    return cloneFlowValue(this.sourceFlowDeclarations);
  }
  /** Engine-only lexical helpers for the current definition, never persisted in session variables. */
  public getNamedFunctionNamespace(): Record<string, unknown> | undefined {
    if (!this.namedFunctionNamespaces.size) return undefined;
    const stack = this.flowStacks[this.flowStacks.length - 1] || [];
    const current = stack[stack.length - 1];
    if (!current) return undefined;
    const definition = this.flowsMenu.find(flow => flow.id === current.flowId);
    const namespaceFor = (flow: FlowDefinition | undefined): Record<string, unknown> | undefined => {
      const source = (flow?.metadata?.declaration as any)?.source;
      return typeof source === 'string' ? this.namedFunctionNamespaces.get(source) : undefined;
    };
    // Generated workers retain the authoring source. A declared worker with no helpers
    // cannot accidentally borrow similarly named functions from an unrelated caller.
    if ((definition?.metadata?.declaration as any)?.version >= 1) return namespaceFor(definition);
    const parameters = new Set((definition?.parameters || []).map(parameter => parameter.name));
    for (const name of ['form', 'rf_form', 'owner', 'form_instance', 'parent_form']) {
      if (!parameters.has(name)) continue;
      const value = current.variables?.[name];
      if (typeof value !== 'string' || !value) continue;
      const state = (this.cargo?.forms as any)?.[value];
      // An explicit form owner is authoritative, including a missing/retired owner.
      // Never substitute a newer caller's similarly named functions for that scope.
      if (!state) return undefined;
      const owner = this.flowsMenu.find(flow => flow.id === state.definition);
      return namespaceFor(owner);
    }
    // Provider/form system workers may evaluate templates authored by their caller.
    // Search this active stack only: paused and newer sessions never supply a scope.
    for (let index = stack.length - 2; index >= 0; index--) {
      const caller = this.flowsMenu.find(flow => flow.id === stack[index].flowId);
      if ((caller?.metadata?.declaration as any)?.version >= 1) return namespaceFor(caller);
    }
    return undefined;
  }
  public toolsRegistry: ToolDefinition[];
  public APPROVED_FUNCTIONS: ApprovedFunctions;
  public sessionId: string;
  public createdAt: Date;
  public lastActivity: Date;
  public language?: string;
  public messageRegistry?: MessageRegistry;
  public guidanceConfig?: GuidanceConfig;
  public globalVariables?: Record<string, unknown>;
  public aiCallback: AiCallbackFunction;
  public aiTimeOut: number;
  /**
   * Opt-in (default false): check every tool result against its tool's `returns` schema and log a
   * warning on a mismatch. Diagnostic only — a result is never altered or withheld because of it.
   */
  public validateToolReturns: boolean = false;
  /**
   * Opt-in (default 'single-call'): how intent detection asks aiCallback. 'two-stage': stage 1 picks the flow
   * (from the primaries' descriptions only), stage 2 extracts the SELECTED flow's parameters; each call carries
   * both executors' instructions (`llm`, `systemOne`) as its 4th argument — see jsfe/host intent-stages.
   * 'single-call': the original one call that picks a flow and extracts parameters for every flow at once.
   */
  public intentDetection: 'single-call' | 'two-stage' = 'single-call';
  /** This turn's host start (ContextEntry.start), or null. */
  public hostStart: { flow: string; arguments?: Record<string, unknown> } | null = null;
  /**
   * Opt-in (default false): log one warning when a tool returns a failure (`success: false` or a
   * non-zero `error`), with the tool and its message, digit runs masked. Diagnostic only.
   */
  public logToolFailures: boolean = false;
  /**
   * Opt-in (default null, no bound): returns the milliseconds a tool call may still take before the host's deadline, already
   * net of the time the host keeps for the rest of the turn; null when it has no deadline. Read when each tool call (and each
   * retry) starts: a declared `timeout` longer than this is shortened to it, and at 0 or less the tool is not called.
   */
  public toolTimeLeft: (() => number | null) | null = null;
  private _scheduledOutage: ScheduledOutage | null = null;
  /** A scheduled outage (validateScheduledOutage); null is none. Assigning a malformed one throws. */
  public get scheduledOutage(): ScheduledOutage | null { return this._scheduledOutage; }
  public set scheduledOutage(value: ScheduledOutage | null) { this._scheduledOutage = value == null ? null : validateScheduledOutage(value); }
  /**
   * Set by a DISPATCH step to the name of the flow that dispatched; processActivity consumes it
   * within the same call and routes the turn's input to intent detection. Never persisted.
   */
  public pendingDispatchFrom: string | null = null;
  /** Internal per-turn routing callback; never serialized or retained across updateActivity calls. */
  public dispatchIfMatched: ((frame: FlowFrame, step: any) => Promise<boolean>) | null = null;

  // Command management for different application types (chat vs voice vs automation)
  private enabledCommands: Set<string>;
  private commandsEnabled: boolean;

  // Private session context - engine works directly with session data (no copying!)
  private sessionContext: EngineSessionContext | null = null;

  set logger(value: Logger) {
    logger = withPiiRedaction(value);
  }

  get logger(): Logger {
    return logger;
  }

  // Session-specific properties as getters - work directly with session data
  get flowStacks(): FlowFrame[][] {
    return this.sessionContext?.flowStacks || [[]];
  }

  get globalAccumulatedMessages(): string[] {
    return this.sessionContext?.globalAccumulatedMessages || [];
  }

  get lastChatTurn(): { user?: ContextEntry; assistant?: ContextEntry } {
    return this.sessionContext?.lastChatTurn || {};
  }

  /**
   * Engine-internal: note a tool call about to be attempted on the current session.
   * Called by callTool before anything is sent. Public only so the module-level tool
   * executor can reach the private session; hosts READ the result from
   * `engineSessionContext.lastTurnToolCalls` and never call this.
   */
  recordToolCall(record: ToolCallRecord): void {
    if (!this.sessionContext) {
      return; // no active updateActivity — nothing to attribute the call to
    }
    if (!Array.isArray(this.sessionContext.lastTurnToolCalls)) {
      this.sessionContext.lastTurnToolCalls = [];
    }
    this.sessionContext.lastTurnToolCalls.push(record);
  }

  /**
   * Initialize a new EngineSessionContext for a user session.
   * If hostLogger is null, uses the global default logger.
   * @param hostLogger - Logger instance for this session. Must implement info, warn, error, and debug methods.
   * @param aiCallback - Callback function for AI operations
   * @param flowsMenu - List of available flow definitions
   * @param toolsRegistry - List of available tool definitions
   * @param APPROVED_FUNCTIONS - Approved functions for the engine
   * @param globalVariables - Optional global variables shared across all new flows
   * @param validateOnInit - Whether to perform validation on initialization (default: true)
   * @param language - Optional language code for localization
   * @param aiTimeOut - Optional timeout in milliseconds for AI calls (default: 2000ms)
   * @param messageRegistry - Optional message registry for custom messages
   * @param guidanceConfig - Optional guidance configuration for AI interactions
   * @example
   *   const engine = new WorkflowEngine(logger, aiCallback, flowsMenu, toolsRegistry, APPROVED_FUNCTIONS);
   *   // With custom timeout:
   *   const engine = new WorkflowEngine(logger, aiCallback, flowsMenu, toolsRegistry, APPROVED_FUNCTIONS, [], true, 'en', 1000);
  */
  constructor(
    hostLogger: Logger | null,
    aiCallback: AiCallbackFunction,
    flowsMenu: Array<FlowDefinition | FlowDeclaration> | PreparedFlowSet, // prepareFlowSet(...): compiled once, shared by engines
    toolsRegistry: ToolDefinition[], // [] with a prepared set
    APPROVED_FUNCTIONS: ApprovedFunctions,
    globalVariables?: Record<string, unknown>, // Optional global variables shared across all new flows
    validateOnInit?: boolean,
    language?: string,
    aiTimeOut?: number, // Optional AI timeout in milliseconds (default 2000ms)
    messageRegistry?: MessageRegistry,
    guidanceConfig?: GuidanceConfig
  ) {
    // Validate logger compatibility
    if (hostLogger) {
      const requiredMethods = ['info', 'warn', 'error', 'debug'];
      for (const method of requiredMethods) {
        if (typeof (hostLogger as any)[method] !== 'function') {
          logger.warn(`Provided hostLogger is missing required method: ${method}. Falling back to default logger.`);
          hostLogger = null;
        }
      }
    }

    hostLogger = hostLogger || logger; // Fallback to global fake logger if none provided
    logger = withPiiRedaction(hostLogger); // Assign to global logger (a SAY-GET's `pii` answer never reaches it)

    this.aiCallback = aiCallback;
    // Flow expressions and named functions run in the process's sandbox, never in the host's realm; non-enumerable, never serialized.
    Object.defineProperty(this, 'expressionSandbox', {value: sharedSandbox(), enumerable: false, writable: false});
    // A prepared set is shared as it is (it carries its own tools); anything else is compiled for this engine alone.
    if (flowsMenu instanceof PreparedFlowSet && toolsRegistry?.length) throw new Error('A prepared flow set carries its tools: prepare them with it');
    const flowSet = flowsMenu instanceof PreparedFlowSet ? flowsMenu : new PreparedFlowSet(flowsMenu, toolsRegistry);
    this.flowSet = flowSet;
    this.sourceFlowDeclarations = flowSet.sourceFlowDeclarations;
    this.flowsMenu = flowSet.flowsMenu;
    this.toolsRegistry = flowSet.toolsRegistry;
    const receipt=(reply:any)=>reply;
    this.APPROVED_FUNCTIONS = {...APPROVED_FUNCTIONS,
      jsfeClaimAction: async ({record,action}:any)=>receipt(this.actionPersistence === 'session-only'
        ? claimSessionAction(this.cargo,record,action)
        : this.actionJournal
        ? await this.actionJournal.claim({sessionId:this.sessionId,record,action,checkpoint:resumableActionSession(this.sessionContext,this.flowsMenu,await this.getActionRecoveryIdentity())})
        : {status:'hold',outcome:{status:'unknown',reason:'durable_journal_unavailable'}}),
      jsfeCompleteAction: async ({record,action,outcome}:any)=>receipt(this.actionPersistence === 'session-only'
        ? completeSessionAction(this.cargo,record,action,outcome)
        : this.actionJournal
        ? await this.actionJournal.complete({sessionId:this.sessionId,record,action,outcome,checkpoint:resumableActionSession(this.sessionContext,this.flowsMenu,await this.getActionRecoveryIdentity())})
        : {status:'unknown',outcome:{status:'unknown',reason:'durable_journal_unavailable'}}),
    };
    for (const flow of this.flowsMenu) {
      if (!((flow.metadata?.declaration as any)?.version >= 1) || !(flow as any).functions) continue;
      const functions = compileNamedFunctions((flow as any).functions, {approvedFunctions:this.APPROVED_FUNCTIONS,label:flow.id,sandbox:this.expressionSandbox});
      if (!functions) continue;
      if (Object.prototype.hasOwnProperty.call(flow.variables || {}, 'fn') || (flow.parameters || []).some(parameter => parameter.name === 'fn') || Object.prototype.hasOwnProperty.call(this.APPROVED_FUNCTIONS, 'fn') || Object.prototype.hasOwnProperty.call(globalVariables || {}, 'fn')) throw new Error('Named functions '+flow.id+': fn is a reserved evaluation namespace');
      this.namedFunctionNamespaces.set(flow.id, functions);
    }
    this.sharedData = flowSet.sharedData;
    this.primaryCallers = flowSet.primaryCallers;
    this.gateExits = flowSet.gateExits;
    if (['$data', '$callers', '$gateExits'].some(name => Object.prototype.hasOwnProperty.call(this.APPROVED_FUNCTIONS, name) || Object.prototype.hasOwnProperty.call(globalVariables || {}, name))) throw new Error('$data is a reserved evaluation namespace');
    this.globalVariables = globalVariables ? { ...globalVariables } : {}; // Copy global variables to prevent external mutations
    this.aiTimeOut = aiTimeOut ?? 2000; // Default to 2000ms (2 seconds)

    // if validateOnInit is not provided, default to true
    validateOnInit = validateOnInit !== undefined ? validateOnInit : true;

    this.language = language;
    this.messageRegistry = messageRegistry;

    this.guidanceConfig = guidanceConfig || {
      enabled: true,
      mode: 'prepend',
      separator: '\n\n',
      contextSelector: 'auto'
    };

    // Initialize command management (all commands enabled by default)
    this.commandsEnabled = true;
    this.enabledCommands = new Set(['cancel', 'help', 'status', 'switch', 'continue']);

    // No longer initialize session-specific data in constructor - it's now in sessionContext
    this.sessionId = globalThis.crypto.randomUUID();
    this.createdAt = new Date();
    this.lastActivity = new Date();

    // Perform global flow validation on initialization
    if (validateOnInit && this.flowsMenu.length > 0) {
      this.performInitializationValidation();
    }
  }

  /**
   * Initialize a new session context for a user session.
   *
   * @param userId - User identifier for this session
   * @param sessionId - Unique identifier for the session
   * @param language - Optional language code for this session (defaults to engine's language)
   * @returns EngineSessionContext object that should be persisted by the host
   * @throws Error if logger does not implement all required methods
   *
   * @example
   *   const engine = new WorkflowEngine(...);
   *   const session = engine.initSession('user-123', 'session-456', 'en');
   */
  initSession(userId: string, sessionId: string, language?: string): EngineSessionContext {

    const engineSessionContext: EngineSessionContext = {
      ...(this.actionJournal || this.actionPersistence === 'session-only' ? {actionPersistence:this.actionPersistence} : {}),
      sessionId: sessionId || globalThis.crypto.randomUUID(),
      userId: userId,
      createdAt: new Date(),
      lastActivity: new Date(),
      continuationSafetyRevisions: Object.fromEntries((this.flowsMenu || []).filter(flow=>flow.safetyRevision !== undefined).map(flow=>[flow.id,flow.safetyRevision!])),
      flowStacks: [[]], // Initialize as array with one empty stack (pure data)
      globalAccumulatedMessages: [],
      lastChatTurn: {},
      globalVariables: this.globalVariables ? { ...this.globalVariables } : {},
      cargo: {},
      response: null, // Initialize with no response
      completedTransactions: [], // Initialize with no completed transactions
      language: language || this.language // Use provided language or fallback to engine's language
    };

    logger.info(`Engine session initialized: ${engineSessionContext.sessionId} for user: ${userId}`);
    return engineSessionContext;
  }

  async updateActivity(contextEntry: ContextEntry, engineSessionContext: EngineSessionContext): Promise<EngineSessionContext> {
    try {
      if (engineSessionContext.actionPersistence && engineSessionContext.actionPersistence !== this.actionPersistence) {
        throw new Error('Action persistence cannot change within an existing conversation');
      }
      if (this.actionPersistence === 'session-only') {
        if (engineSessionContext.actionRecoveryProgress !== undefined || engineSessionContext.cargo?.actionJournalSequence !== undefined) {
          throw new Error('Existing durable recovery state cannot be migrated to session-only execution');
        }
        if (this.actionJournal) throw new Error('Session-only actions cannot attach a durable journal');
        const receipts = engineSessionContext.cargo?.actionJournalReceipts;
        if (receipts && (!Array.isArray(receipts) || receipts.length)) throw new Error('Pending durable action receipts require their durable journal');
      }
      if (this.actionJournal || this.actionPersistence === 'session-only') engineSessionContext.actionPersistence = this.actionPersistence;
      this.cargo = engineSessionContext.cargo || {};
      // Declared sendables are offered from the first turn, before their flow has run (SendCopy).
      syncDeclaredSendables(engineSessionContext.cargo, this.flowsMenu);
      // Batch and validator scratch data can carry raw form inputs under generic value/raw keys.
      logger.info(`Received Cargo: ${JSON.stringify(this.cargo, (k, v) => {
        if (k === 'inputBatch' || k === 'inputCheck') return undefined;
        return /^(?:code|otp_code|normalized_otp_code)$|(?:cvv|cvc|card_?code|security_?code)/i.test(k) && v ? '•••' : v;
      })}`);
      this.sessionId = engineSessionContext.sessionId;
      this.createdAt = engineSessionContext.createdAt;

      // Store reference to session context - no copying needed! Engine works directly with session data
      this.sessionContext = engineSessionContext;
      // A session stored with storedSession() names the sources of its form instances' definition copies; restore them.
      restoreStoredSession(engineSessionContext, this.flowsMenu);

      // One-shot semantics: a declared flow outcome belongs to the turn in which
      // the flow terminated — drop any stale stamp from a prior turn before
      // processing (finalizeFlowTransaction re-stamps if a flow ends this turn).
      delete this.sessionContext.lastFlowOutcome;
      delete this.sessionContext.lastFlowRecovery;

      // Same one-shot semantics for tool calls: the record describes THIS call only, so a
      // host deciding whether this turn's session may be discarded is not misled by a tool
      // that ran on an earlier turn. See recordToolCall and "Host Responsibilities".
      this.sessionContext.lastTurnToolCalls = [];

      // Same one-shot semantics for a DISPATCH record (see recordDispatch).
      delete this.sessionContext.lastTurnDispatch;

      // A host start belongs to this turn only (ContextEntry.start).
      this.hostStart = contextEntry && contextEntry.role === 'user' && contextEntry.start && typeof contextEntry.start.flow === 'string' ? contextEntry.start : null;

      // DIAGNOSTIC: Log flowStepsStack state from loaded session (before any processing)
      if (engineSessionContext.flowStacks) {
        for (let si = 0; si < engineSessionContext.flowStacks.length; si++) {
          const stack = engineSessionContext.flowStacks[si];
          if (Array.isArray(stack)) {
            for (let fi = 0; fi < stack.length; fi++) {
              const frame = stack[fi];
              if (frame?.flowStepsStack) {
                const nullSteps = frame.flowStepsStack.filter((s: any) => s == null).length;
                if (nullSteps > 0) {
                  logger.error(`LOAD_DIAG: Stack[${si}] Frame[${fi}] "${frame.flowName}" has ${nullSteps}/${frame.flowStepsStack.length} null steps! pendingVariable=${frame.pendingVariable}`);
                  logger.error(`LOAD_DIAG: Step types: ${JSON.stringify(frame.flowStepsStack.map((s: any) => s === null ? 'NULL' : s === undefined ? 'UNDEF' : (s.id || s.type || typeof s)))}`);
                }
              }
            }
          }
        }
      }

      // CRITICAL: Reconstruct variable references after potential JSON deserialization
      // This fixes broken object references that are essential for variable inheritance
      this.reconstructVariableReferences();

      // Ensure session context has proper initialization
      if (!this.sessionContext.flowStacks || !Array.isArray(this.sessionContext.flowStacks)) {
        this.initializeFlowStacks();
        logger.warn('engineSessionContext.flowStacks was invalid, initialized fresh flowStacks');
      }

      if (!this.sessionContext.globalAccumulatedMessages) {
        this.sessionContext.globalAccumulatedMessages = [];
      }

      if (!this.sessionContext.lastChatTurn) {
        this.sessionContext.lastChatTurn = {};
      }

      if (!this.sessionContext.globalVariables) {
        this.sessionContext.globalVariables = {};
      }

      // Safety check: ensure flowStacks is always properly initialized
      if (this.sessionContext.flowStacks.length === 0) {
        logger.warn('flowStacks was empty, adding initial stack...');
        this.sessionContext.flowStacks.push([]); // Add empty stack
      }

      // Get userId from session context
      const userId = engineSessionContext?.userId || 'anonymous';

      this.lastActivity = new Date();

      // Update session context with latest activity time
      if (engineSessionContext) {
        engineSessionContext.lastActivity = this.lastActivity;
      }

      // A durable checkpoint cannot release an already established obsolete-action safety hold.
      if (contextEntry.role === 'user' && engineSessionContext.continuationSafetyHold) {
        engineSessionContext.response = retireUnsafeContinuation(this)!;
        return engineSessionContext;
      }

      // Recover durable effects before the new message can mutate an older saved session.
      // A successfully saved session carries its observed sequence even when acknowledgement failed.
      delete engineSessionContext.lastTurnRecovery;
      let recoveredAction = false;
      let suspendedRecoveryStacks: FlowFrame[][] | undefined;
      if (contextEntry.role === 'user' && this.actionJournal) {
        const recoveryIdentity = await this.getActionRecoveryIdentity();
        const pending = await this.actionJournal.pending({sessionId:this.sessionId});
        const applied = (this.cargo.actionJournalApplied || {}) as Record<string,number>;
        // A journal sequence orders writes, not execution progress. Track consumption per attempt.
        const record = (pending?.records || []).filter((row:any) => row.checkpoint && Number(row.sequence) > Number(applied[row.key] || 0))
          .sort((a:any,b:any) => Number(a.sequence)-Number(b.sequence)).at(-1);
        const recovery = record ? {key:record.key,sequence:record.sequence,status:record.status,session:record.checkpoint,record} : null;
        if (recovery) {
          if (!actionRecoveryIdentityMatches(recoveryIdentity,recovery.session.actionRecoveryIdentity)) {
            engineSessionContext.lastTurnToolCalls = [];
            delete engineSessionContext.lastFlowOutcome;
          delete engineSessionContext.lastFlowRecovery;
            delete engineSessionContext.lastTurnDispatch;
            this.hostStart = null;
            engineSessionContext.lastTurnRecovery = {key:record.key,sequence:record.sequence,status:record.status,hold:true,reason:'incompatible_recovery_identity',deferredInput:contextEntry};
            engineSessionContext.response = getSystemMessage(this,'action_recovery_incompatible');
            return engineSessionContext;
          }
          const snapshotProgress = recovery.session.actionRecoveryProgress;
          const changedEpoch = (engineSessionContext.actionRecoveryEpoch || null) !== (recovery.session.actionRecoveryEpoch || null);
          const alreadyAdvanced = Number.isSafeInteger(snapshotProgress) && Number(engineSessionContext.actionRecoveryProgress || 0) >= Number(snapshotProgress);
          const snapshotApplied = recovery.session.cargo?.actionJournalApplied || {};
          const hasNewerApplied = Object.entries(applied).some(([key,sequence]) => Number(sequence) > Number(snapshotApplied[key] || 0));
          const invalidatedSinceCheckpoint = Number(engineSessionContext.actionRecoveryPolicy?.revision || 0) > Number(recovery.session.actionRecoveryPolicy?.revision || 0);
          if (changedEpoch || alreadyAdvanced || hasNewerApplied || invalidatedSinceCheckpoint) {
            suspendedRecoveryStacks = projectActionRecoverySession(engineSessionContext,recovery,contextEntry,this.flowsMenu,recoveryIdentity);
          } else {
            restoreActionSession(engineSessionContext,recovery,contextEntry,recoveryIdentity);
          }
          this.cargo = engineSessionContext.cargo;
          syncDeclaredSendables(engineSessionContext.cargo, this.flowsMenu);
          this.reconstructVariableReferences();
          engineSessionContext.lastTurnToolCalls = [];
          delete engineSessionContext.lastFlowOutcome;
          delete engineSessionContext.lastFlowRecovery;
          delete engineSessionContext.lastTurnDispatch;
          this.hostStart = null;
          recoveredAction = true;
        }

      }

      if (contextEntry.role === 'user') {
        const retired = retireUnsafeContinuation(this, suspendedRecoveryStacks || []);
        if (retired) { engineSessionContext.response = retired; return engineSessionContext; }
      }

      // Role-based processing logic
      if (contextEntry.role === 'user') {
        // A validator line a form kept last turn was said then with its question, or is not to be said (keepFormLine)
        clearFormLines(engineSessionContext.cargo);
        // A sensitive answer (SAY-GET `pii`) is kept out of every log line of this turn, raw and as its digits
        const said = String(contextEntry.content);
        piiInputs = awaitingPii(this.sessionContext.flowStacks)
          ? [...new Set([said.trim(), said.replace(/\D+/g, '')])].filter((x) => x.length >= 2)
          : [];
        // Detect intent to activate a flow or switch flows
        let responseOrNull: string | null;
        try {
          if (!recoveredAction && this.actionJournal) engineSessionContext.actionRecoveryProgress = Number(engineSessionContext.actionRecoveryProgress || 0) + 1;
          responseOrNull = recoveredAction ? await playFlowFrame(this) : await processActivity(said, userId, this);
        } finally {
          piiInputs = [];
          if (suspendedRecoveryStacks) {
            engineSessionContext.flowStacks = suspendedRecoveryStacks;
            this.reconstructVariableReferences();
          }
        }

        // Anomaly guard: a flow is STILL ACTIVE but produced no response.
        // Detect activity by frame EXISTENCE, not by the response value: a frame
        // still on the stack means the last step did not RETURN, so the flow is
        // genuinely active and should have produced output (a SAY/SAY-GET).
        // This deliberately does NOT flag the legitimate "flow is done" case where
        // a step intentionally returns an empty string (e.g. RETURN "") to relegate
        // the turn back to the host — RETURN terminates all flows, so no frame
        // remains and activeFrames is empty.
        const activeFrames = (this.flowStacks || []).flat().filter(Boolean);
        if (activeFrames.length > 0 &&
            (responseOrNull === null || responseOrNull === undefined || responseOrNull === '')) {
          const activeFlowNames = activeFrames.map((f: any) => f?.flowName || f?.name || '?').join(', ');
          // Self-protect: the engine left a flow active with no deliverable output —
          // an inconsistent state it produced. Reset the flow stacks to a clean
          // baseline (cargo/globalVariables are kept) so the NEXT iteration of this
          // session starts deterministically with fresh intent detection, regardless
          // of host behavior — the engine must not leave its own invariants violated.
          // initializeFlowStacks(engine) resets the stacks AND clears the accumulated
          // message buffer (getAndClearAccumulatedMessages) — one clean baseline.
          initializeFlowStacks(this);
          // Then signal the host with a distinctly-named error (NOT a
          // JSFEExecutionError, which would surface a user-facing message): the host
          // logs it, records it in its error list, and the dedicated name lets it
          // know the state was already self-healed (so it can skip any rollback).
          const err = new Error(`Active flow(s) [${activeFlowNames}] produced an empty response (${JSON.stringify(responseOrNull)}); the last step yielded no output and was not a RETURN. Flow stacks were reset to a clean state.`);
          err.name = 'JSFEActiveFlowEmptyResponse';
          throw err;
        }

        if(recoveredAction)responseOrNull=[responseOrNull,getSystemMessage(this,'action_recovery_input_deferred')].filter(Boolean).join('\n\n');

        // Store user turn in lastChatTurn if not in a flow
        if (responseOrNull === null) {
          this.sessionContext!.lastChatTurn.user = contextEntry;
        }

        // No copying needed! Session context already contains the latest data
        if (engineSessionContext) {
          engineSessionContext.response = responseOrNull; // Store the response from flow processing
          if (getCurrentStackLength(this) > 0 && typeof responseOrNull === 'string' && responseOrNull.trim() && typeof contextEntry.content === 'string') {
            const now = Date.now();
            engineSessionContext.lastFlowTurn = { user: { role: 'user', content: contextEntry.content, timestamp: now }, assistant: { role: 'assistant', content: responseOrNull, timestamp: now } };
          } else {
            delete engineSessionContext.lastFlowTurn; // no flow continues, or nothing was said
          }

          // Extract and store completed transactions for host access
          const newCompletedTransactions: TransactionData[] = [];
          for (const stack of this.flowStacks) {
            for (const frame of stack) {
              if (frame.transaction && (frame.transaction.state === 'completed' || frame.transaction.state === 'failed')) {
                newCompletedTransactions.push(frame.transaction);
              }
            }
          }
          if (!engineSessionContext.completedTransactions) {
            engineSessionContext.completedTransactions = [];
          }
          // Add any new completed transactions
          for (const transaction of newCompletedTransactions) {
            const existingTransaction = engineSessionContext.completedTransactions.find(t => t.id === transaction.id);
            if (!existingTransaction) {
              engineSessionContext.completedTransactions.push(transaction);
            }
          }
        }

        // DIAGNOSTIC: Log flowStepsStack state BEFORE returning (data will be saved to DynamoDB)
        if (engineSessionContext.flowStacks) {
          for (let si = 0; si < engineSessionContext.flowStacks.length; si++) {
            const stack = engineSessionContext.flowStacks[si];
            if (Array.isArray(stack)) {
              for (let fi = 0; fi < stack.length; fi++) {
                const frame = stack[fi];
                if (frame?.flowStepsStack) {
                  const nullSteps = frame.flowStepsStack.filter((s: any) => s == null).length;
                  if (nullSteps > 0) {
                    logger.error(`SAVE_DIAG: Stack[${si}] Frame[${fi}] "${frame.flowName}" has ${nullSteps}/${frame.flowStepsStack.length} null steps BEFORE save! pendingVariable=${frame.pendingVariable}`);
                  }
                }
              }
            }
          }
        }

        return engineSessionContext;
      } else if (contextEntry.role === 'assistant') {
        // Check if we're in a flow or not
        if (getCurrentStackLength(this) === 0) {
          // Not in a flow - store in lastChatTurn for context
          this.sessionContext!.lastChatTurn.assistant = contextEntry;
        } else {
          // In a flow - add to current flow's context stack
          const currentFlowFrame = getCurrentFlowFrame(this);
          addToContextStack(currentFlowFrame.contextStack, 'assistant', contextEntry.content, contextEntry.stepId, contextEntry.toolName, contextEntry.metadata);
        }

        // No copying needed! Session context already contains the latest data
        if (engineSessionContext) {
          engineSessionContext.response = null; // No response for assistant turns

          // Extract and store completed transactions for host access
          const newCompletedTransactions: TransactionData[] = [];
          for (const stack of this.flowStacks) {
            for (const frame of stack) {
              if (frame.transaction && (frame.transaction.state === 'completed' || frame.transaction.state === 'failed')) {
                newCompletedTransactions.push(frame.transaction);
              }
            }
          }
          if (!engineSessionContext.completedTransactions) {
            engineSessionContext.completedTransactions = [];
          }
          // Add any new completed transactions
          for (const transaction of newCompletedTransactions) {
            const existingTransaction = engineSessionContext.completedTransactions.find(t => t.id === transaction.id);
            if (!existingTransaction) {
              engineSessionContext.completedTransactions.push(transaction);
            }
          }
        }

        return engineSessionContext;
      } else {
        // Throw error for unsupported roles
        throw new Error(`Unsupported role '${contextEntry.role}' in updateActivity. Only 'user' and 'assistant' roles are supported.`);
      }
    } catch (error: any) {
      // Debug: the host receives this error and reports it, once, at the level its outcome deserves.
      if (logger && logger.debug) {
        logger.debug(`Error in updateActivity: ${error.message}`);
      } else {
        // no logger: the host still receives the error
      }
      // Let errors propagate to the host — the host distinguishes
      // JSFEExecutionError (user-facing) from other errors (intent detection failures)
      throw error;
    }
  }

  /**
   * Enable specific system commands or all commands if none specified.
   * Useful for voice applications that want to limit command availability.
   * 
   * @param commands - Array of command names to enable, or empty/null to enable all
   * 
   * @example
   * ```typescript
   * // Enable only help and status commands (disable cancel for voice apps)
   * engine.enableCommands(['help', 'status']);
   * 
   * // Enable all commands
   * engine.enableCommands();
   * ```
   */
  enableCommands(commands?: string[]): void {
    this.commandsEnabled = true;

    if (!commands || commands.length === 0) {
      // Enable all commands
      this.enabledCommands = new Set(['cancel', 'help', 'status', 'switch', 'continue']);
      logger.debug('All system commands enabled');
    } else {
      // Enable only specified commands
      this.enabledCommands = new Set(commands);
      logger.debug(`System commands enabled: ${commands.join(', ')}`);
    }
  }

  /**
   * Disable specific system commands or all commands if none specified.
   * Useful for automation flows that should not be interruptible.
   * 
   * @param commands - Array of command names to disable, or empty/null to disable all
   * 
   * @example
   * ```typescript
   * // Disable only cancel command (allow help/status for voice apps)
   * engine.disableCommands(['cancel']);
   * 
   * // Disable all commands for automation flows
   * engine.disableCommands();
   * ```
   */
  disableCommands(commands?: string[]): void {
    if (!commands || commands.length === 0) {
      // Disable all commands
      this.commandsEnabled = false;
      this.enabledCommands.clear();
      logger.debug('All system commands disabled');
    } else {
      // Disable only specified commands
      for (const command of commands) {
        this.enabledCommands.delete(command);
      }
      logger.debug(`System commands disabled: ${commands.join(', ')}`);

      // If no commands are left enabled, set commandsEnabled to false
      if (this.enabledCommands.size === 0) {
        this.commandsEnabled = false;
      }
    }
  }

  /**
   * Check if a specific system command is currently enabled.
   * 
   * @param command - The command to check
   * @returns true if the command is enabled, false otherwise
   * 
   * @example
   * ```typescript
   * if (engine.isCommandEnabled('cancel')) {
   *    // Show cancel option in UI
   * }
   * ```
   */
  isCommandEnabled(command: string): boolean {
    return this.commandsEnabled && this.enabledCommands.has(command);
  }

  /**
   * Get the current session language
   */
  getSessionLanguage(): string | undefined {
    return this.sessionContext?.language;
  }

  /**
   * Set the session language
   */
  setSessionLanguage(language: string): void {
    if (this.sessionContext) {
      this.sessionContext.language = language;
    }
  }

  /**
   * The question the active flow is waiting on, said again in the session's language, or null when no flow waits on a
   * question (owner 2026-10-31: a caller who switches language mid-flow hears the same question in the new language).
   * The waiting SAY-GET is rendered again from its own value / value_<lang> and the flow's variables, and becomes the
   * frame's lastSayMessage. No step runs and no answer is counted: the flow still waits on the same input.
   */
  restatePendingQuestion(engineSessionContext: EngineSessionContext): string | null {
    this.sessionContext = engineSessionContext;
    this.cargo = engineSessionContext.cargo || {};
    const stack = engineSessionContext.flowStacks?.[engineSessionContext.flowStacks.length - 1] as FlowFrame[] | undefined;
    const frame = stack?.[stack.length - 1];
    const step = frame?.flowStepsStack?.[frame.flowStepsStack.length - 1];
    if (!frame || !step || step.type !== 'SAY-GET' || !step.variable || frame.pendingVariable !== step.variable) {
      logger.info(`restatePendingQuestion: no flow is waiting on a question`);
      return null;
    } else {
      const lang = this.getSessionLanguage() || this.language;
      const message = (lang && step[`value_${lang}`]) || step.value || '';
      const restated = interpolateMessage(String(message), frame.contextStack, frame.variables, this);
      frame.lastSayMessage = restated;
      frame.pendingVariableContext = restated;
      logger.info(`restatePendingQuestion: '${frame.flowName}' asks again in '${lang}'`);
      return restated;
    }
  }

  /**
   * Get list of currently enabled commands.
   * 
   * @returns Array of enabled command names
   * 
   * @example
   * ```typescript
   * const enabledCommands = engine.getEnabledCommands();
   * console.log('Available commands:', enabledCommands);
   * ```
   */
  getEnabledCommands(): string[] {
    if (!this.commandsEnabled) {
      return [];
    }
    return Array.from(this.enabledCommands);
  }

  /**
   * Reconstruct variable references after JSON deserialization.
   * This fixes the issue where JSON.stringify/parse breaks shared object references
   * that are crucial for variable inheritance between flows.
   */
  reconstructVariableReferences(): void {
    if (!this.sessionContext?.flowStacks) {
      return;
    }

    logger.debug('Reconstructing variable references after deserialization...');

    for (const stack of this.sessionContext.flowStacks) {
      if (!Array.isArray(stack) || stack.length === 0) {
        continue;
      }

      // For each stack, ensure all flows share the same variable reference
      let sharedVariables: Record<string, unknown> | null = null;

      for (let flowIndex = 0; flowIndex < stack.length; flowIndex++) {
        const flowFrame = stack[flowIndex];
        if (!flowFrame) continue;

        if (flowIndex === 0 || flowFrame.isolatedScope) {
          // The first flow — and every isolated flow — starts a scope the flows above it share
          sharedVariables = flowFrame.variables || {};
          flowFrame.variables = sharedVariables;
        } else {
          // All subsequent flows should share the same variable object
          flowFrame.variables = sharedVariables!;
        }
      }
    }

    logger.debug(`Reconstructed variable references for ${this.sessionContext.flowStacks.length} flow stacks`);
  }

  // Add a SAY message to global accumulation
  addAccumulatedMessage(message: string): void {
    if (!this.sessionContext) {
      logger.warn('No session context available for addAccumulatedMessage');
      return;
    }

    if (!this.sessionContext.globalAccumulatedMessages) {
      this.sessionContext.globalAccumulatedMessages = [];
    }

    this.sessionContext.globalAccumulatedMessages.push(message);
  }

  // Get and clear all accumulated messages
  getAndClearAccumulatedMessages(): string[] {
    if (!this.sessionContext) {
      logger.warn('No session context available for getAndClearAccumulatedMessages');
      return [];
    }

    if (!this.sessionContext.globalAccumulatedMessages) {
      this.sessionContext.globalAccumulatedMessages = [];
    }

    const messages = [...this.sessionContext.globalAccumulatedMessages];
    this.sessionContext.globalAccumulatedMessages = [];
    logger.debug(`Cleared ${messages.length} accumulated messages and returned: ${JSON.stringify(messages)}`);

    return messages;
  }

  // Check if there are accumulated messages
  hasAccumulatedMessages(): boolean {
    return this.globalAccumulatedMessages.length > 0;
  }

  // Set tentative flow_init flag (to be dropped by SAY-GET)
  setTentativeFlowInit(value: boolean): void {
    if (this.sessionContext) {
      this.sessionContext.hasTentativeFlowInit = value;
    }
  }

  // Stamp the one-shot host-facing outcome for a flow that terminated this turn
  // (sessionContext is private; finalizeFlowTransaction goes through this).
  getSessionContext(): EngineSessionContext { return this.sessionContext!; }

  /**
   * The session as a host should store it (jsfe 1.9.1): a copy without the form-instance definition copies that the
   * loaded flows reproduce exactly, and with revision hashes only for open form instances. updateActivity restores it.
   * The session passed in is not changed.
   */
  storedSession(session: EngineSessionContext): EngineSessionContext {
    return storedSession(session, this.flowsMenu) as EngineSessionContext;
  }

  stampFlowRecovery(recovery: FlowRecovery): void {
    const value=validateFlowRecovery(recovery);
    if(value.form && (this.cargo?.forms as any)?.[value.form]?.definition!==value.flow)throw new Error('Recovery form ownership mismatch');
    if(!this.sessionContext)throw new Error('Flow recovery requires an active session');
    this.sessionContext.lastFlowRecovery=value;
  }
  stampFlowOutcome(outcome: FlowOutcome): void {
    if (this.sessionContext) {
      this.sessionContext.lastFlowOutcome = outcome;
    } else {
      logger.warn(`stampFlowOutcome: no sessionContext for flow ${outcome.flowName}`);
    }
  }

  // Get tentative flow_init flag
  getTentativeFlowInit(): boolean {
    return this.sessionContext?.hasTentativeFlowInit || false;
  }

  initializeFlowStacks(): void {
    if (this.sessionContext) {
      this.sessionContext.flowStacks = [[]];
    } else {
      logger.warn('No session context available for initializeFlowStacks');
    }
  }

  // Start from scratch: every stack, the queued messages AND the tentative flow_init flag.
  // The flag must go with the queue: left set over an empty queue, handleSayGetStep would take
  // the next flow's first SAY for the "Processing…" placeholder and drop it.
  resetFlowState(): void {
    if (this.sessionContext) {
      this.sessionContext.flowStacks = [[]];
      this.sessionContext.globalAccumulatedMessages = [];
      this.sessionContext.hasTentativeFlowInit = false;
    } else {
      logger.warn('No session context available for resetFlowState');
    }
  }

  /**
   * Ends every flow of a session outside a turn, as the global exit does inside one (terminateForExit): the top flow
   * declares `user_aborted` with `reason`, every flow's transaction is finalized and its exit audited, then the stacks,
   * the queued messages and the tentative flow_init flag are cleared. Cargo is kept (owner 2026-12-07: a caller who says
   * goodbye mid-flow on a call stays on voice and verified; prod 12-06 the host dropped the whole session instead).
   */
  endAllFlows(engineSessionContext: EngineSessionContext, reason: string): void {
    this.sessionContext = engineSessionContext;
    this.cargo = engineSessionContext.cargo || {};
    const stacks = engineSessionContext.flowStacks || [];
    const top = stacks[stacks.length - 1]?.[stacks[stacks.length - 1].length - 1];
    if (top) {
      top.declaredOutcome = { outcome: 'user_aborted', reason };
    } else {
      logger.info(`endAllFlows: no flow to end (${reason})`);
    }
    while (this.flowStacks.length > 0) {
      for (const flow of this.flowStacks.pop() || []) {
        finalizeFlowTransaction(this, flow, 'return');
        auditLogger.logFlowExit(flow.flowName, flow.userId, flow.transaction.id, reason);
      }
    }
    this.resetFlowState();
  }

  // Drop an outcome stamped earlier this turn (DISPATCH: the turn's result is the re-routing's).
  clearFlowOutcome(): void {
    if (this.sessionContext) {
      delete this.sessionContext.lastFlowOutcome;
      delete this.sessionContext.lastFlowRecovery;
    } else {
      logger.warn('No session context available for clearFlowOutcome');
    }
  }

  // Record this turn's DISPATCH for the host (one-shot, see EngineSessionContext.lastTurnDispatch).
  recordDispatch(record: DispatchRecord): void {
    if (this.sessionContext) {
      this.sessionContext.lastTurnDispatch = record;
    } else {
      logger.warn(`recordDispatch: no sessionContext for DISPATCH from ${record.fromFlow}`);
    }
  }

  getCurrentStack(): FlowFrame[] {
    return getCurrentStack(this);
  }

  getCurrentStackLength(): number {
    return getCurrentStackLength(this);
  }

  getCurrentFlowFrame(): FlowFrame {
    return getCurrentFlowFrame(this);
  }

  createNewStack(): void {
    createNewStack(this);
  }

  pushToCurrentStack(flowFrame: FlowFrame): void {
    pushToCurrentStack(this, flowFrame);
  }

  popFromCurrentStack(): FlowFrame {
    return popFromCurrentStack(this);
  }

  getFlowForInput(input: string): Promise<FlowDefinition | null> {
    return getFlowForInput(input, this);
  }

  /**
   * Performs comprehensive validation of all flows during engine initialization
   * This catches configuration errors early and provides immediate feedback
   */
  performInitializationValidation(): void {
    try {
      logger.info('🔍 Performing global flow validation on engine initialization...');

      const validationResults = this.validateAllFlows({
        deep: true,
        checkCircularRefs: true,
        validateTools: true,
        strictSchema: true,
        checkVariables: true
      });

      if (validationResults.totalErrors > 0) {
        logger.error(`❌ Flow validation failed: ${validationResults.totalErrors} errors, ${validationResults.totalWarnings} warnings`);

        // Log detailed errors
        for (const flowResult of validationResults.flowResults) {
          if (!flowResult.isValid) {
            logger.error(`❌ Flow "${flowResult.flowName}" has ${flowResult.errors.length} errors:`);
            for (const error of flowResult.errors) {
              logger.error(`   • ${error}`);
            }
          }
        }

        // Also log detailed warnings when there are errors
        if (validationResults.totalWarnings > 0) {
          const warningsByFlow = validationResults.flowResults.filter((f: { warnings: unknown[] }) => f.warnings.length > 0);
          for (const flowResult of warningsByFlow) {
            logger.warn(`⚠️  Flow "${flowResult.flowName}" has ${flowResult.warnings.length} warnings:`);
            for (const warning of flowResult.warnings) {
              logger.warn(`   • ${warning}`);
            }
          }
        }

        // In production, you might want to throw an error here to prevent startup
        // throw new Error(`Flow validation failed with ${validationResults.totalErrors} errors`);
        logger.warn('⚠️  Engine initialized with validation errors - flows may not execute correctly');
      } else if (validationResults.totalWarnings > 0) {
        logger.warn(`⚠️  Flow validation passed with ${validationResults.totalWarnings} warnings`);

        // Log detailed warnings when there are no errors
        const warningsByFlow = validationResults.flowResults.filter((f: { warnings: unknown[] }) => f.warnings.length > 0);
        for (const flowResult of warningsByFlow) {
          logger.warn(`⚠️  Flow "${flowResult.flowName}" has ${flowResult.warnings.length} warnings:`);
          for (const warning of flowResult.warnings) {
            logger.warn(`   • ${warning}`);
          }
        }
      } else {
        logger.info(`✅ All ${validationResults.totalFlows} flows passed validation successfully!`);
      }

      // Log validation summary
      logger.info(`📊 Validation Summary: ${validationResults.validFlows}/${validationResults.totalFlows} flows valid, ${validationResults.totalErrors} errors, ${validationResults.totalWarnings} warnings`);

    } catch (error: any) {
      logger.error(`❌ Critical error during flow validation: ${error.message}`);
      logger.error(error.stack);
      // Don't throw here to allow engine to initialize even if validation fails
    }

  }


  // === FLOW VALIDATION METHODS ===

  /**
   * Validates a single flow and all its dependencies recursively
   * @param flowName - Name of the flow to validate
   * @param options - Validation options
   * @returns Validation result with errors, warnings, and flow graph
   */
  validateFlow(flowName: string, options: any = {}): any {
    const opts = {
      deep: true,                    // Validate sub-flows recursively
      checkCircularRefs: true,       // Detect circular flow references
      validateTools: true,           // Validate tool existence and parameters
      strictSchema: true,            // Enforce strict schema compliance
      checkVariables: true,          // Validate variable usage and scope
      maxDepth: this.flowsMenu.length + 1, // Every flow is walked once, so depth is bounded by the set
      ...options
    };

    const validationState = {
      errors: [] as string[],
      warnings: [] as string[],
      visitedFlows: new Set<string>(),
      flowCallGraph: new Map<string, string[]>(),
      currentDepth: 0,
      variableScopes: new Map<string, Set<string>>(),
      toolRegistry: new Set(this.toolsRegistry.map((t: any) => t.id)),
      flowCallStack: [] as string[]  // Track parent flow chain for variable inheritance
    };

    try {
      this._validateFlowRecursive(flowName, validationState, opts);

      // Check for circular references if enabled
      if (opts.checkCircularRefs) {
        this._checkCircularReferences(validationState);
      }

      return {
        isValid: validationState.errors.length === 0,
        errors: validationState.errors,
        warnings: validationState.warnings,
        flowGraph: Object.fromEntries(validationState.flowCallGraph),
        visitedFlows: Array.from(validationState.visitedFlows)
      };
    } catch (error: any) {
      return {
        isValid: false,
        errors: [`Critical validation error: ${error.message}`],
        warnings: validationState.warnings,
        flowGraph: {},
        visitedFlows: []
      };
    }
  }

  /**
   * Recursively validates a flow and its sub-flows
   */
  private _validateFlowRecursive(flowName: string, state: any, opts: any): void {
    // Check recursion depth
    if (state.currentDepth >= opts.maxDepth) {
      state.errors.push(`Maximum validation depth (${opts.maxDepth}) exceeded for flow: ${flowName}`);
      return;
    }

    // Check if already validated (avoid infinite loops)
    if (state.visitedFlows.has(flowName)) {
      return;
    }

    // Find the flow definition
    const flowDef = this.flowsMenu.find((f: any) => f.id === flowName || f.name === flowName);
    if (!flowDef) {
      state.errors.push(`Flow not found: ${flowName}`);
      return;
    }

    logger.info(`Validating flow: ${flowName} (depth: ${state.currentDepth})`);

    // Mark as visited
    state.visitedFlows.add(flowName);
    state.currentDepth++;

    // Add to flow call stack for variable inheritance tracking
    state.flowCallStack.push(flowName);

    // Initialize flow call graph
    if (!state.flowCallGraph.has(flowName)) {
      state.flowCallGraph.set(flowName, []);
    }

    // Validate flow metadata
    this._validateFlowMetadata(flowDef, state, opts);

    // Validate flow variables
    if (opts.checkVariables) {
      this._validateFlowVariables(flowDef, state, opts);
    }

    // Validate each step
    if (flowDef.steps && Array.isArray(flowDef.steps)) {
      for (let i = 0; i < flowDef.steps.length; i++) {
        const step = flowDef.steps[i];
        // Get current scope for this step (accumulated from previous steps)
        const currentScope = this._getCurrentStepScope(flowDef, i, state);
        this._validateFlowStep(step, flowDef, state, opts, currentScope);
      }
    } else {
      state.errors.push(`Flow "${flowName}" has no steps or steps is not an array`);
    }

    // Validate recursively if deep validation is enabled
    if (opts.deep) {
      const calledFlows = state.flowCallGraph.get(flowDef.id) || [];
      logger.debug(`🔍 Processing call graph for "${flowDef.id}": [${calledFlows.join(', ')}]`);
      for (const calledFlow of calledFlows) {
        this._validateFlowRecursive(calledFlow, state, opts);
      }
    }

    // Remove from flow call stack when exiting this flow
    state.flowCallStack.pop();
    state.currentDepth--;
  }

  /**
   * Validates flow metadata and basic structure
   */
  private _validateFlowMetadata(flowDef: any, state: any, opts: any): void {
    // Required fields
    if (!flowDef.name) {
      state.errors.push(`Flow missing required "name" field`);
    }
    if (!flowDef.id) {
      state.errors.push(`Flow "${flowDef.name || 'unknown'}" missing required "id" field`);
    }
    if (!flowDef.version) {
      state.warnings.push(`Flow "${flowDef.name}" missing version field`);
    }
    if (!flowDef.description) {
      state.warnings.push(`Flow "${flowDef.name}" missing description field`);
    }

    // Validate metadata structure if present
    if (flowDef.metadata) {
      if (flowDef.metadata.riskLevel && !['low', 'medium', 'high', 'critical'].includes(flowDef.metadata.riskLevel)) {
        state.warnings.push(`Flow "${flowDef.name}" has invalid riskLevel: ${flowDef.metadata.riskLevel}`);
      }
    }

    this._validateFlowParameters(flowDef, state);
    if (flowDef.sendable !== undefined) {
      const problem = sendableDeclarationError(flowDef.sendable);
      if (problem) state.errors.push(`Flow "${flowDef.name}": ${problem}`);
    }
    if (flowDef.documentRequests !== undefined && typeof flowDef.documentRequests !== 'boolean') {
      state.errors.push(`Flow "${flowDef.name}": documentRequests must be true or false`);
    }
  }

  /**
   * Validates the parameters intent detection extracts: unique names, and a well-formed enum.
   * An enum is a non-empty list of unique, non-empty strings, allowed only on a string parameter -
   * values are matched as strings, so on any other type it could never match.
   */
  private _validateFlowParameters(flowDef: any, state: any): void {
    if (flowDef.parameters === undefined) {
      return;
    }
    if (!Array.isArray(flowDef.parameters)) {
      state.errors.push(`Flow "${flowDef.name}" parameters must be an array`);
      return;
    }
    const seen = new Set<string>();
    for (const p of flowDef.parameters) {
      if (!p || typeof p.name !== 'string' || p.name.trim() === '') {
        state.errors.push(`Flow "${flowDef.name}" has a parameter without a name`);
        continue;
      }
      if (seen.has(p.name)) {
        state.errors.push(`Flow "${flowDef.name}" declares parameter "${p.name}" more than once`);
      } else {
        seen.add(p.name);
      }
      if (p.enumLabels !== undefined) {
        state.errors.push(`Flow "${flowDef.name}" parameter "${p.name}": enumLabels is set by enum_from, never declared`);
      }
      if (p.enum_from !== undefined) {
        const where = `Flow "${flowDef.name}" parameter "${p.name}"`;
        if (typeof p.enum_from !== 'string' || !Object.prototype.hasOwnProperty.call(ENUM_SOURCES, p.enum_from)) {
          state.errors.push(`${where}: enum_from ${JSON.stringify(p.enum_from)} is not one of ${Object.keys(ENUM_SOURCES).join(', ')}`);
        }
        if (p.enum !== undefined) {
          state.errors.push(`${where}: declare enum or enum_from, not both`);
        }
        if (p.type !== undefined && p.type !== 'string') {
          state.errors.push(`${where}: enum_from is allowed only on a string parameter, not type "${p.type}"`);
        }
        continue;
      }
      if (p.enum === undefined) {
        continue;
      }
      const where = `Flow "${flowDef.name}" parameter "${p.name}"`;
      if (p.type !== undefined && p.type !== 'string') {
        state.errors.push(`${where}: enum is allowed only on a string parameter, not type "${p.type}"`);
      }
      if (!Array.isArray(p.enum) || p.enum.length === 0) {
        state.errors.push(`${where}: enum must be a non-empty array of strings`);
        continue;
      }
      const values = new Set<string>();
      for (const v of p.enum) {
        if (typeof v !== 'string' || v.trim() === '') {
          state.errors.push(`${where}: enum value ${JSON.stringify(v)} is not a non-empty string`);
        } else if (v !== v.trim()) {
          // A reply is trimmed before matching, so a padded value could never match.
          state.errors.push(`${where}: enum value ${JSON.stringify(v)} has leading or trailing whitespace`);
        } else if (values.has(v.trim().toLowerCase())) {
          // Values are matched ignoring case, so these two could never be told apart.
          state.errors.push(`${where}: enum value ${JSON.stringify(v)} is listed more than once (ignoring case)`);
        } else {
          values.add(v.trim().toLowerCase());
        }
      }
    }
  }

  /**
   * Validates flow variable definitions
   */
  private _validateFlowVariables(flowDef: any, state: any, opts: any): void {
    if (flowDef.variables) {
      const flowScope = new Set<string>();

      for (const [varName, varDef] of Object.entries(flowDef.variables)) {
        if (typeof varDef === 'object' && varDef !== null) {
          const def = varDef as any;

          // Check required fields
          if (!def.type) {
            state.warnings.push(`Variable "${varName}" in flow "${flowDef.name}" missing type definition`);
          }

          // Check valid types
          if (def.type && !['string', 'number', 'boolean', 'object', 'array'].includes(def.type)) {
            state.warnings.push(`Variable "${varName}" in flow "${flowDef.name}" has invalid type: ${def.type}`);
          }

          // Check scope
          if (def.scope && !['flow', 'session', 'global'].includes(def.scope)) {
            state.warnings.push(`Variable "${varName}" in flow "${flowDef.name}" has invalid scope: ${def.scope}`);
          }

          flowScope.add(varName);
        }
      }

      state.variableScopes.set(flowDef.name, flowScope);
    }
  }

  /**
   * Validates a single step within a flow
   */
  private _validateFlowStep(step: any, flowDef: any, state: any, opts: any, scope?: Set<string>): void {
    // Basic step structure validation
    if (!step.id) {
      state.errors.push(`Step "${step.type || 'unknown'}" in flow "${flowDef.name}" missing required "id" field`);
    }
    if (!step.type) {
      state.errors.push(`Step "${step.id || 'undefined'}" in flow "${flowDef.name}" missing required "type" field`);
      return;
    }

    // Validate step type
    const validStepTypes = ['SAY', 'SAY-GET', 'SET', 'SWITCH', 'CASE', 'CALL-TOOL', 'FLOW', 'RETURN', 'END', 'DISPATCH'];
    if (!validStepTypes.includes(step.type)) {
      state.errors.push(`Step "${step.id}" in flow "${flowDef.name}" has invalid type: ${step.type}`);
      return;
    }

    // Use provided scope or calculate current scope
    const currentScope = scope || new Set<string>();

    // Type-specific validation
    switch (step.type) {
      case 'SAY':
      case 'SAY-GET':
        this._validateSayStep(step, flowDef, state, opts, currentScope);
        break;
      case 'SET':
        this._validateSetStep(step, flowDef, state, opts, currentScope);
        break;
      case 'SWITCH':
        this._validateSwitchStep(step, flowDef, state, opts, currentScope);
        break;
      case 'CASE':
        this._validateCaseStep(step, flowDef, state, opts, currentScope);
        break;
      case 'CALL-TOOL':
        this._validateCallToolStep(step, flowDef, state, opts, currentScope);
        break;
      case 'FLOW':
        this._validateSubFlowStep(step, flowDef, state, opts, currentScope);
        break;
      case 'DISPATCH': {
        try { validateContextualResponseStep(step,flowDef); } catch(error:any) { state.errors.push(`DISPATCH step \"${step.id}\" in flow \"${flowDef.name}\": ${error.message}`); }
        // DISPATCH routes the turn's own input, or on a contextual dispatch the reply it names (responseInput). It may declare the ending of the
        // flows it ends (`outcome` / `reason`, kept only when no flow matches).
        const extra = Object.keys(step).filter(k => !['id', 'type', 'outcome', 'reason', 'recovery', 'onResponse', 'responseContext', 'responseParameters', 'responseVariable', 'responseChoices', 'responseReasonFor', 'responseConcern', 'responseConcernForm', 'responseStay', 'responseShape', 'responseRules', 'responseGate', 'responseInput', 'onNoIntent'].includes(k));
        if (extra.length > 0) {
          state.errors.push(`DISPATCH step "${step.id}" in flow "${flowDef.name}" has invalid attribute(s) ${extra.map(k => `"${k}"`).join(', ')} - DISPATCH takes only "id", "outcome", "reason", "recovery", "onResponse" "responseContext", "responseParameters", "responseVariable", "responseChoices", "responseInput" and "onNoIntent"`);
        } else if (step.onResponse !== undefined && step.onResponse !== 'continue') {
          state.errors.push(`DISPATCH step "${step.id}" in flow "${flowDef.name}" onResponse must be "continue" when provided`);
        } else if (step.onResponse === 'continue' && (typeof step.responseContext !== 'string' || !step.responseContext.trim())) {
          state.errors.push(`DISPATCH step "${step.id}" in flow "${flowDef.name}" requires a non-empty responseContext for contextual dispatch`);
        } else if (step.onNoIntent !== undefined && (step.onNoIntent !== 'stay' || step.onResponse !== 'continue')) {
          state.errors.push(`DISPATCH step "${step.id}" in flow "${flowDef.name}": onNoIntent takes only "stay", on a contextual dispatch (onResponse:"continue")`);
        } else if (step.responseContext !== undefined && step.onResponse !== 'continue') {
          state.errors.push(`DISPATCH step "${step.id}" in flow "${flowDef.name}" responseContext requires onResponse:"continue"`);
        } else if (step.responseInput !== undefined && step.onResponse !== 'continue') {
          state.errors.push(`DISPATCH step "${step.id}" in flow "${flowDef.name}" responseInput requires onResponse:"continue"`);
        } else if (step.responseInput !== undefined && (typeof step.responseInput !== 'string' || !step.responseInput.trim())) {
          state.errors.push(`DISPATCH step "${step.id}" in flow "${flowDef.name}" responseInput must be a non-empty string`);
        } else {
          // a valid DISPATCH
        }
        break;
      }
    }

    // Update scope with variables created by this step
    this._updateScopeAfterStep(step, flowDef, state);

    // Validate onFail handler if present
    if (step.onFail) {
      this._validateOnFailHandler(step.onFail, step, flowDef, state, opts, scope);
    }
  }

  /**
   * Validates SAY and SAY-GET steps
   */
  private _validateSayStep(step: any, flowDef: any, state: any, opts: any, scope?: Set<string>): void {
    // SAY steps must have value
    if (!step.value) {
      state.errors.push(`SAY step "${step.id}" in flow "${flowDef.name}" missing required "value" field`);
    }

    // SAY-GET steps must have variable
    if (step.type === 'SAY-GET' && !step.variable) {
      state.errors.push(`SAY-GET step "${step.id}" in flow "${flowDef.name}" missing required "variable" field`);
    }

    // Validate variable references in value and translations
    if (step.value && opts.checkVariables) {
      this._validateVariableReferences({ value: step.value }, step, flowDef, state, 'SAY step value', scope);
    }

    // Validate translations if present
    for (const [key, value] of Object.entries(step)) {
      if (key.startsWith('value-') && opts.checkVariables) {
        this._validateVariableReferences({ [key]: value }, step, flowDef, state, `SAY step translation ${key}`, scope);
      }
    }

    // Invalid attributes for SAY steps
    if (step.callType) {
      state.errors.push(`SAY step "${step.id}" in flow "${flowDef.name}" has invalid attribute "callType" - only FLOW steps support callType`);
    }
    if (step.tool) {
      state.errors.push(`SAY step "${step.id}" in flow "${flowDef.name}" has invalid attribute "tool" - only CALL-TOOL steps support tool`);
    }
    if (step.name && step.type !== 'SAY-GET') {
      state.warnings.push(`SAY step "${step.id}" in flow "${flowDef.name}" has "name" attribute which is typically for FLOW steps`);
    }
  }

  /**
   * Validates SET steps
   */
  private _validateSetStep(step: any, flowDef: any, state: any, opts: any, scope?: Set<string>): void {
    if (!step.variable) {
      state.errors.push(`SET step "${step.id}" in flow "${flowDef.name}" missing required "variable" field`);
    }
    if (!step.value && step.value !== 0 && step.value !== false && step.value !== '') {
      state.errors.push(`SET step "${step.id}" in flow "${flowDef.name}" missing required "value" field`);
    }

    // Validate variable references in value
    if (step.value && opts.checkVariables) {
      this._validateVariableReferences({ value: step.value }, step, flowDef, state, 'SET step value', scope);
    }

    // Invalid attributes for SET steps
    if (step.callType) {
      state.errors.push(`SET step "${step.id}" in flow "${flowDef.name}" has invalid attribute "callType" - only FLOW steps support callType`);
    }
  }

  /**
   * Validates SWITCH steps
   */
  private _validateSwitchStep(step: any, flowDef: any, state: any, opts: any, scope?: Set<string>): void {
    if (!step.variable) {
      state.errors.push(`SWITCH step "${step.id}" in flow "${flowDef.name}" missing required "variable" field`);
    }
    if (!step.branches || typeof step.branches !== 'object') {
      state.errors.push(`SWITCH step "${step.id}" in flow "${flowDef.name}" missing required "branches" object`);
      return;
    }

    // Validate variable reference in switch variable
    if (step.variable && opts.checkVariables && scope) {
      const rootVar = step.variable.split('.')[0];
      if (!scope.has(rootVar)) {
        state.errors.push(`SWITCH step "${step.id}" references undefined variable: ${rootVar}`);
      }
    }

    // Validate each branch
    for (const [branchKey, branchStep] of Object.entries(step.branches)) {
      if (typeof branchStep === 'object' && branchStep !== null) {
        this._validateFlowStep(branchStep, flowDef, state, opts, scope);
      }

      // SWITCH steps now only support exact value matching - use CASE for conditions
      if (branchKey.startsWith('condition:')) {
        state.errors.push(`SWITCH step "${step.id}" in flow "${flowDef.name}" has condition branch "${branchKey}" - use CASE step for conditional logic instead`);
      } else if (branchKey !== 'default') {
        // This is a constant value branch - validate it's a reasonable constant
        if (branchKey.includes('{{') || branchKey.includes('}}')) {
          state.warnings.push(`SWITCH step "${step.id}" in flow "${flowDef.name}" branch key "${branchKey}" contains template syntax - consider using CASE step for dynamic conditions`);
        }
      }
    }

    // Recommend default branch
    if (!step.branches.default) {
      state.warnings.push(`SWITCH step "${step.id}" in flow "${flowDef.name}" missing "default" branch - recommended for error handling`);
    }

    // Snapshot branch key order for consistency (SWITCH uses exact lookup so order
    // doesn't affect correctness, but this ensures consistent serialization behavior).
    if (!step._branchOrder) step._branchOrder = Object.keys(step.branches);
  }

  /**
   * Validates CASE steps
   */
  private _validateCaseStep(step: any, flowDef: any, state: any, opts: any, scope?: Set<string>): void {
    // CASE steps require 'branches' object format
    if (!step.branches || typeof step.branches !== 'object') {
      state.errors.push(`CASE step "${step.id}" in flow "${flowDef.name}" missing required "branches" object`);
      return;
    }

    let hasConditionBranches = false;

    // Validate each branch
    for (const [branchKey, branchStep] of Object.entries(step.branches)) {
      if (typeof branchStep === 'object' && branchStep !== null) {
        this._validateFlowStep(branchStep, flowDef, state, opts, scope);
      }

      // CASE steps only support condition branches and default
      if (branchKey === 'default') {
        // Default branch is allowed
        continue;
      } else if (branchKey.startsWith('condition:')) {
        hasConditionBranches = true;
        const condition = branchKey.slice(10); // Remove 'condition:' prefix

        // Validate condition expression
        if (opts.checkVariables) {
          this._validateVariableReferences({ condition }, step, flowDef, state, 'CASE condition', scope);
        }
      } else {
        // CASE doesn't support exact value matching - that's SWITCH's job
        state.errors.push(`CASE step "${step.id}" in flow "${flowDef.name}" has invalid branch "${branchKey}" - CASE only supports "condition:" branches and "default"`);
      }
    }

    // CASE steps must have at least one condition branch
    if (!hasConditionBranches) {
      state.errors.push(`CASE step "${step.id}" in flow "${flowDef.name}" must have at least one "condition:" branch`);
    }

    // Recommend default branch
    if (!step.branches.default) {
      state.warnings.push(`CASE step "${step.id}" in flow "${flowDef.name}" missing "default" branch - recommended for error handling`);
    }

    // CRITICAL: Snapshot branch key order from the original JSON/definition.
    // DynamoDB Maps are unordered - without this, CASE condition evaluation order
    // could be randomized after session persistence/deserialization.
    if (!step._branchOrder) step._branchOrder = Object.keys(step.branches);
  }

  /**
   * Validates CALL-TOOL steps
   */
  private _validateCallToolStep(step: any, flowDef: any, state: any, opts: any, scope?: Set<string>): void {
    if (!step.tool) {
      state.errors.push(`CALL-TOOL step "${step.id}" in flow "${flowDef.name}" missing required "tool" field`);
      return;
    }

    // Validate tool exists in registry
    if (opts.validateTools && !state.toolRegistry.has(step.tool)) {
      state.errors.push(`CALL-TOOL step "${step.id}" in flow "${flowDef.name}" references unknown tool: ${step.tool}`);
    }

    // Validate tool arguments if present
    if (step.args && opts.validateTools) {
      this._validateToolArguments(step.args, step, flowDef, state, opts);
    }

    // Validate variable references in tool arguments
    if (step.args && opts.checkVariables) {
      this._validateVariableReferences(step.args, step, flowDef, state, 'tool arguments', scope);
    }

    // Validate response mapping if present
    if (step.responseMapping && opts.checkVariables) {
      this._validateResponseMapping(step.responseMapping, step, flowDef, state, scope);
    }

    // Invalid attributes for CALL-TOOL steps
    if (step.callType) {
      state.errors.push(`CALL-TOOL step "${step.id}" in flow "${flowDef.name}" has invalid attribute "callType" - only FLOW steps support callType`);
    }
    if (step.name && step.name !== step.tool) {
      state.warnings.push(`CALL-TOOL step "${step.id}" in flow "${flowDef.name}" has "name" attribute that differs from "tool" - potentially confusing`);
    }
  }

  /**
   * Validates FLOW steps (sub-flow calls)
   */
  private _validateSubFlowStep(step: any, flowDef: any, state: any, opts: any, scope?: Set<string>): void {
    if (!step.value) {
      state.errors.push(`FLOW step "${step.id}" in flow "${flowDef.name}" missing required "value" field`);
      return;
    }

    // Find the target flow to get its ID for consistent call graph storage
    const targetFlow = this.flowsMenu.find((f: any) => f.id === step.value || f.name === step.value);
    const targetFlowId = targetFlow ? targetFlow.id : step.value; // Fallback to step.value if not found

    // A templated target ("{{retry_flow}}") is chosen at run time — the engine interpolates it — so the validator
    // cannot follow it: it is neither a missing flow nor an edge of the call graph.
    const runtimeTarget = String(step.value).includes('{{');

    // Add to call graph - use flow IDs for consistency
    const calledFlows = state.flowCallGraph.get(flowDef.id) || [];
    if (runtimeTarget) {
      logger.debug(`FLOW step "${step.id}" targets a flow chosen at run time: ${step.value}`);
    } else if (!calledFlows.includes(targetFlowId)) {
      calledFlows.push(targetFlowId);
      state.flowCallGraph.set(flowDef.id, calledFlows);
      logger.debug(`📞 Added flow "${targetFlowId}" to call graph for "${flowDef.id}"`);
    }

    // Validate callType if present
    if (step.callType && !['call', 'replace', 'reboot'].includes(step.callType)) {
      state.errors.push(`FLOW step "${step.id}" in flow "${flowDef.name}" has invalid callType: ${step.callType}. Valid values are: call, replace, reboot`);
    }

    // Validate arguments passed to sub-flow if present
    if (step.args && opts.checkVariables) {
      this._validateVariableReferences(step.args, step, flowDef, state, 'sub-flow arguments', scope);
    }

    // Invalid attributes for FLOW steps
    if (step.tool) {
      state.errors.push(`FLOW step "${step.id}" in flow "${flowDef.name}" has invalid attribute "tool" - only CALL-TOOL steps support tool`);
    }
  }

  /**
   * Validates onFail handlers
   */
  private _validateOnFailHandler(onFail: any, parentStep: any, flowDef: any, state: any, opts: any, scope?: Set<string>): void {
    if (!onFail.type) {
      state.errors.push(`onFail handler for step "${parentStep.id}" in flow "${flowDef.name}" missing required "type" field`);
      return;
    }

    // Validate onFail step as a regular step with the same scope as the parent step
    this._validateFlowStep(onFail, flowDef, state, opts, scope);

    // Special validation for onFail handlers
    if (onFail.callType && onFail.type !== 'FLOW') {
      state.errors.push(`onFail handler for step "${parentStep.id}" in flow "${flowDef.name}" has invalid attribute "callType" on ${onFail.type} step - only FLOW steps support callType`);
    }
  }

  /**
   * Reports the flow traps this flow can reach: real ones only (see forms/flow-traps.js)
   */
  private _checkCircularReferences(state: any): void {
    for (const trap of findFlowTraps(this.flowsMenu)) {
      if (trap.flows.some((flow: string) => state.visitedFlows.has(flow))) state.errors.push(formatFlowTrap(trap));
    }
  }

  /**
   * Validates all flows in the flowsMenu
   * @param options - Validation options
   * @returns Summary of validation results
   */
  validateAllFlows(options: any = {}): any {
    const results = {
      totalFlows: this.flowsMenu.length,
      validFlows: 0,
      invalidFlows: 0,
      totalErrors: 0,
      totalWarnings: 0,
      flowResults: [] as any[],
      skippedSubFlows: [] as string[],
      summary: {
        errors: [] as string[],
        warnings: [] as string[]
      }
    };

    // PHASE 1: Identify sub-flows referenced by other flows
    const referencedSubFlows = new Set<string>();

    logger.info('🔍 Phase 1: Building sub-flow reference map...');

    for (const flow of this.flowsMenu) {
      // Quick scan for FLOW steps to identify sub-flows
      if (flow.steps) {
        for (const step of flow.steps) {
          if (step.type === 'FLOW' && step.value) {
            referencedSubFlows.add(step.value);
          }
          // Check SWITCH branches for FLOW steps
          else if (step.type === 'SWITCH' && step.branches) {
            for (const [branchKey, branchStep] of Object.entries(step.branches)) {
              const branch = branchStep as any;
              if (branch && branch.type === 'FLOW' && branch.value) {
                referencedSubFlows.add(branch.value);
              }
            }
          }

          // Check onFail handlers for FLOW steps (onFail is a single step)
          if (step.onFail && !Array.isArray(step.onFail) && step.onFail.type === 'FLOW' && step.onFail.value) {
            referencedSubFlows.add(step.onFail.value);
          }
        }
      }
    }

    logger.info(`🔗 Found ${referencedSubFlows.size} flows referenced as sub-flows: [${Array.from(referencedSubFlows).join(', ')}]`);

    // PHASE 2: Validate primary flows and referenced flows
    logger.info('🔍 Phase 2: Validating primary flows...');

    for (const flow of this.flowsMenu) {
      // Only validate flows marked as primary: true, or if no flows are marked as primary, validate all unreferenced flows
      const hasPrimaryFlows = this.flowsMenu.some(f => f.primary === true);
      const shouldValidate = hasPrimaryFlows ? flow.primary === true : !(referencedSubFlows.has(flow.name) || referencedSubFlows.has(flow.id));

      if (!shouldValidate) {
        // Skip validation of non-primary flows when primary flows exist
        const reason = hasPrimaryFlows ? 'Non-primary flow - validated in context' : 'Sub-flow - validated in parent context';
        logger.info(`⏭️  Skipping ${hasPrimaryFlows ? 'non-primary' : 'sub'}-flow "${flow.name}" - ${reason.toLowerCase()}`);
        results.skippedSubFlows.push(flow.name);

        // Add placeholder result for tracking
        results.flowResults.push({
          flowName: flow.name,
          isValid: true,
          errors: [],
          warnings: [],
          skipped: true,
          skipReason: reason
        });

        results.validFlows++;
        continue;
      }

      logger.info(`🔍 Validating ${hasPrimaryFlows ? 'primary' : 'top-level'} flow "${flow.name}"...`);

      // Create isolated validation state for each flow
      const result = this.validateFlow(flow.name, options);

      results.flowResults.push({
        flowName: flow.name,
        ...result
      });

      if (result.isValid) {
        results.validFlows++;
      } else {
        results.invalidFlows++;
      }

      results.totalErrors += result.errors.length;
      results.totalWarnings += result.warnings.length;

      // Collect unique errors and warnings for summary
      for (const error of result.errors) {
        if (!results.summary.errors.includes(error)) {
          results.summary.errors.push(error);
        }
      }
      for (const warning of result.warnings) {
        if (!results.summary.warnings.includes(warning)) {
          results.summary.warnings.push(warning);
        }
      }
    }

    logger.info(`📊 Validation complete: ${results.validFlows}/${results.totalFlows} flows validated (${results.skippedSubFlows.length} sub-flows skipped)`);

    return results;
  }

  // === ENHANCED VARIABLE SCOPE TRACKING ===

  /**
   * Gets the current variable scope available at a specific step
   * This includes variables defined in flow definition + variables created by previous steps + parent flow variables
   */
  private _getCurrentStepScope(flowDef: any, stepIndex: number, state: any): Set<string> {
    const scope = new Set<string>();

    // Add parent flow variables (variable inheritance from call stack)
    if (state.flowCallStack && state.flowCallStack.length > 0) {
      // Iterate through parent flows in the call stack (excluding current flow)
      for (let i = 0; i < state.flowCallStack.length - 1; i++) {
        const parentFlowName = state.flowCallStack[i];
        const parentFlowDef = this.flowsMenu.find((f: any) => f.id === parentFlowName || f.name === parentFlowName);
        if (parentFlowDef && parentFlowDef.variables) {
          for (const varName of Object.keys(parentFlowDef.variables)) {
            scope.add(varName);
          }
        }
      }
    }

    // Add flow-defined variables (current flow)
    if (flowDef.variables) {
      for (const varName of Object.keys(flowDef.variables)) {
        scope.add(varName);
      }
    }

    // Add the flow's declared parameters: a caller's value arrives as a variable of that name. Optional ones may be
    // absent at runtime, which is why templates read them as `typeof p !== 'undefined' && p` — but they are declared.
    const declaredParams = Array.isArray(flowDef.parameters)
      ? flowDef.parameters.map((p: any) => (typeof p === 'string' ? p : p?.name))
      : (flowDef.parameters && typeof flowDef.parameters === 'object' ? Object.keys(flowDef.parameters.properties || flowDef.parameters) : []);
    for (const paramName of declaredParams) {
      if (paramName) scope.add(paramName);
    }

    // Add common runtime variables available during template interpolation
    // These are resolved by resolveEngineSessionVariable() during execution
    const runtimeVariables = [
      'userInput', 'lastUserInput', 'sessionId', 'userId', 'flowName',
      'current_time', 'session_id', 'user_id', 'flow_start_time', 'cargo',
      // also provided to every expression (getEngineSessionVariables / createSimplifiedEvaluationContext)
      'language', '$args', 'currentContext'
    ];
    for (const runtimeVar of runtimeVariables) {
      scope.add(runtimeVar);
    }

    // Add the global variables if defined
    if (this.globalVariables) {
      for (const varName of Object.keys(this.globalVariables)) {
        scope.add(varName);
      }
    }

    // Add approved functions to scope (so they're not flagged as undefined variables)
    if (this.APPROVED_FUNCTIONS) {
      for (const funcName of Object.keys(this.APPROVED_FUNCTIONS)) {
        if (funcName !== 'get') { // Skip the 'get' method itself
          scope.add(funcName);
        }
      }
    }

    // Add variables created by previous steps in execution order
    if (flowDef.steps && Array.isArray(flowDef.steps) && stepIndex >= 0) {
      for (let i = 0; i < stepIndex; i++) {
        const prevStep = flowDef.steps[i];
        this._addStepVariablesToScope(prevStep, scope);
      }
    }

    return scope;
  }

  /**
   * Updates the variable scope after a step executes
   * This tracks what variables a step creates for subsequent validation
   */
  private _updateScopeAfterStep(step: any, flowDef: any, state: any): void {
    if (!state.stepVariables) {
      state.stepVariables = new Map();
    }

    const flowKey = `${flowDef.name}_${step.id}`;
    const stepVars = new Set<string>();

    this._addStepVariablesToScope(step, stepVars);

    if (stepVars.size > 0) {
      state.stepVariables.set(flowKey, stepVars);
    }
  }

  /**
   * Determines what variables a step creates/defines
   */
  private _addStepVariablesToScope(step: any, scope: Set<string>): void {
    // SAY-GET steps create variables from user input
    if (step.type === 'SAY-GET' && step.variable) {
      scope.add(step.variable);
    }

    // SET steps create/modify variables
    if (step.type === 'SET' && step.variable) {
      scope.add(step.variable);
    }

    // CALL-TOOL steps create variables from tool responses
    if (step.type === 'CALL-TOOL' && step.variable) {
      scope.add(step.variable);

      // If tool has known response structure, add nested variables
      // e.g., if variable is "user_data" and tool returns {name, email}, 
      // we could add "user_data.name", "user_data.email" etc.
      // For now, just add the main variable
    }

    // FLOW steps might create variables (would need to analyze sub-flow)
    if (step.type === 'FLOW' && step.variable) {
      scope.add(step.variable);
    }
  }

  /**
   * Validates tool arguments against tool schema
   */
  private _validateToolArguments(args: any, step: any, flowDef: any, state: any, opts: any): void {
    const tool = this.toolsRegistry.find((t: any) => t.id === step.tool);
    if (!tool || (!tool.schema && !tool.parameters)) {
      state.warnings.push(`Tool "${step.tool}" in step "${step.id}" has no schema for argument validation`);
      return;
    }

    // Use schema or parameters for validation
    const schema = tool.schema || tool.parameters;

    // Validate required parameters
    if (schema?.required && Array.isArray(schema.required)) {
      for (const requiredParam of schema.required) {
        if (!args.hasOwnProperty(requiredParam)) {
          state.errors.push(`CALL-TOOL step "${step.id}" in flow "${flowDef.name}" missing required argument: ${requiredParam}`);
        }
      }
    }

    // Validate parameter types if schema provides them
    if (schema && schema.properties) {
      for (const [paramName, paramValue] of Object.entries(args)) {
        const paramSchema = schema.properties[paramName];
        if (paramSchema && paramSchema.type) {
          // Basic type validation - this could be enhanced
          if (!this._validateArgumentType(paramValue, paramSchema, step, flowDef, state)) {
            state.warnings.push(`CALL-TOOL step "${step.id}" argument "${paramName}" may not match expected type ${paramSchema.type}`);
          }
        }
      }
    }
  }

  /**
   * Validates variable references in arguments, values, etc.
   */
  private _validateVariableReferences(obj: any, step: any, flowDef: any, state: any, context: string, scope?: Set<string>): void {
    if (!obj || typeof obj !== 'object') {
      return;
    }

    const currentScope = scope || this._getCurrentStepScope(flowDef, -1, state);

    const validateString = (str: string, path: string) => {
      if (typeof str !== 'string') return;

      // Find template variable references {{variable}}
      const variableRefs = str.match(/\{\{([^}]+)\}\}/g);
      if (variableRefs) {
        for (const ref of variableRefs) {
          const varPath = ref.slice(2, -2).trim(); // Remove {{ }}

          for (const rootVar of templateExpressionNames(varPath)) {
            // A registered function is global; anything else must be a variable in scope.
            const isApprovedFunction = this.APPROVED_FUNCTIONS && this.APPROVED_FUNCTIONS[rootVar];
            if (!isApprovedFunction && !currentScope.has(rootVar)) {
              state.errors.push(`${context} in step "${step.id}" references undefined variable: ${rootVar} (full path: ${varPath})`);
            }
          }
        }
      }
    };

    // Recursively validate object
    const traverse = (obj: any, path: string = '') => {
      if (typeof obj === 'string') {
        validateString(obj, path);
      } else if (Array.isArray(obj)) {
        obj.forEach((item, index) => traverse(item, `${path}[${index}]`));
      } else if (obj && typeof obj === 'object') {
        for (const [key, value] of Object.entries(obj)) {
          traverse(value, path ? `${path}.${key}` : key);
        }
      }
    };

    traverse(obj);
  }

  /**
   * Validates response mapping configurations
   */
  private _validateResponseMapping(mapping: any, step: any, flowDef: any, state: any, scope?: Set<string>): void {
    if (!mapping || typeof mapping !== 'object') {
      return;
    }

    // Validate different mapping types
    if (mapping.type) {
      switch (mapping.type) {
        case 'jsonPath':
          this._validateJsonPathMapping(mapping, step, flowDef, state, scope);
          break;
        case 'object':
          this._validateObjectMapping(mapping, step, flowDef, state, scope);
          break;
        case 'array':
          this._validateArrayMapping(mapping, step, flowDef, state, scope);
          break;
        case 'template':
          this._validateTemplateMapping(mapping, step, flowDef, state, scope);
          break;
        case 'conditional':
          this._validateConditionalMapping(mapping, step, flowDef, state, scope);
          break;
        default:
          state.warnings.push(`Unknown response mapping type "${mapping.type}" in step "${step.id}"`);
      }
    }
  }

  /**
   * Validates argument type against schema
   */
  private _validateArgumentType(value: any, schema: any, step: any, flowDef: any, state: any): boolean {
    // If value contains template variables, we can't validate type at design time
    if (typeof value === 'string' && value.includes('{{')) {
      return true; // Assume valid - will be resolved at runtime
    }

    // Basic type checking
    switch (schema.type) {
      case 'string':
        return typeof value === 'string';
      case 'number':
        return typeof value === 'number' || !isNaN(Number(value));
      case 'boolean':
        return typeof value === 'boolean' || value === 'true' || value === 'false';
      case 'object':
        return typeof value === 'object' && value !== null;
      case 'array':
        return Array.isArray(value);
      default:
        return true; // Unknown type, assume valid
    }
  }

  // Response mapping validation helpers
  private _validateJsonPathMapping(mapping: any, step: any, flowDef: any, state: any, scope?: Set<string>): void {
    if (!mapping.mappings || typeof mapping.mappings !== 'object') {
      state.errors.push(`JSONPath mapping in step "${step.id}" missing "mappings" object`);
    }
  }

  private _validateObjectMapping(mapping: any, step: any, flowDef: any, state: any, scope?: Set<string>): void {
    if (!mapping.mappings || typeof mapping.mappings !== 'object') {
      state.errors.push(`Object mapping in step "${step.id}" missing "mappings" object`);
    }
  }

  private _validateArrayMapping(mapping: any, step: any, flowDef: any, state: any, scope?: Set<string>): void {
    if (mapping.itemMapping && typeof mapping.itemMapping !== 'object') {
      state.errors.push(`Array mapping in step "${step.id}" has invalid "itemMapping"`);
    }
  }

  private _validateTemplateMapping(mapping: any, step: any, flowDef: any, state: any, scope?: Set<string>): void {
    if (!mapping.template || typeof mapping.template !== 'string') {
      state.errors.push(`Template mapping in step "${step.id}" missing "template" string`);
    } else {
      // Validate variable references in template
      this._validateVariableReferences({ template: mapping.template }, step, flowDef, state, 'response mapping template', scope);
    }
  }

  private _validateConditionalMapping(mapping: any, step: any, flowDef: any, state: any, scope?: Set<string>): void {
    if (!Array.isArray(mapping.conditions)) {
      state.errors.push(`Conditional mapping in step "${step.id}" missing "conditions" array`);
    }
  }
}
