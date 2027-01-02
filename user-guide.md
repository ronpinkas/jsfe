# JavaScript Flow Engine User Guide

## 📖 Documentation

- **[JavaScript Flow Engine User Guide](user-guide.md)** - Comprehensive tutorials, examples, and best practices (this document)
- **[README.md](README.md)** - Technical API reference and quick start guide
- **[Flows architecture guide](docs/architecture-guide.md)** and **[Flow author reference](docs/copilot-reference.md)** - forms, providers, performers, the reply ranker and flow traps in depth

*For technical API documentation, installation instructions, and architecture overview, see the **[README.md](README.md)**.*

## Table of Contents

[Introduction: JavaScript Flow Engine Overview](#introduction-javascript-flow-engine-overview)

1. [CALL-TOOL Support: Complete Integration Guide](#chapter-1-call-tool-support-complete-integration-guide)
2. [Variable Management and Expression System](#chapter-2-variable-management-and-expression-system)
3. [Workflows and Step Types](#chapter-3-workflows-and-step-types)
4. [Conditional Execution and Advanced Branching](#chapter-4-conditional-execution-and-advanced-branching)
5. [Flow Interruption and Resumption](#chapter-5-flow-interruption-and-resumption)
6. [Testing and Debugging Workflows](#chapter-6-testing-and-debugging-workflows)
7. [Standard Flows Library](#chapter-7-standard-flows-library)

[Conclusion and Next Steps](#conclusion-and-next-steps) 

---

# Introduction: JavaScript Flow Engine Overview

## What is the JavaScript Flow Engine?

The **JavaScript Flow Engine** is a sophisticated, host-agnostic workflow orchestration system designed to serve as a **pluggable intent detector and workflow orchestrator** for any conversational platform. Whether integrated with AI chat assistants, live agent systems, customer service platforms, or any other conversational interface, the engine provides reliable, secure, and intelligent workflow automation.

## Core Concepts

### Pluggable Architecture

The engine acts as a **gatekeeper** in front of the conversation: every user message goes to it first, and the host answers only what no workflow handles:

- **Intent Detection**: Uses targeted AI to analyze user input and detect actionable intents
- **Workflow Mapping**: Maps detected intents to specific, predefined workflows 
- **Safe Execution**: Executes workflows with controlled access to tools and integrations
- **Context Preservation**: Maintains conversation context across complex multi-step processes

### Host-Agnostic Design

The engine makes **no assumptions about its hosting environment** (Node and browser) and can integrate with:

- **AI Chat Assistants**: ChatGPT, Claude, Gemini, or custom AI implementations
- **Live Agent Systems**: Customer service platforms, helpdesk solutions
- **Conversational Tools**: Chatbots, voice assistants, messaging platforms
- **Custom Applications**: Any system that processes user intent and requires workflow execution
- **Hybrid Systems**: Mixed human-AI environments where workflows can be triggered by either

### AI-Powered Intent Detection & Parameter Extraction

The engine handles intent detection inside `updateActivity()`. A message that is exactly a flow's name or id (ignoring case) starts that flow without AI. For anything else it uses the AI to:

1.  **Detect Intent**: Analyze the user's natural language input to find the most relevant workflow.
2.  **Extract Parameters**: Automatically extract structured data from the prompt based on the flow's `parameters` definition.

For example, if a user says *"Send $50 to Bob"* and your payment flow defines `amount` and `payee` parameters, the engine will detect the flow and pre-populate those variables with *"50"* and *"Bob"*.

You can also run this detection on its own, without starting the flow:

```typescript
import { detectFlowWithParameters } from 'jsfe';

// Detect flow and extract parameters without execution
const result = await detectFlowWithParameters(userInput, engine);

if (result && result.flow) {
  console.log(`Input triggers flow: ${result.flow.name}`);
  if (result.parameters) {
    // Parameters extracted by AI from the user prompt
    console.log('Extracted parameters:', result.parameters);
  }
}
```

This is useful for:
- Pre-flight checks before handing control to the engine
- UI hints suggesting available actions
- Routing logic in the host application
- Debugging intent detection performance

## ⚠️ Critical Session Management Notice

**IMPORTANT**: The `updateActivity()` method returns the updated `EngineSessionContext`, which **must be captured, persisted and used** for the next call.

### Key Pattern to Remember:
```javascript
// ✅ ALWAYS capture the returned session context
sessionContext = await engine.updateActivity(entry, sessionContext);

// ✅ ALWAYS check for workflow responses  
if (sessionContext.response) {
  return sessionContext.response;
}
```

Declare the session context with `let`, not `const`, so you can update the reference. See the [Critical Session Management Patterns](#critical-session-management-patterns) section for comprehensive details.

---

### Intent Detection and Execution Flow

```
User Input → Intent Analysis → Workflow Activation → Controlled Execution → Response
     ↑              ↑               ↑                    ↑               ↓
 Host System → Flow Engine → Tool Registry → Approved Functions → Host System
```

## Integration Architecture

### Core Registries

The engine operates through four primary registries that define its capabilities:

#### 1. **Flows Registry** - Workflow Definitions
```javascript
const flowsMenu = [
  {
    id: "payment-workflow",
    name: "ProcessPayment", 
    version: "1.0.0",
    prompt: "Process a payment",
    description: "Handle payment processing with validation",
    primary: true, // Mark as user-facing entry point flow
    parameters: [ // Define parameters for AI to extract from user prompt
      {
        "name": "amount",
        "description": "The payment amount mentioned by user (e.g. '50')",
        "type": "string"
      },
      {
        "name": "method",
        "description": "How the user wants to pay",
        "enum": ["Card", "Bank Transfer"] // Optional: allowed values; any other value is dropped
      }
    ],
    variables: { // Optional: Define variables with initial values
      "amount": {
        "type": "string",
        "scope": "flow",
        "description": "Payment amount",
        "value": "" // Replaced by the extracted parameter when there is one
      }
    },
    steps: [ // Every step needs an id
      { id: "intro", type: "SAY", value: "Let's process your payment." },
      { id: "ask_amount", type: "SAY-GET", variable: "amount", value: "Enter amount:" },
      { id: "pay", type: "CALL-TOOL", tool: "PaymentProcessor", variable: "payment_result", args: { amount: "{{amount}}" } }
    ]
  }
];
```

#### 2. **Tools Registry** - External Integrations
```javascript
const toolsRegistry = [
  {
    id: "PaymentProcessor",
    name: "Process Payment",
    description: "Processes financial transactions securely",
    parameters: { /* OpenAI Function Calling Standard Schema */ },
    implementation: {
      type: "local", // or "http" for APIs
      function: "processPayment",
      timeout: 10000
    },
    security: {
      rateLimit: { requests: 10, window: 60000 } // Per user and tool
    },
    // Optional output contract: the shape of what the CALL-TOOL `variable` receives (after
    // responseMapping, if any). Lets flow authors and AI co-pilots read result paths
    // (payment_result.transaction.id) from the definition instead of guessing them.
    returns: {
      type: "object",
      required: ["success"],
      properties: {
        success: { type: "boolean" },
        transaction: { type: "object", properties: { id: { type: "string" } } }
      }
    }
  }
];
```

**`returns` is optional and never changes behavior.** A tool with or without it runs identically.
See [Output Contract: `returns`](#output-contract-returns) for the opt-in `engine.validateToolReturns` diagnostic.

#### 3. **Approved Functions Registry** - Secure Local Functions
```javascript
const APPROVED_FUNCTIONS = {};

// Define secure local functions
async function processPayment(args) {
  // Secure payment processing logic
  return { success: true, transaction: { id: "..." } };
}

// Register approved functions
APPROVED_FUNCTIONS['processPayment'] = processPayment;
```

#### 4. **Global Variables** - Values Shared by Every Session
```javascript
const globalVariables = {
  company_name: "Example Inc.",
  support_hours: "9 AM to 5 PM",
  max_amount: 5000
};
```

Values that belong to one conversation (a caller's number, a thread id) go in the session's
[`cargo`](#dynamic-session-data-the-cargo-property), never here: every session of the engine reads the same globals.

### Engine Initialization

Initialize the engine with all required components:

```javascript
import { WorkflowEngine } from 'jsfe';

// Initialize the engine
const engine = new WorkflowEngine(
  hostLogger,           // Any logger supporting .debug/.info/.warn/.error (or null)
  aiCallback,           // The host's AI function (see AI Callback Function), or null
  flowsMenu,            // Available workflows
  toolsRegistry,        // Tool definitions
  APPROVED_FUNCTIONS,   // Secure local functions
  globalVariables,      // Values shared by every session (optional)
  validateOnInit,       // Integrity validation flag (optional, default: true)
  language,             // Default language (optional, 'en', 'es', etc.)
  aiTimeOut,            // AI timeout in milliseconds (optional, default: 2000ms)
  messageRegistry,      // Custom message templates (optional)
  guidanceConfig        // User guidance settings (optional)
);
```

#### Engine Initialization Parameters

The WorkflowEngine constructor accepts the following parameters in order, each serving a specific purpose in the engine's operation:

**1. hostLogger** (Logger | null)
- **Purpose**: Primary logging interface for the host application
- **Requirements**: Must support `.debug()`, `.info()`, `.warn()`, `.error()` methods
- **Usage**: Engine uses this for all operational logging and debugging output
- **Example**: Winston, or custom logger implementation
- **Nullable**: `null` keeps the engine's built-in console logger
- **Scope**: The logger belongs to the process: the last engine constructed (or `engine.logger` assigned) sets it for all

**2. aiCallback** (Function)
- **Purpose**: AI communication function for intent detection and the engine's other model calls
- **Signature**: `async (systemInstruction: string, userMessage: string, jsonSchema?: string, request?: object) => string`
- **Requirements**: Must return the AI response as a string, or throw
- **Nullable**: `null` runs without AI: a flow starts only on its exact name or id
- **Details**: See dedicated AI Callback Function section below

**3. flowsMenu** (FlowDefinition[])
- **Purpose**: Array of available workflow definitions
- **Content**: All workflows that the engine can detect and execute
- **Validation**: Engine validates flow structure during initialization
- **Requirements**: Each flow must have an id, a name and steps, and each step an id and a type; a missing version or description is a warning

**4. toolsRegistry** (ToolDefinition[])
- **Purpose**: Array of external tool definitions for CALL-TOOL steps
- **Content**: HTTP APIs, local functions, and mock tools available to workflows
- **Validation**: `parameters` is a JSON Schema (the OpenAI function-calling format); arguments are checked against it at run time when `ajv` is installed
- **Security**: Each tool declares its own authentication and rate limit

**5. APPROVED_FUNCTIONS** (Object)
- **Purpose**: Secure registry of pre-approved local JavaScript functions
- **Security**: Only functions in this object can be executed by local-type tools or called from flow expressions
- **Format**: Plain object where keys are function names and values are the actual functions
- **Validation**: A local tool whose `implementation.function` is not in this object fails when it is called, not at initialization

**6. globalVariables** (Record<string, unknown>, optional)
- **Purpose**: Variables accessible to all workflows of the engine
- **Scope**: Available to all flows, in every session, via variable interpolation
- **Examples**: Application configuration, company name, limits
- **Nature**: **STATIC** - Copied during engine initialization, same for all sessions

### Alternative Setting logger: engine.logger = logger

The logger can also be replaced after construction. It takes the same four methods:

```javascript
const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'warn',  // 'debug' traces every step and expression
  format: winston.format.printf(({ level, message }) => {
    return `${level}: ${message}`;
  }),
  transports: [
    new winston.transports.Console()
  ]
});

engine.logger = logger;
```

### Dynamic Session Data: The `cargo` Property

While `globalVariables` are static and shared across all sessions, each `EngineSessionContext` has a `cargo` property for **dynamic, session-specific data sharing**:

```javascript
// After initSession, you can set dynamic session data
let sessionContext = engine.initSession('user-123', 'session-456');

// Set dynamic data that workflows can access
sessionContext.cargo.userProfile = {
  name: 'Alice Johnson',
  tier: 'premium',
  preferences: { theme: 'dark', notifications: true }
};

sessionContext.cargo.currentTransaction = {
  id: 'TXN-789',
  amount: 150.00,
  status: 'pending'
};

sessionContext.cargo.temporaryState = {
  lastSearchQuery: 'laptop deals',
  cartItems: 3,
  sessionStartTime: Date.now()
};

// Workflows can reference cargo data with variable interpolation
// Example flow step:
// { type: "SAY", value: "Welcome back {{cargo.userProfile.name}}! You have {{cargo.cartItems}} items in your cart." }
```

**Key Differences: `globalVariables` vs `cargo`**

| Feature            | `globalVariables`             | `cargo`                       |
|--------------------|-------------------------------|-------------------------------|
| **Scope**          | Engine-wide, all sessions     | Session-specific              |
| **Mutability**     | Static, set at initialization | Dynamic, modifiable anytime   |
| **Lifecycle**      | Exists for engine lifetime    | Exists for session lifetime   |
| **Use Cases**      | Shared configuration          | User data, conversation state |
| **Access Pattern** | `{{globalVar}}`               | `{{cargo.property}}`          |
| **Example**        | `{{app_name}}`                | `{{cargo.user.name}}`         |

**When to Use Each:**
- **globalVariables**: Configuration, constants, application metadata that doesn't change
- **cargo**: User-specific data, conversation context, dynamic state that changes during interaction

Never put a credential in either: flow text can read both. Credentials belong in tool definitions or approved functions.
The engine keeps its own state in `cargo` too (for example `cargo.forms`), so name your keys distinctly and add to the
object rather than replacing it mid-conversation. `cargo.voice: true` marks a phone call (spoken input).

**7. validateOnInit** (boolean, optional)
- **Purpose**: Enable comprehensive flow and tool validation during initialization
- **Default**: `true` - recommended for development and production
- **Performance**: Set to `false` when the flow set was validated ahead of time
- **Output**: Errors and warnings are **logged**; the constructor does not throw on them. Call `engine.validateAllFlows()` to read them and fail a build

**8. language** (string, optional)
- **Purpose**: The engine's default language for localized messages and prompts
- **Format**: ISO language code ('en', 'es', 'fr', 'de', etc.)
- **Per session**: `engine.initSession(userId, sessionId, language)` sets one session's language, which wins over this default; `engine.setSessionLanguage(language)` changes it during a turn
- **Default**: None. When neither is set, the engine asks the AI for the language of the message that starts a flow; messages fall back to English
- **Usage**: Engine selects the `prompt_xx` and `value_xx` properties and the engine's own messages in that language

**9. aiTimeOut** (number, optional)
- **Purpose**: Timeout in milliseconds for AI callback function calls
- **Default**: 2000ms if not specified
- **Usage**: Prevents AI calls from hanging indefinitely
- **Special Value**: Set to `0` to disable timeout (no time limit on AI calls)
- **Error Handling**: An intent-detection call that exceeds it makes `updateActivity()` throw, so the host decides what to answer

**10. messageRegistry** (MessageRegistry, optional)
- **Purpose**: Custom message templates for engine-generated user messages
- **Format**: Multi-language message registry with customizable system messages
- **Override**: Allows customization of built-in engine messages
- **Localization**: A message missing from your registry falls back to the built-in English text (see [Message Registry](#message-registry---custom-templates))

**11. guidanceConfig** (GuidanceConfig, optional)
- **Purpose**: The short hint the engine adds when a flow starts ("You can also 'cancel flow' or request 'help'.")
- **Default**: enabled, `mode: 'prepend'`
- **Details**: See [GuidanceConfig](#guidanceconfig---advanced-user-assistance)

### AI Callback Function

The `aiCallback` parameter gives the engine access to your AI system. A minimal implementation:

```javascript
// Minimal AI callback implementation.
// The engine passes an optional third argument, jsonSchema. When present, the host
// should request structured (JSON) output from the model conforming to that schema
// (e.g. OpenAI response_format: { type: "json_schema", json_schema: ... }).
async function aiCallback(systemInstruction, userMessage, jsonSchema) {
  try {
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${YOUR_OPENAI_API_KEY}`
      },
      body: JSON.stringify({
        model: "gpt-6-luna",
        messages: [
          { role: "system", content: systemInstruction },
          { role: "user", content: userMessage }
        ],
        max_completion_tokens: 200,
        reasoning_effort: "none"
      })
    });

    if (!response.ok) {
      throw new Error(`AI API request failed: ${response.status} ${response.statusText}`);
    }

    const data = await response.json();
    return data.choices[0].message.content.trim();
    
  } catch (error) {
    throw new Error(`AI communication failed: ${error.message}`);
  }
}
```

**AI Callback Interface:**
- **Input**: `systemInstruction` (string), `userMessage` (string), optional `jsonSchema` (string), and
  optional `request` (object, see below)
- **Output**: AI response as a string
- **When it is called**: intent detection; judging a reply at a contextual [DISPATCH](#dispatch-steps---hand-the-input-back-to-intent-detection);
  a CALL-TOOL without `args` whose arguments nothing else supplies; cleaning a spoken answer (`cargo.voice`); detecting the
  language of a session that has none
- **Errors**: Throw when the model fails. The engine reports a failed intent detection to the host by throwing from
  `updateActivity()`

**How the Engine Generates Input Arguments:**
- **`systemInstruction`**: The task, its rules, and the JSON shape of the answer.
- **`userMessage`**: The user's input, the last user and assistant messages, and what the task needs: for intent detection,
  the flows that may start, with their descriptions and parameters.

Your aiCallback only needs to send these to your AI service and return the response.

**The structured `request` argument:**
For intent detection, and for judging a reply, the engine passes a 4th argument: the same call in structured form, so a host
can answer it with a classifier instead of a text model.

```javascript
async function aiCallback(systemInstruction, userMessage, jsonSchema, request) {
  if (request?.task === 'detect_flow') {
    // request.input         - the user input, exactly as in <user-input>
    // request.conversation  - the last user/assistant turn: [{ role, content }], oldest first; [] when none
    // request.flows         - [{ id, name, description, parameters: [{ name, description, type?, enum? }] }]
    // Reply exactly as the text path does: a JSON string { flowName, parameters }, flowName being a
    // flow's name (or "None"). The engine validates it the same way, enums included.
  }
  // ... every other call, and the text path: unchanged
}
```

`systemInstruction` and `userMessage` are still the complete text prompt on that call, so a host can
run its text model alongside the classifier (for example, for free-text parameters), and a callback may
ignore the 4th argument. Other calls (voice cleanup, language detection, tool arguments) receive no `request`.

**Two-stage intent detection (optional):** with `engine.intentDetection = 'two-stage'` the engine first asks which flow
the message starts, from the descriptions alone (`detect_flow`, `request.stage === 1`), then asks for the chosen flow's
parameters (`extract_parameters`). Use it when flows are many or their parameters are long. The default, `'single-call'`,
asks both at once.

**Host helpers (`jsfe/host`):**
Pure functions for the host side of `aiCallback`, so a production host and a local test harness
share one implementation. Loading `jsfe/host` never loads the engine.

```javascript
import { buildAiRequest, isDetectFlowRequest, toFlowRequest, fromFlowAnswers } from 'jsfe/host';

// An OpenAI-compatible chat-completions body from a model description.
const body = buildAiRequest(
  { name: 'gpt-6-luna', reservedReplySize: 1024, supportsSchema: true, tokenParam: 'max_completion_tokens', fixedSampling: true, extraParams: { reasoning_effort: 'none' } },
  systemInstruction, userMessage, jsonSchema);
```

- **`parseSchemaArg(jsonSchema)`**: the `jsonSchema` argument is not always JSON. The engine passes
  a JSON `response_format` wrapper (e.g. `{type: 'json_schema', json_schema: {name: 'detect_flow', …}}`),
  a plain-text schema description on the tool-argument path, or nothing at all (voice cleanup,
  language detection). Returns the parsed wrapper, or `null` for the last two.
  **`schemaName(jsonSchema)`** returns its `json_schema.name` (`detect_flow`, `extract_parameters` or `rank_reply`), or `null`.
- **`buildAiRequest(model, systemInstruction, userMessage, jsonSchema)`**: `model` is
  `{ name, reservedReplySize?, tokenParam?, supportsSchema?, fixedSampling?, extraParams? }`.
  - `tokenParam` names the token-cap field (default `max_tokens`).
  - `extraParams` is merged into the body.
  - Sampling is deterministic (temperature 0, fixed seed) unless `fixedSampling`.
  - `response_format` is omitted for `detect_flow` and for a plain-text schema (never sent as
    `null`). It is sent as-is when the model `supportsSchema`, and is `{type: 'json_object'}`
    otherwise.
- **Intent detection with TypeSafe System One**: `isDetectFlowRequest`, `toFlowRequest` /
  `fromFlowAnswers`, `hasJevParameters` / `toParameterRequest` / `fromParameterAnswers`,
  `freeTextParameters`, `mergeTextParameters` and `INTENT_YES_THRESHOLD` (0.5) map the structured
  `request` to System One questions and the answers back to `{ flowName, parameters }`. The host
  sends the requests and owns the HTTP, the key and the timeouts.
  - These map the single-call request. Flow choice asks one probability per flow and picks the highest if it reaches
    the threshold, else `"None"`. A two-stage request needs no mapping: it carries its own System One questions in
    `request.systemOne` and the text prompt in `request.llm`.
  - Parameters, for the chosen flow only, ask one probability per enum value and one per boolean parameter.
    Below the threshold a parameter is omitted (the flow asks for it), never set to `false`.
  - An unanswered question makes the decoder throw, so the host can fall back to a text model.
  - Free-text parameters are not the classifier's (`freeTextParameters`). `mergeTextParameters`
    takes them from a text model's reply only when that model chose the same flow.

**Alternative AI Services:**
You can integrate any AI service (Claude, Gemini, local LLMs, etc.) by implementing this same interface. The engine only requires a function that takes system instructions and user input, then returns an AI response.


### Flow Definition Structure

Each workflow is a `FlowDefinition`:

```typescript
interface FlowDefinition {
  id: string;                          // Unique flow identifier
  name: string;                        // Human-readable flow name
  description: string;                 // Clear description of what the flow does
  version: string;                     // Flow version for compatibility
  steps: FlowStep[];                   // Array of executable flow steps
  primary?: boolean;                   // Optional: Marks this as a primary (user-facing) flow
  channels?: ('voice' | 'text')[];     // Optional: channels on which intent detection may start it (default: every channel)
  interruptable?: boolean;             // Optional: another flow's intent may interrupt this one (default: false)
  scope?: 'shared' | 'isolated';       // Optional: 'isolated' gives a called flow its own variables (default: 'shared')
  parameters?: FlowParameterDefinition[]; // Optional: values intent detection extracts, or a calling flow passes
  parameterInstructions?: string;      // Optional: extraction rules spanning several parameters (two-stage detection)
  wraps?: string;                      // Optional: id or name of a shared flow this one is the entry point for (Wrapper Flows)
  
  // Localization Support
  prompt?: string;                     // Default prompt for the flow
  prompt_en?: string;                  // English prompt (default)
  prompt_es?: string;                  // Spanish prompt
  prompt_pt?: string;                  // Portuguese prompt
  prompt_fr?: string;                  // French prompt
  prompt_de?: string;                  // German prompt
  [key: `prompt_${string}`]: string | undefined; // Support for any language code
  
  // Optional Configuration
  variables?: Record<string, {         // Flow-specific variable definitions
    type: string;                      // Variable type (string, number, boolean, etc.)
    scope: string;                     // Variable scope (flow, global, session)
    value?: unknown;                   // Initial value for the variable
  }>;
  
  metadata?: {                         // Flow metadata for classification
    riskLevel?: string;                // Risk classification (low, medium, high, critical)
    category?: string;                 // Flow category (payment, support, information, etc.)
    [key: string]: unknown;            // Additional custom metadata
  };
}
```

**Key Definition Properties:**

- **Core Identity**: `id`, `name`, `description`, `version` define the flow's identity and purpose
- **Execution Logic**: `steps` array contains the declarative workflow logic
- **Flow Classification**: `primary` property distinguishes user-facing entry points from helper sub-flows
  - `primary: true`: User-facing workflows that can be directly triggered by user input
  - `primary: false` or omitted: Helper/sub-flows called by other flows, not directly accessible
  - **Validation Impact**: Primary flows are validated at initialization, each with every flow it reaches
  - **AI Detection**: Only primary flows are offered to the AI. A message that is exactly any flow's name or id starts it
  - If no flow is marked `primary`, all of them are offered, and validation starts from those no other flow calls
- **Wrapper Flows** (`wraps`): a tenant's thin entry point over a shared flow, without copying it.
  - A flow with `wraps: "<id or name>"` takes the wrapped flow's place in intent detection: the wrapped flow loses
    `primary` and stays callable as a worker (a FLOW step, or its exact name).
  - The wrapper takes the wrapped flow's `description`, `parameters`, prompts and `primary` flag unless it declares its
    own, so intent detection reads one description, kept in one place.
  - The wrapper's steps do the tenant's own work, then call the wrapped flow with arguments of their own. Example:
    a retailer's `acme-track-order` wraps `shopify-ql-track-order`, looks the caller up by caller ID, and passes the first
    name as `caller_name` for the opening.
  - The engine applies wraps once, at construction, on copies (the host's flow objects are not changed). A `wraps` that
    names no flow in the menu is logged and ignored. A config that lacks the wrapped flow
    (e.g. no Shopify flows loaded) leaves the wrapper inert: no description, not primary.
- **Parameters**: `parameters` lists the values intent detection may extract from the triggering input
  and inject as flow variables. Each is `{ name, description, type?, enum? }`:
  - `type` defaults to `"string"`.
  - `enum` (string parameters only) lists the allowed values. The prompt shows them
    (`ticket_type (string, one of: "Fraud" | "Cancellation")`), and the engine enforces them on the
    reply: a value matching ignoring case and surrounding whitespace is replaced by the declared
    spelling, and any other value is **dropped** with a warning, so the flow asks for it instead of
    running on a value it never declared. Validation rejects an empty enum, a non-string or padded
    value, a value repeated ignoring case, and an enum on a non-string type.
  - Declare an enum wherever the allowed values are a closed set. It also lets a host answer intent
    detection with a classifier instead of a text model (see the `request` argument of `aiCallback`).
  - Validation also requires `parameters` to be an array, every parameter to have a non-empty
    `name`, and names to be unique within the flow.
- **Multi-language Support**: Engine automatically selects appropriate prompt based on user's language preference
- **Variable Management**: Define flow-specific variables with their initial values. `type` and `scope` document the
  variable; the engine does not convert or enforce them
- **Classification**: `metadata.riskLevel` and `metadata.category` are for your own tools; they do not change how a flow runs

**Localization Example:**
```javascript
{
  id: "payment-flow",
  name: "ProcessPayment",
  description: "Handle secure payment processing",
  primary: true,                                       // Mark as user-facing entry point
  prompt: "Let's process your payment",                // Default
  prompt_en: "Let's process your payment",             // English
  prompt_es: "Procesemos su pago",                     // Spanish  
  prompt_fr: "Traitons votre paiement",                // French
  prompt_de: "Lassen Sie uns Ihre Zahlung bearbeiten", // German
  version: "1.0.0",
  steps: [
    { id: "intro", type: "SAY", value: "I'll help you with your payment." },
    { id: "ask_amount", type: "SAY-GET", variable: "amount", value: "Enter the payment amount:" }
  ],
  metadata: {
    riskLevel: "high",
    category: "financial"
  }
}
```

**Primary vs. Sub-Flow Architecture Example:**

```javascript
const flowsMenu = [
  // PRIMARY FLOW - User-facing entry point
  {
    id: "start-payment",
    name: "StartPayment",
    version: "1.0.0",
    primary: true,                    // Marks this as directly accessible to users
    prompt: "Process a payment",
    description: "Main payment processing workflow",
    variables: {
      amount: { type: "string", scope: "flow", description: "Payment amount" }
    },
    steps: [
      { id: "ask_amount", type: "SAY-GET", variable: "amount", value: "Enter payment amount:" },
      {
        id: "check_amount",
        type: "CASE",
        branches: {
          "condition: validateAmount(amount)": {   // An approved function
            id: "pay",
            type: "CALL-TOOL",
            tool: "PaymentProcessor",
            variable: "payment_result",
            args: { amount: "{{amount}}" }
          },
          "default": {
            id: "retry",
            type: "FLOW",
            value: "retry-payment-amount",  // Calls sub-flow
            callType: "replace"             // Nothing of this flow runs afterwards
          }
        }
      },
      { id: "thanks", type: "SAY", value: "Thank you, your payment of {{amount}} was received." }
    ]
  },
  
  // SUB-FLOW - Helper flow for error handling
  {
    id: "retry-payment-amount",
    name: "RetryPaymentAmount",
    version: "1.0.0",
    // No 'primary' property - this is a helper flow
    description: "Retry payment amount collection after validation error",
    steps: [
      {
        id: "sorry",
        type: "SAY",
        value: "Sorry, '{{amount}}' is not a valid amount. Let's try again."
      },
      {
        id: "again",
        type: "FLOW",
        value: "start-payment",  // Returns to primary flow
        callType: "replace"
      }
    ]
  }
];
```

**Validation:** a sub-flow is validated in the context of the primary flows that call it, so a variable its caller
declares is not reported as undefined in the sub-flow.

### Tool Definition Structure

Tools provide the external capabilities that flows invoke through CALL-TOOL steps:

```typescript
interface ToolDefinition {
  id: string;                          // Unique tool identifier
  name: string;                        // Human-readable tool name
  description: string;                 // Clear description of tool functionality
  
  // Parameter Validation (OpenAI Function Calling Standard)
  parameters?: {
    type: string;                      // Usually "object"
    properties?: Record<string, PropertySchema>; // Parameter definitions
    required?: string[];               // Required parameter names
    additionalProperties?: boolean;    // Allow additional parameters
  };
  
  // Tool Implementation
  implementation?: {
    type: 'local' | 'http';           // Execution type
    
    // Local Function Implementation
    function?: string;                 // Function name in APPROVED_FUNCTIONS
    
    // HTTP API Implementation  
    url?: string;                      // API endpoint URL with {param} placeholders
    method?: HttpMethod;               // HTTP method (GET, POST, PUT, etc.)
    contentType?: string;              // Request content type
    pathParams?: string[];             // Parameters to substitute in URL
    queryParams?: string[];            // Parameters to add as query string
    headers?: Record<string, string>;  // Custom headers
    acceptStatus?: number[];           // Non-2xx statuses whose reply is an answer, not a failure (e.g. [404])
    timeout?: number;                  // Timeout in milliseconds (default: 5000 local, 20000 HTTP)
    retries?: number;                  // Number of retry attempts (default: 0)
    
    // Response Processing
    responseMapping?: MappingConfig;   // Transform API response
  };
  
  // Security Configuration
  apiKey?: string;                     // Bearer token for authentication
  riskLevel?: 'low' | 'medium' | 'high'; // Your own classification; not enforced
  category?: string;                   // Tool category (financial, data, etc.)
  security?: {
    rateLimit?: {
      requests: number;                // Max requests
      window: number;                  // Time window in milliseconds
    };
  };

  // Output Contract (optional)
  returns?: Record<string, unknown>;   // JSON Schema of the value the CALL-TOOL variable receives
}
```

**Key Tool Properties:**

- **Identity & Documentation**: `id`, `name`, `description` define the tool's purpose
- **Parameter Validation**: OpenAI Function Calling Standard schema for type safety
- **Flexible Implementation**: Support for both local functions and HTTP APIs
- **Security Controls**: Rate limiting and authentication
- **Response Transformation**: Declarative mapping to structure API responses
- **Output Contract**: Optional `returns` schema describing the result the flow receives

#### Output Contract: `returns`

`parameters` describes what a tool takes; `returns` describes what it hands back. It is a JSON Schema
of the value the CALL-TOOL step's `variable` receives (after `responseMapping`, when the tool has
one). Flow authors and AI co-pilots read result paths such as `order_detail.order.fulfillmentStatus`
from it instead of guessing them from example flows, and it is the natural place to document a
tool's failure shape (`{ success: false, error }`).

```javascript
{
  id: "get-order-status",
  // ...parameters, implementation...
  returns: {
    type: "object",
    required: ["success"],
    properties: {
      success: { type: "boolean" },
      error:   { type: "string", description: "present when success is false" },
      order: {
        type: "object",
        properties: {
          orderNumber:       { type: "string" },
          fulfillmentStatus: { type: "string" }
        }
      }
    }
  }
}
```

- **Optional, and never changes behavior.** A tool with or without `returns` runs identically. The
  engine never changes, blocks or re-shapes a result because of it.
- **Opt-in check: `engine.validateToolReturns = true`** (default `false`). With it on, each result is
  checked against `returns`, and a mismatch is logged as a **warning** naming the tool and the
  offending paths. The result is still delivered to the flow unchanged, and the check never throws.
- **A schema that does not compile** is reported once per tool definition, as a warning, and that
  tool's results are then not checked.
- **Failures are unaffected.** A tool that throws reaches its `onFail`; only successful results are checked.
- **Related:** `engine.logToolFailures = true` logs one warning when a tool returns `success: false` or a non-zero `error`.
- Set the option on the engine instance after construction; there is no constructor parameter:

```javascript
const engine = new WorkflowEngine(logger, aiCallback, flowsMenu, toolsRegistry, APPROVED_FUNCTIONS);
engine.validateToolReturns = true; // e.g. in development or CI
```

**Local Function Tool Example:**
```javascript
{
  id: "ValidateAccount",
  name: "Account Validator",
  description: "Validates customer account numbers and status",
  parameters: {
    type: "object",
    properties: {
      accountNumber: {
        type: "string",
        description: "Customer account number",
        pattern: "^[0-9]{6,12}$"
      }
    },
    required: ["accountNumber"]
  },
  implementation: {
    type: "local",
    function: "validateAccount"  // Must be in APPROVED_FUNCTIONS
  },
  riskLevel: "medium",
  category: "validation"
}
```

**HTTP API Tool Example:**
```javascript
{
  id: "WeatherAPI",
  name: "Weather Information",
  description: "Get current weather for any city",
  parameters: {
    type: "object", 
    properties: {
      city: {
        type: "string",
        description: "City name for weather lookup"
      }
    },
    required: ["city"]
  },
  implementation: {
    type: "http",
    url: "https://wttr.in/{city}",
    method: "GET",
    pathParams: ["city"],
    customQuery: "format=j1",
    timeout: 5000,
    responseMapping: {
      type: "jsonPath",
      mappings: {
        "temperature": { "path": "current_condition[0].temp_C" },
        "condition": { "path": "current_condition[0].weatherDesc[0].value" }
      }
    }
  },
  riskLevel: "low",
  category: "information"
}
```


### Response Mapping Configuration (MappingConfig Interface)

`implementation.responseMapping` turns an HTTP (or mock) tool's reply into the value the flow receives. It belongs to the
tool, not to the CALL-TOOL step, and a local function's result is not mapped. Chapter 1 has worked examples in
[Response Mapping and Data Transformation](#response-mapping-and-data-transformation).

```typescript
export type MappingConfig =
  | JsonPathMappingConfig
  | ObjectMappingConfig  
  | ArrayMappingConfig
  | TemplateMappingConfig
  | ConditionalMappingConfig
  | PathConfig
  | string
  | Record<string, unknown>;

// JSONPath-based field extraction and transformation
export type JsonPathMappingConfig = {
  type: 'jsonPath';
  mappings: Record<string, {
    path: string;                              // Path in the reply: "data.items[0].name", "items.length", or "$args.name"
    transform?: ValueTransformConfig;          // Optional value transformation
    fallback?: unknown;                        // Fallback value if path not found
  }>;
  strict?: boolean;
};

// Object structure mapping with nested support
export type ObjectMappingConfig = {
  type: 'object';
  // A string is a path; { path, ... } a path with options; { type, ... } a nested mapping;
  // any other object is copied with its {{path}} placeholders filled in
  mappings: Record<string, string | PathConfig | MappingConfig | object>;
  strict?: boolean;
};

// Array processing with filtering, sorting, and pagination
export type ArrayMappingConfig = {
  type: 'array';
  source?: string;                             // Source array path
  filter?: ConditionConfig;                    // Filtering conditions
  itemMapping?: MappingConfig;                 // Per-item transformation
  sort?: { field: string; order?: 'asc' | 'desc' }; // Sorting (values are compared as text)
  offset?: number;                             // Pagination offset
  limit?: number;                              // Pagination limit  
  fallback?: unknown[];                        // Fallback array if source not found
};

// Template-based string generation with variable substitution
export type TemplateMappingConfig = {
  type: 'template';
  template: string;                            // Template string with {{variable}} placeholders
  dataPath?: string;                           // Optional path to resolve template data from
};

// Conditional logic-based mapping selection
export type ConditionalMappingConfig = {
  type: 'conditional';
  conditions: Array<{
    if: ConditionConfig;                       // Condition evaluation
    then: MappingConfig;                       // Mapping to apply if condition true
  }>;
  else?: MappingConfig;                        // Default mapping if no conditions match
};

// Path-based value extraction with transformation
export type PathConfig = {
  path: string;                                // Data path for extraction
  transform?: ValueTransformConfig;            // Optional value transformation
  fallback?: unknown;                          // Fallback value if path not found
};

// Value transformations
export interface ValueTransformConfig {
  type: 'parseInt' | 'parseFloat' | 'toLowerCase' | 'toUpperCase' | 'trim' | 
        'replace' | 'concat' | 'regex' | 'date' | 'default' | 'conditional' | 
        'substring' | 'split' | 'join' | 'abs' | 'round' | 'floor' | 'ceil' | 
        'template' | 'sum' | 'average' | 'count' | 'min' | 'max' | 'multiply' | 
        'divide' | 'percentage' | 'add' | 'subtract' | 'currentYear' | 
        'yearDifference' | 'handlebars';
  
  // Common transformation parameters
  fallback?: unknown;                          // Default value for failed transforms
  prefix?: string;                             // String prefix for concat operations
  suffix?: string;                             // String suffix for concat operations
  pattern?: string;                            // Regex pattern for replace/match operations
  replacement?: string;                        // Replacement string for regex operations
  template?: string;                           // Template string for template transforms
  value?: unknown;                             // Static value for default transforms
  group?: number;                              // Capture group for regex (default: 0, the whole match)
  flags?: string;                              // Regex flags for replace (default: 'g')
  start?: number;                              // First character for substring
  end?: number;                                // End character (exclusive) for substring
  
  // Mathematical operation parameters
  precision?: number;                          // Decimal precision for rounding operations
  divisor?: number;                            // Divisor for division/percentage operations
  multiplier?: number;                         // Multiplier for multiplication operations
  addend?: number;                             // Value to add for addition operations
  subtrahend?: number;                         // Value to subtract for subtraction operations
  
  // Array and aggregation parameters
  field?: string;                              // Field name for array aggregations
  delimiter?: string;                          // Delimiter for join/split operations
  index?: number;                              // Array index for element selection
  
  // Conditional and date parameters
  condition?: ConditionConfig;                 // Condition for conditional transforms ("value" is the field being mapped)
  trueValue?: unknown;                         // Result when the condition holds
  falseValue?: unknown;                        // Result when it does not
  conditions?: Array<{ if: ConditionConfig; then: unknown }>; // Several conditions, first match wins
  else?: unknown;                              // Result when none of the conditions holds
  fromYear?: number;                           // Start year for yearDifference (default: the value itself)
  dataPath?: string;                           // Array that a handlebars template iterates over
}

// Flexible condition evaluation system
export interface ConditionConfig {
  field: string;                               // Field path for evaluation
  operator: 'equals' | 'eq' | 'notEquals' | 'ne' | 'contains' | 'exists' | 
            'notExists' | 'greaterThan' | 'gt' | 'lessThan' | 'lt' | 
            'greaterThanOrEqual' | 'gte' | 'lessThanOrEqual' | 'lte' | 
            'startsWith' | 'endsWith' | 'matches' | 'in' | 'hasLength' | 
            'isArray' | 'isObject' | 'isString' | 'isNumber';
  value?: unknown;                             // Comparison value for operators
}
```

#### The validateOnInit Parameter

The `validateOnInit` parameter (boolean, default: `true`) runs the engine's validator over the flow set when the engine is constructed. Its findings are logged; the constructor does not throw on them.

**What the validator checks:**
- **Flow structure**: every flow has an `id`, a `name` and a `steps` array; a missing `version` or `description` is a warning
- **Steps**: every step has an `id`, a known `type` and the fields its type requires, and carries no field of another type
- **Tools**: every CALL-TOOL step names a tool in the registry (by `id`) and supplies the arguments its schema requires
- **Flow parameters**: unique names and well-formed enums
- **Variables**: every name read inside a `{{template}}` and every SWITCH `variable` is declared by the flow, created by an earlier step, or provided by the engine
- **Sub-flows**: every FLOW step's target exists, checked with everything it calls
- **Flow traps**: flows that can call each other forever without asking the user anything

An expression written without `{{ }}`, such as a CASE condition, is not checked: a mistake in it appears when it runs.

**Reading the result:** run the same checks yourself and fail a build on an error:

```javascript
const result = engine.validateAllFlows();
if (result.totalErrors > 0) {
  // e.g. CALL-TOOL step "pay" in flow "ProcessPayment" references unknown tool: PaymentGateway
  throw new Error(result.summary.errors.join('\n'));
}
```

**Best Practices:**
- Keep `validateOnInit: true` in development to catch issues early
- In production, set it to `false` when every release validates the flow set beforehand

### Integration Pattern: The updateActivity() Method

The engine integrates with host systems through the **`updateActivity()`** method, which handles the complete intent detection and execution cycle:

#### Step-by-Step Usage Process

0. **Initialize Engine**: Set up the WorkflowEngine with your configurations
1. **Initialize Session**: Create a session context for conversation management
2. **Create ContextEntry**: Format user input as a ContextEntry object  
3. **Call updateActivity()**: Pass the ContextEntry and session context to the engine
4. **Handle Response**: Process the workflow result or continue with regular conversation

#### Engine Initialization
```javascript
import { WorkflowEngine } from 'jsfe';

// Initialize the engine (one instance handles one turn at a time)
const engine = new WorkflowEngine(logger, aiCallback, flowsMenu, toolsRegistry, APPROVED_FUNCTIONS, globalVariables, true, 'en', 2000); // 2 second timeout for AI calls
```

A host that builds an engine per request can compile the flow set once with `prepareFlowSet(flowsMenu, toolsRegistry)` and
pass the result in place of the flows, with `[]` for the tools.

#### Session Initialization
```javascript
// Initialize the session (typically done once per session when supporting multiple user sessions)
let sessionContext = engine.initSession('test-user', 'test-session');
/*
  Persist the returned context with the conversation and pass it to every engine.updateActivity() call.
  It is plain JSON-safe data: save it after each call and load it before the next.
*/
```

#### Create ContextEntry
```javascript
const contextEntry = {
  role: 'user',
  content: input,
  timestamp: Date.now()
};
```

#### Call updateActivity()
```javascript
sessionContext = await engine.updateActivity(contextEntry, sessionContext);

// A response means a flow handled the message: do not proceed to your normal handling
if (sessionContext.response) {
  return sessionContext.response;
}
```

`response` is `null` when no flow matched, and an empty string when a flow ended and handed the turn back to the host
(`RETURN ''`). In both cases the host answers.

#### Integration Example
```javascript
async function handleUserInput(input, sessionContext) {
  // Try the workflow engine first
  try {
    sessionContext = await engine.updateActivity({
      role: 'user',
      content: input,
      timestamp: Date.now()
    }, sessionContext);
  } catch (error) {
    // JSFEExecutionError: a running flow failed. Anything else: intent detection failed (e.g. an AI timeout).
    console.error(error);
    return { reply: "Sorry, something went wrong. Please try again.", sessionContext };
  }
  
  if (sessionContext.response) {
    return { reply: sessionContext.response, sessionContext }; // Engine handled the request
  }

  // Handle as regular conversation
  const reply = await generateAIResponse(input);
  
  // Update engine with assistant response for context
  sessionContext = await engine.updateActivity({
    role: 'assistant', 
    content: reply,
    timestamp: Date.now()
  }, sessionContext);

  return { reply, sessionContext }; // The caller persists sessionContext
}
```

#### What Else updateActivity() Returns

Besides `response`, the returned session carries one-shot fields. They are reset at the start of
every `updateActivity` call, so they describe that call only; read them before the next one.

- **`lastTurnToolCalls`**: every tool call this call **attempted**, as
  `{ tool, implementation, transactionId, at }`. A record is written before the tool is invoked,
  including retries and calls that then throw or time out, because those may still have taken
  effect remotely. It covers every `CALL-TOOL` step (local and HTTP). It does **not** cover
  `APPROVED_FUNCTIONS` called from templates, `SET` values or conditions, so anything with an
  external side effect must be a `CALL-TOOL` step. A call refused before invocation (argument
  validation, rate limiting) is not recorded.
- **`lastFlowOutcome`**: `{ flowName, outcome, reason?, endedBy }` when a flow that declared an
  `outcome` terminated during this call (see
  [Declaring How a Flow Ended](#declaring-how-a-flow-ended-outcome-and-reason)). Use it to run a
  recovery turn after an `"unresolved"` ending.
- **`lastTurnDispatch`**: `{ fromFlow, matchedFlow }` when a
  [DISPATCH](#dispatch-steps---hand-the-input-back-to-intent-detection) step ended the flows during this call.

#### Host Responsibilities: Tool Calls, Cancellation and Concurrency

A `CALL-TOOL` step can act in the outside world: charge a card, send an SMS. The session
`updateActivity` returns is the only record that it already ran. Getting the rules below wrong lets a
flow repeat an action the user asked for once: a host that cancels a turn while a charge is in
flight and restores the pre-turn session charges the card again at the user's next "confirm"
(`tests/host-tool-calls.test.mjs` reproduces it).

1. **Never restore a pre-turn session after the turn attempted a tool.** Discard or roll back a
   turn's session only when its `lastTurnToolCalls` is empty. Otherwise persist exactly the session
   `updateActivity` returned, even if its reply is never delivered.
2. **A cancelled turn is still running; wait for it.** Cancelling on the host side does not stop
   the engine or a tool it is calling. Always `await` the in-flight `updateActivity` before
   persisting or discarding the session, or passing it to another call.
3. **One `updateActivity` at a time per conversation, and per engine instance.** Serialize per
   conversation (a lock or a queue). A newer turn should wait for an older turn to finish, not
   proceed after a fixed timeout.
4. **Make external side effects idempotent.** For actions that must never repeat, such as payments,
   pass an idempotency key to the external service. That covers a host process that dies after the
   tool took effect but before the session was persisted.

```javascript
const before = structuredClone(session);
// Awaited even when the turn is being cancelled: the engine and its tools keep running.
const after = await engine.updateActivity({ role: 'user', content: input, timestamp: Date.now() }, session);

if (turnWasCancelled && after.lastTurnToolCalls.length === 0) {
  session = before;      // nothing happened in the world: safe to discard an unheard prompt
} else {
  session = after;       // a tool may have run: keep the record of it
}
await persist(session);
```

#### The `JSFEActiveFlowEmptyResponse` Error

If a flow is still active but its last step produced no output and was not a `RETURN`, the engine
is in a state it should never produce. `updateActivity` repairs it: it resets the flow stacks (cargo
and global variables are kept) and clears pending messages, so the next turn starts with fresh
intent detection. It then throws an error whose `name` is `JSFEActiveFlowEmptyResponse`, so the host
can log or record it. The state is already self-healed, so no rollback is needed. A deliberate
`RETURN ''`, which ends every flow and hands the turn to the host, is not flagged.

## Critical Session Management Patterns

### Understanding Session Context Updates

The session context holds everything the engine knows about a conversation: active flows, their variables, `cargo` and the language. `updateActivity()` updates it and returns it. Capture what it returns and persist that, so the next turn, often in another process, continues from it.

#### ❌ Common Mistake - Not Updating Session Reference
```javascript
// WRONG - the returned context is dropped, so the store keeps the session as it was before the turn
const sessionContext = await loadSession('session-456');

await engine.updateActivity(userEntry, sessionContext);
// The next turn loads a session in which this one never happened: the flow asks again, or acts twice
```

#### ✅ Correct Pattern - Always Update Session Reference
```javascript
// CORRECT - Session state maintained properly
let sessionContext = engine.initSession('user-123', 'session-456');

// Always capture the returned session context
sessionContext = await engine.updateActivity(userEntry, sessionContext);

// Check for workflow response
if (sessionContext.response) {
  return sessionContext.response;
}

// ... your normal processing

// Record the response of your normal processing in the session
sessionContext = await engine.updateActivity(assistantEntry, sessionContext);
await saveSession('session-456', sessionContext);
```

### Session Isolation for Multiple Users

When handling multiple users or sessions, ensure complete isolation:

```javascript
// Maintain session per user/conversation
const userSessions = new Map();

async function handleUserMessage(userId, sessionId, message) {
  // Get or create session for this user
  const sessionKey = `${userId}-${sessionId}`;
  let sessionContext = userSessions.get(sessionKey);
  
  if (!sessionContext) {
    sessionContext = engine.initSession(userId, sessionId);
  }
  
  // Process message and update session
  sessionContext = await engine.updateActivity({
    role: 'user',
    content: message,
    timestamp: Date.now()
  }, sessionContext);
  
  // Store updated session
  userSessions.set(sessionKey, sessionContext);
  
  // Return response if workflow was triggered
  if (sessionContext.response) {
    return sessionContext.response;
  }
  
  // Handle normal conversation
  const reply = await generateAIResponse(message);

  // Update engine with assistant response for context
  sessionContext = await engine.updateActivity({
    role: 'assistant', 
    content: reply,
    timestamp: Date.now()
  }, sessionContext);
  userSessions.set(sessionKey, sessionContext);
  return reply;
}
```

### Session Cargo: Dynamic Data Management

Each session context includes a `cargo` property for dynamic, session-specific data sharing between your application and workflows:

```javascript
// Initialize session
let sessionContext = engine.initSession('user-123', 'session-456');

// Set dynamic session data before or during conversation
sessionContext.cargo.userProfile = {
  name: 'Alice Johnson',
  accountType: 'premium',
  lastLogin: new Date().toISOString()
};

sessionContext.cargo.currentOrder = {
  id: 'ORD-789',
  items: 3,
  total: 249.99,
  status: 'in_cart'
};

sessionContext.cargo.conversationState = {
  topic: 'billing_inquiry',
  priority: 'high',
  agentRequired: false
};

// Workflows can access cargo data in any step
// Flow example:
// { type: "SAY", value: "Hello {{cargo.userProfile.name}}! Your order {{cargo.currentOrder.id}} is ready." }

// Update cargo during conversation as needed
async function updateUserContext(userId, sessionContext) {
  // Fetch fresh user data from your system
  const userProfile = await getUserProfile(userId);
  const currentOrder = await getCurrentOrder(userId);
  
  // Update session cargo with fresh data
  sessionContext.cargo.userProfile = userProfile;
  sessionContext.cargo.currentOrder = currentOrder;
  
  return sessionContext;
}

// Example: Update cargo before processing user message
sessionContext = await updateUserContext('user-123', sessionContext);
sessionContext = await engine.updateActivity(userEntry, sessionContext);
```

**Cargo Use Cases:**
- **User Context**: Profile data, preferences, account status
- **Transaction State**: Current orders, cart contents, payment status  
- **Conversation Data**: Topic tracking, escalation flags, temporary values
- **Application State**: Feature flags, permissions, session metadata

### Test Suite Session Management

When creating test suites, **create fresh sessions for each test** to prevent contamination:

```javascript
// ❌ Wrong - Shared session causes test failures
const globalSession = engine.initSession('test-user', 'test-session');

for (const testCase of testCases) {
  // A flow left open by one test swallows the first message of the next
  await runTest(testCase, globalSession);
}

// ✅ Correct - Fresh session per test
for (let i = 0; i < testCases.length; i++) {
  const testCase = testCases[i];
  
  // Create fresh session for each test
  let sessionContext = engine.initSession('test-user', `test-session-${i+1}`);
  
  await runTest(testCase, sessionContext);
}

async function runTest(inputs, sessionContext) {
  for (const input of inputs) {
    // Always update session context in tests
    sessionContext = await engine.updateActivity({
      role: 'user',
      content: input,
      timestamp: Date.now()
    }, sessionContext);
    
    if (sessionContext.response) {
      console.log('Test Response:', sessionContext.response);
    }
  }
}
```

## Engine Behavior and Intelligence

### Intent Detection

When no flow is active, each user message goes through intent detection: it either starts one primary flow, with the
parameters it supplied, or starts none and the host answers. There is no confirmation step; a flow that needs one asks for it.

### Context Awareness

Detection reads more than the message itself:

- **Conversation**: The last user and assistant messages, so report the host's replies with `role: 'assistant'`
- **Workflow State**: The active flow's position and variables
- **Session Variables**: `cargo` and the session language, kept across flows
- **Global Variables**: Shared by every session of the engine

### Interruption and Resumption

While a flow marked `interruptable: true` is active, a message that asks for another primary flow starts it; the first flow
is kept and resumes, with its variables, when the new one completes. A flow without the flag keeps the turn. See
[Chapter 5](#chapter-5-flow-interruption-and-resumption).

## Security and Control

### Controlled Tool Execution

- **Pre-approved Functions**: Only registered functions can be executed
- **Parameter Validation**: Tool arguments are checked against the tool's JSON Schema when `ajv` is installed (Node)
- **Rate Limiting**: An optional limit per user and tool, counted in the process's memory
- **Audit Logging**: `[AUDIT]` lines at `info` level for tool calls, flow starts and flow exits

### Expression Security

Expressions run in a QuickJS sandbox, never in the host's own JavaScript realm. An expression reaches only its variables, the
session data, `APPROVED_FUNCTIONS` and standard built-ins such as `Math`, `Date` and `JSON`: no `process`, `require` or
`fetch`. A caller's input is a value in a variable, never part of an expression. Approved functions run in the host, so
they are the trust boundary. Design: [expression-sandbox-design.md](docs/expression-sandbox-design.md).

## Benefits of the Flow Engine Approach

### For Developers
- **Reduced Complexity**: Declarative workflow definitions vs. imperative code
- **Reliable Execution**: Predictable, testable workflow behavior
- **Security by Design**: Built-in security controls and validation
- **Host Independence**: Works with any conversational platform

### For Organizations
- **Consistent Experiences**: Standardized workflow execution across platforms
- **Traceability**: Audit log lines for tool calls and flow starts and exits
- **Cost Effective**: Reduce development time for conversational workflows

### For Users
- **Natural Interactions**: Express intent naturally, get reliable results
- **Context Preservation**: Workflows remember previous interactions
- **Error Recovery**: Flows declare what to say and do when a step fails
- **Multi-language Support**: Workflows adapt to user language preferences

---

# Chapter 1: CALL-TOOL Support: Complete Integration Guide

## Overview

A CALL-TOOL step connects a workflow to your systems: a local function or an HTTP API. The tool is declared once in the tools registry; any flow calls it by id, stores its result in a variable, and declares what happens when it fails.

## Core Concepts

### What is a CALL-TOOL Step?

A `CALL-TOOL` step in your workflow executes external tools, whether they are:
- **Local Functions**: Pre-approved JavaScript functions
- **HTTP APIs**: Web services, with authentication and response mapping
- **Mock Tools**: Canned replies for development and testing

### Basic Syntax

```javascript
{
  id: "my-tool-step",
  type: "CALL-TOOL",
  tool: "ToolRegistryId",          // The tool's id
  variable: "resultVariableName",  // Optional: store result in variable
  args: {                          // Optional: explicit arguments
    param1: "value1",
    param2: "{{variable}}"         // Template interpolation supported
  },
  onFail: {                        // Optional: error handling
    id: "my-tool-failed",
    type: "SAY",
    value: "Sorry, that did not work."
  }
}
```

## Tool Registry Configuration

### Tool Registry Structure

Every tool must be registered in the `toolsRegistry` with this structure:

```javascript
{
  id: "UniqueToolId",              // Required: the name CALL-TOOL steps use
  name: "Human Readable Name",     // Required: display name
  description: "Tool description", // Required: what the tool does
  
  // OpenAI Function Calling Standard Schema
  parameters: {
    type: "object",
    properties: { /* parameter definitions */ },
    required: ["param1", "param2"],
    additionalProperties: false
  },
  
  // Implementation details
  implementation: { /* implementation config */ },
  
  // Optional: rate limit
  security: { rateLimit: { requests: 10, window: 60000 } },
  
  // Optional: API authentication
  apiKey: "bearer-token-here",

  // Optional: output contract, a JSON Schema of the result the flow receives
  returns: { /* see "Output Contract: returns" */ }
}
```

## Implementation Types

### 1. Local Function Implementation

Execute pre-approved JavaScript functions:

```javascript
{
  id: "VerifyAccountTool",
  name: "Verify Account",
  description: "Validates customer account number and status",
  
  parameters: {
    type: "object",
    properties: {
      accountNumber: {
        type: "string",
        description: "Customer account number (6-12 digits)",
        pattern: "^[0-9]{6,12}$"
      }
    },
    required: ["accountNumber"],
    additionalProperties: false
  },
  
  implementation: {
    type: "local",
    function: "verifyAccount",    // Function name in APPROVED_FUNCTIONS
    timeout: 5000,                // Optional: default 5000
    retries: 2                    // Optional: retries after any error, default 0
  },
  
  security: {
    rateLimit: { requests: 10, window: 60000 }
  }
}
```

**Setting up Local Functions:**

```javascript
const APPROVED_FUNCTIONS = {};

// With parameters of type "object", the function receives one object
async function verifyAccount(args) {
  const { accountNumber } = args;
  // Your verification logic here
  return {
    accountNumber,
    status: "verified",
    accountType: "checking",
    balance: 1234.56
  };
}

// Register the function
APPROVED_FUNCTIONS['verifyAccount'] = verifyAccount;

// Pass the registry to the engine
const engine = new WorkflowEngine(hostLogger, aiCallback, flowsMenu, toolsRegistry, APPROVED_FUNCTIONS);
```

A function fails the step by **throwing**. A returned object, `{ success: false }` included, is a result: the flow
continues and reads it.

### 2. HTTP API Implementation

Call external REST APIs:

```javascript
{
  id: "ListOrders",
  name: "List Orders",
  description: "Lists a customer's orders",
  
  parameters: {
    type: "object",
    properties: {
      customerId: { type: "string", description: "Customer identifier" },
      status: { type: "string", enum: ["open", "shipped"], description: "Order status" }
    },
    required: ["customerId"],
    additionalProperties: false
  },
  
  implementation: {
    type: "http",
    url: "https://api.example.com/customers/{customerId}/orders", // URL with path parameters
    method: "GET",                     // Default: POST
    pathParams: ["customerId"],        // Arguments substituted into the URL
    customQuery: "version=2",          // Fixed query string
    timeout: 5000,                     // Default: 20000
    retries: 2,                        // Default: 0
    retryDelay: 1000,                  // Between retries; default: 1s, 2s, 4s, ...
    acceptStatus: [404],               // Optional: these statuses are answers, not failures
    headers: {                         // Static headers
      "Accept": "application/json",
      "X-Client-Version": "1.0.0"
    },
    responseMapping: {                 // Optional: see Response Mapping
      type: "object",
      mappings: { orders: "data.orders", error: "message" }
    }
  },
  
  // Sent as "Authorization: Bearer ..."
  apiKey: "your-bearer-token"
}
```

A 2xx reply is the tool's result; any other status fails the step unless `acceptStatus` lists it. `retries` covers
timeouts, network errors and failed statuses other than 401 and 403, so set it only on calls that are safe to repeat.

### 3. Mock Implementation

For testing and development, `type: "mock"` returns `mockResponse` without a network call. A `responseMapping` applies to
it as to an HTTP reply:

```javascript
{
  id: "MockWeatherTool",
  name: "Mock Weather Tool",
  description: "Returns mock weather data for testing",
  
  parameters: {
    type: "object",
    properties: {
      q: { type: "string", description: "City name" }
    },
    required: ["q"]
  },
  
  implementation: {
    type: "mock",
    mockResponse: {
      location: { name: "San Francisco", country: "United States" },
      current: { temp_c: 22, condition: "Partly cloudy", humidity: 65 }
    }
  }
}
```

To return different replies, key `mockResponse` by name and pass the name in an argument called `testType`.

## Argument Generation and Validation

### Automatic Argument Generation

Give a CALL-TOOL step its `args` whenever you know them. A step without `args` gets them from, in order:

1. **Flow Variables** whose names match the tool's parameters exactly
2. **Simple patterns** in the user's last input (a city, an account number, an amount)
3. **The AI**, which extracts them from the conversation

### Explicit Arguments

You can provide explicit arguments in the step definition:

```javascript
{
  id: "orders-step",
  type: "CALL-TOOL",
  tool: "ListOrders",
  variable: "orders",
  args: {
    customerId: "{{cargo.customerId}}", // Template interpolation
    status: "open"                      // Static value
  }
}
```

### Template Interpolation in Arguments

Inside `args`, `{{ }}` takes a variable or a path, **not an expression**:

```javascript
{
  args: {
    accountNumber: "{{accountInfo.id}}",
    items: "{{cart.items}}",                  // Arrays, objects and numbers keep their type
    note: "Order for {{accountInfo.name}}"    // Mixed with text, the result is a string
  }
}
```

To pass a computed value, compute it in a [SET step](#set-steps---variable-assignment-and-calculations) first. A SAY-GET
answer is text: convert it before passing it to a parameter of type `number`:

```javascript
[
  { id: "ask", type: "SAY-GET", variable: "amount_text", value: "How much would you like to pay?" },
  { id: "to_number", type: "SET", variable: "amount", value: "Number(amount_text.replace(/[^0-9.]/g, ''))" },
  { id: "pay", type: "CALL-TOOL", tool: "PaymentProcessor", variable: "payment_result", args: { amount: "{{amount}}" } }
]
```

### Argument Validation

Before the call, the arguments are validated against the tool's `parameters` (types, patterns, ranges, required fields). An argument that fails validation fails the step like any other error: the tool is not called, and `onFail` runs. Values are not converted, so `"12"` is not a `number`. Validation needs the optional `ajv` package (and `ajv-formats` for `format`); without it, as in a browser, arguments are not checked.

## Response Mapping and Data Transformation

`implementation.responseMapping` shapes an HTTP or mock reply before the flow sees it. Every path reads the **reply itself**,
never another mapped field. If a mapping throws, the unmapped reply is returned and the error is logged.

The five mapping types:

| `type` | Produces | Use it to |
|---|---|---|
| `object` | An object | Rename and restructure fields |
| `jsonPath` | An object | Extract fields, each with a path, a transform and a fallback; a dotted key builds a nested object |
| `array` | An array | Filter, sort, page and map a list |
| `template` | A string | Write text from the reply |
| `conditional` | Whatever the chosen mapping produces | Pick a mapping by the reply's content |

Paths are dotted, with array indexes and lengths: `customer.name`, `items[0].sku`, `items.length`. `$args.name` reads an
argument of the call.

### Transform Types Overview

| Category | Transform types | Options |
|----------|----------------|---------|
| **Arithmetic** | `add`, `subtract`, `multiply`, `divide`, `percentage` | `addend`, `subtrahend`, `multiplier`, `divisor` (for `percentage`, the whole), each with `precision` |
| **Rounding** | `abs`, `round`, `floor`, `ceil` | none; `round` gives a whole number |
| **Arrays** | `sum`, `average`, `count`, `min`, `max` | `field` for arrays of objects; `precision` for `average` |
| **Dates** | `currentYear`, `yearDifference`, `date` | `fromYear`; `date` returns an ISO string, and the current time when the value is not a date |
| **Text** | `toUpperCase`, `toLowerCase`, `trim`, `concat`, `replace`, `regex`, `substring`, `split`, `join`, `template` | `prefix`, `suffix`, `pattern`, `replacement`, `flags`, `group`, `start`, `end`, `delimiter`, `index`, `template` |
| **Numbers from text** | `parseInt`, `parseFloat` | `fallback` |
| **Choice** | `default`, `conditional` | `value`; `condition`, `trueValue`, `falseValue` |

Options are fixed values. To combine reply fields with flow variables, or one mapped field with another, use a SET step
after the call.

### Mathematical Operations

```javascript
responseMapping: {
  type: "object",
  mappings: {
    "price_with_tax": {
      path: "base_price",
      transform: { type: "multiply", multiplier: 1.08, precision: 2 }
    },
    "amount": {
      path: "amount_cents",
      transform: { type: "divide", divisor: 100, precision: 2 }   // Cents to dollars
    },
    "percent_used": {
      path: "credit.used",
      transform: { type: "percentage", divisor: 5000, precision: 1 }  // Of a 5000 limit
    },
    "total_revenue": {
      path: "sales",
      transform: { type: "sum", field: "amount" }      // Sum of sales[].amount
    },
    "average_rating": {
      path: "reviews",
      transform: { type: "average", field: "rating", precision: 1 }
    },
    "product_count": {
      path: "inventory.length"
    }
  }
}
```

### Conditional Values

```javascript
responseMapping: {
  type: "object",
  mappings: {
    "office_type": {
      path: "company.locations.length",
      transform: {
        type: "conditional",
        condition: { field: "value", operator: "greaterThan", value: 1 },  // "value" is the value at path
        trueValue: "Multi-location company",
        falseValue: "Single location"
      }
    },
    "years_in_business": {
      path: "company.founded_year",
      transform: { type: "yearDifference" }            // Current year minus the value
    }
  }
}
```

### Templates and Lists

A `template` mapping repeats a block for each item of an array. Inside the block, `{{field}}` reads a field of the item,
`{{@index}}` is its position (from 0) and `{{#unless @last}}` separates items. Each blocks do not nest:

```javascript
responseMapping: {
  type: "template",
  template: "{{company.name}} has {{locations.length}} offices: {{#each locations}}{{city}}{{#unless @last}}, {{/unless}}{{/each}}"
}
```

An `array` mapping returns the items themselves:

```javascript
responseMapping: {
  type: "array",
  source: "data.orders",
  filter: { field: "status", operator: "equals", value: "open" },
  itemMapping: {
    type: "object",
    mappings: { "number": "order_number", "total": "total_price", "created": "created_at" }
  },
  sort: { field: "created", order: "desc" },   // A mapped field, compared as text: fits names and ISO dates
  limit: 5,
  fallback: []
}
```

### Conditional Mapping

```javascript
responseMapping: {
  type: "conditional",
  conditions: [
    {
      if: { field: "status", operator: "equals", value: "success" },
      then: {
        type: "object",
        mappings: {
          "success": { path: "ok", fallback: true },
          "id": "data.user.id",
          "email": "data.user.email"
        }
      }
    }
  ],
  else: {
    type: "object",
    mappings: {
      "success": { path: "ok", fallback: false },
      "error": { path: "message", fallback: "Unknown error" }
    }
  }
}
```

### Complete Support Ticket Example with Cargo

This example uses session cargo for dynamic data in a support ticket workflow:

```javascript
const supportTicketFlow = {
  id: "support-ticket-with-cargo",
  name: "SupportTicketCreation",
  version: "1.0.0",
  primary: true, // User-facing entry point flow
  prompt: "Create a support ticket",
  description: "Open a support ticket for a technical issue",
  steps: [
    { 
      id: "hello",
      type: "SAY", 
      value: "Hello {{cargo.userProfile.name}}! I'll help you create a {{cargo.userProfile.supportTier}} support ticket." 
    },
    { 
      id: "ask_issue",
      type: "SAY-GET", 
      variable: "issue_description", 
      value: "Please describe your technical issue:" 
    },
    {
      id: "create_ticket",
      type: "CALL-TOOL",
      tool: "CreateSupportTicket",
      variable: "ticket_result",
      args: {
        customer_name: "{{cargo.userProfile.name}}",
        customer_email: "{{cargo.userProfile.email}}",
        priority: "{{cargo.userProfile.supportTier}}",
        description: "{{issue_description}}"
      },
      onFail: {
        id: "ticket_unavailable",
        type: "RETURN",
        value: "'Sorry, I could not reach the ticket system. Please try again later.'"
      }
    },
    {
      id: "report",
      type: "SWITCH",
      variable: "ticket_result.success",
      branches: {
        "true": {
          id: "created",
          type: "SAY",
          value: "Ticket {{ticket_result.ticket.id}} was created. We'll contact you at {{cargo.userProfile.email}}."
        },
        "default": {
          id: "not_created",
          type: "SAY", 
          value: "I could not create the ticket: {{ticket_result.error}}."
        }
      }
    }
  ]
};
```

```javascript
// The conversation handler sets the cargo before the turn
async function handleUserMessage(userId, message, sessionContext) {
  // e.g. { name: 'Sarah Chen', email: 'sarah.chen@example.com', supportTier: 'priority' }
  sessionContext.cargo.userProfile = await fetchUserProfile(userId);
  
  sessionContext = await engine.updateActivity({
    role: 'user',
    content: message,
    timestamp: Date.now()
  }, sessionContext);
  
  return sessionContext; // sessionContext.response holds the flow's reply, if any
}
```

## Error Handling

### OnFail Handlers

A tool step fails when its function throws, its request fails or times out, or its arguments do not validate. `onFail` is
the step to run then. The error text is in the CALL-TOOL step's own `variable`:

```javascript
{
  id: "risky-tool-step",
  type: "CALL-TOOL",
  tool: "ExternalAPI",
  variable: "api_result",   // On failure: the error text, e.g. "Request timeout after 5000ms"
  onFail: {
    id: "api-failed",
    type: "SAY",
    value: "Sorry, the service is temporarily unavailable."
  }
}
```

After a `SAY` handler the flow **continues with the next step**. When the rest of the flow needs the result, end it with a
`RETURN` handler or hand over to a recovery flow.

### Advanced OnFail with CallType

```javascript
{
  onFail: {
    id: "recover",
    type: "FLOW",
    value: "error-recovery-flow",
    callType: "call"    // Options: "call", "replace", "reboot"
  }
}
```

**CallType Options:**
- `"replace"` (default for `onFail`): The recovery flow takes the current flow's place; the current flow's remaining steps do not run
- `"call"`: The recovery flow runs, then the current flow continues with its next step. It works on a copy of the variables, so what it sets does not come back
- `"reboot"`: Clear all flows and start fresh with the onFail flow (SAY output accumulated before the failure is delivered with the onFail flow's output; `discardSay: true` on the onFail step drops it)

### Without an OnFail Handler

Give every CALL-TOOL step an `onFail`. Without one:

- A timeout, a network error or a status 408, 409, 500, 502, 503 or 504 is **retried up to 2 more times**, so a tool with a
  side effect may act more than once
- After that, or on any other error, the flow's remaining steps are cancelled and the user is **not told why**

## Security Features

### Authentication Support

```javascript
// Bearer token: "Authorization: Bearer your-bearer-token"
{
  apiKey: "your-bearer-token"
}

// Basic authentication
{
  implementation: {
    basicAuth: { username: "user", password: "password" }
  }
}

// API key in a header of its own
{
  implementation: {
    apiKeyHeader: { name: "X-API-Key", value: "your-api-key" }
  }
}

// HMAC signature over chosen arguments, joined with "|"
{
  implementation: {
    hashAuth: {
      secret: "shared-secret",
      fields: ["orderId", "customer.id"],
      algorithm: "sha256",      // or sha1, sha512
      encoding: "hex",          // or base64
      location: "header",       // otherwise the signature is added to the arguments
      keyName: "X-Signature"
    }
  }
}
```

These values are sent as written: templates in headers, keys and secrets are not interpolated. Build the tools registry in
your host from your secret store rather than committing credentials with the flow set.

### Rate Limiting

```javascript
{
  security: {
    rateLimit: {
      requests: 10,          // Max requests per user for this tool
      window: 60000          // Time window in milliseconds
    }
  }
}
```

The count is kept in the process's memory. A call over the limit fails the step without calling the tool.

### Approved Functions Registry

Local functions must be pre-approved:

```javascript
const APPROVED_FUNCTIONS = {};
APPROVED_FUNCTIONS['safeFunctionName'] = safeFunctionImplementation;

// Only functions in this registry can be called
```

### Tool Configuration Best Practices

**Validate parameters strictly**
```javascript
parameters: {
  type: "object",
  properties: {
    amount: {
      type: "number",
      minimum: 0.01,
      maximum: 10000
    }
  },
  required: ["amount"],
  additionalProperties: false  // Prevent unexpected parameters
}
```

**Return a small, consistent result**
```javascript
responseMapping: {
  type: "object",
  mappings: {
    "id": "transaction.reference_number",
    "amount": {
      path: "transaction.amount_cents",
      transform: { type: "divide", divisor: 100 }  // Convert cents to dollars
    }
  }
}
```

**Keep retries off for actions that must happen once.** Leave `retries` at 0 for a payment or a message, and pass an
idempotency key the service understands.

## Understanding URL Parameters and Templates

### Two Templating Systems

The engine uses **two templating syntaxes** for different purposes:

1. **`{singleBraces}`** - For URL parameters, filled from the tool's arguments and URL-encoded
2. **`{{doubleBraces}}`** - For flow variables, in a step's `args`

### Path Parameters (`pathParams`)

Path parameters use **single braces `{param}`** to put argument values into the URL, as RESTful APIs need:

1. **Define the URL**: Use `{paramName}` placeholders
2. **List them in `pathParams`**: The arguments to substitute
3. The engine URL-encodes each value and leaves it out of the query string and body. A placeholder with no argument fails the call

The tool declares the placeholder; the step supplies the value:

```javascript
// In the tool
{
  implementation: {
    type: "http",
    url: "https://api.example.com/users/{userId}/orders/{orderId}",
    method: "GET",
    pathParams: ["userId", "orderId"]
  }
}

// In the CALL-TOOL step
{
  args: { userId: "{{currentUser.id}}", orderId: "456" }
}

// With currentUser.id = "123": https://api.example.com/users/123/orders/456
```

Flow variables in double braces also work in `url`, but they bypass parameter validation and may not be encoded as your
API expects. Prefer `{param}`.

### Query Parameters (`queryParams`)

- **GET and HEAD**: Every argument that is not a path parameter becomes a query parameter. `queryParams` is not needed.
- **POST, PUT, PATCH and DELETE**: The arguments listed in `queryParams` go to the query string; the rest form the body.

```javascript
{
  implementation: {
    type: "http",
    url: "https://api.example.com/repos/{owner}/{repo}/issues",
    method: "GET",
    pathParams: ["owner", "repo"]
  }
}

// args: { owner: "acme", repo: "app", state: "open", sort: "updated" }
// https://api.example.com/repos/acme/app/issues?state=open&sort=updated
```

An array argument repeats its parameter (`tags=a&tags=b`); `arrayFormat: "comma"` joins it (`tags=a%2Cb`).

### Custom Query String

For fixed query parameters, regardless of arguments:

```javascript
{
  implementation: {
    type: "http",
    url: "https://wttr.in/{q}",
    method: "GET",
    pathParams: ["q"],
    customQuery: "format=j1"
  }
}

// args: { q: "New York" }
// https://wttr.in/New%20York?format=j1
```

### Request Bodies

`contentType` decides how the body is built from the arguments:

| `contentType` | Body |
|---|---|
| `application/json` (default) | The arguments as JSON |
| `application/x-www-form-urlencoded` | The arguments as form fields |
| `multipart/form-data` | The arguments as form parts |
| `text/plain`, `text/xml`, `application/xml` | The `body` or `data` argument as is |

```javascript
{
  id: "SubmitApplication",
  name: "Submit Application",
  description: "Submits the applicant's details as a form",
  parameters: {
    type: "object",
    properties: {
      full_name: { type: "string", description: "Applicant's full name" },
      email: { type: "string", format: "email", description: "Applicant's email address" }
    },
    required: ["full_name", "email"],
    additionalProperties: false
  },
  implementation: {
    type: "http",
    url: "https://api.example.com/applications",
    method: "POST",
    contentType: "application/x-www-form-urlencoded"
  }
}
```

### Variable Storage

Store tool results for later use:

```javascript
{
  id: "get-account-info",
  type: "CALL-TOOL",
  tool: "GetAccountInfo",
  variable: "accountDetails"    // Store result in this variable
}

// Later in the flow, access with {{accountDetails.balance}}
```

The paths available on the variable are those of the tool's result. When the tool declares a
[`returns`](#output-contract-returns) schema, read them from there.

## Example: Complete Weather Tool Integration

### 1. Tool Registry Definition

```javascript
{
  id: "GetWeather",
  name: "Get Weather Information",
  description: "Fetches current weather information for a given city",
  
  parameters: {
    type: "object",
    properties: {
      q: {
        type: "string",
        description: "City name for weather lookup",
        minLength: 2,
        maxLength: 100
      }
    },
    required: ["q"],
    additionalProperties: false
  },
  
  implementation: {
    type: "http",
    url: "https://wttr.in/{q}",
    method: "GET",
    pathParams: ["q"],
    customQuery: "format=j1",
    timeout: 5000,
    retries: 2,
    
    responseMapping: {
      type: "jsonPath",
      mappings: {
        "location": {
          path: "nearest_area[0].areaName[0].value",
          fallback: "Unknown"
        },
        "temperature": {
          path: "current_condition[0].temp_C",
          transform: { type: "parseInt", fallback: 0 }
        },
        "condition": {
          path: "current_condition[0].weatherDesc[0].value",
          fallback: "Unknown"
        },
        "humidity": {
          path: "current_condition[0].humidity",
          transform: { type: "parseInt", fallback: 0 }
        }
      }
    }
  },
  
  security: {
    rateLimit: { requests: 20, window: 60000 }
  }
}
```

### 2. Flow Step Using the Tool

```javascript
{
  id: "get-weather-step",
  type: "CALL-TOOL",
  tool: "GetWeather",
  variable: "weatherInfo",
  args: {
    q: "{{userCity}}"
  },
  onFail: {
    id: "weather-failed",
    type: "RETURN",
    value: "'Sorry, I could not get the weather for ' + userCity + '. Please try again later.'"
  }
}
```

### 3. Using the Result

```javascript
{
  id: "show-weather",
  type: "SAY",
  value: "The weather in {{weatherInfo.location}} is {{weatherInfo.condition}} with a temperature of {{weatherInfo.temperature}}°C and humidity of {{weatherInfo.humidity}}%."
}
```

## Best Practices

- **Single Responsibility**: Each tool should do one thing well
- **Clear Parameters**: Use descriptive parameter names, descriptions and validation
- **Consistent Responses**: Return the same shape on success and on a business failure (`{ success: false, error }`), and declare it in `returns`
- **Timeouts**: Set a timeout that fits the conversation, shorter on voice
- **Fallback Values**: Provide fallbacks for the mapped fields a flow reads
- **Mocks**: Use mock implementations in development and tests

## Troubleshooting

### Common Issues

1. **Tool Not Found**: The step's `tool` must be the tool's `id`, exactly
2. **Parameter Validation Errors**: Often a string where the schema wants a number; see [Argument Validation](#argument-validation)
3. **The Flow Stops Without a Word**: The tool failed and the step has no `onFail`
4. **Timeout Errors**: Raise `timeout` for slow APIs
5. **Empty Mapped Fields**: Check the path against the raw reply; the mapping reads the reply, not other mapped fields

### Debugging Tips

1. **Enable Logging**: Set the log level to `debug` to see the arguments, the request and the reply
2. **Test in Isolation**: Call the tool from a one-step flow before using it in a long one
3. **Check Results Automatically**: Turn on `engine.validateToolReturns` and `engine.logToolFailures` in development

---

# Chapter 2: Variable Management and Expression System

## Overview

The JavaScript Flow Engine features a **simplified, powerful JavaScript expression evaluator** that handles variable interpolation, mathematical operations, logical expressions, and conditional logic with full JavaScript syntax support. This system  provides reliable expression evaluation by using native JavaScript execution within a security framework.

## Core Concepts

### Variable Scope and Storage

Variables in the workflow engine operate at multiple scopes:

- **Flow Variables**: Stored in `flowFrame.variables` - persistent throughout the flow execution
- **Step Variables**: Created by individual steps (tool results, user inputs)
- **Session Variables**: Provided by the engine (`cargo`, `userInput`, `lastUserInput`, `userId`, `sessionId`, `flowName`, `language`)
- **Context Variables**: Derived from conversation history and context stack

### Simplified Expression System

The engine uses a **single, powerful JavaScript evaluator** that provides 100% compatibility with JavaScript expressions inside a sandbox that reaches only the variables and functions shared with it.

- **Direct JavaScript Evaluation**: All expressions are evaluated as native JavaScript
- **Type Preservation**: Single expressions like `{{count + 1}}` preserve their JavaScript types
- **Template Interpolation**: String templates like `"Count: {{count + 1}}"` handle string conversion
- **No Complex Parsing**: Eliminates the complexity and edge cases of custom expression parsers
- **Full Compatibility**: All standard JavaScript operators, precedence, and semantics supported

### Template Interpolation Syntax

The engine uses **double braces `{{expression}}`** for variable/expression interpolation with two distinct behaviors:

**Single Expression Mode** (preserves JavaScript types):
```javascript
// These return native JavaScript types - numbers stay numbers, booleans stay booleans
"{{attempt_count + 1}}"                        // Returns number: 2
"{{age >= 18 && verified}}"                    // Returns boolean: true
"{{user_data.profile}}"                        // Returns object: {...}
```

**Template String Mode** (converts to strings):
```javascript
// These are string templates with embedded expressions converted to strings
"Attempt {{attempt_count + 1}} of {{max_attempts}}"    // Returns string: "Attempt 2 of 3"
"Welcome {{user.name}} (Status: {{verified ? 'OK' : 'Pending'}})"
"Total: ${{(price * quantity).toFixed(2)}}"
```

## Expression Types and Syntax

### Simplified JavaScript Evaluation

The workflow engine evaluates expressions as standard JavaScript in a QuickJS sandbox:

- **Native JavaScript**: All expressions are evaluated as standard JavaScript code
- **Type Preservation**: Single expressions preserve their native JavaScript types
- **Template Conversion**: String templates handle automatic type conversion for interpolation
- **Full Operator Support**: All JavaScript operators, precedence, and semantics supported
- **Access Safety**: Only variables and functions explicitly shared are accessible

### Expression Examples

```javascript
// ✅ ALL SUPPORTED - Full JavaScript syntax
"{{userName}}"                                 // Variable access
"{{user.profile.email}}"                       // Object property access
"{{items[0].name}}"                            // Array/object indexing
"{{age >= 18 && verified}}"                    // Logical expressions  
"{{price * quantity + tax}}"                   // Mathematical operations
"{{status || 'Unknown'}}"                      // Nullish/falsy fallbacks
"{{balance > 1000 ? 'Premium' : 'Standard'}}"  // Ternary conditionals
"{{Math.round(average)}}"                      // Method calls
"{{new Date().getFullYear()}}"                 // Constructor calls
```

### Key Behavioral Differences

**Single Expression (Type Preserving)**:
```javascript
// In SET steps or other contexts expecting native values
{ type: "SET", variable: "count", value: "{{attempt_count + 1}}" }
// Result: count = 2 (number), not "2" (string)

{ type: "SET", variable: "isEligible", value: "{{age >= 18 && verified}}" }  
// Result: isEligible = true (boolean), not "true" (string)
```

**Template String (String Converting)**:

```javascript  
// In SAY steps or other string contexts
{ type: "SAY", value: "Attempt {{attempt_count + 1}} of {{max_attempts}}" }
// Result: "Attempt 2 of 3" (string)

{ type: "SAY", value: "Status: {{verified ? 'Verified' : 'Pending'}}" }
// Result: "Status: Verified" (string)
```

## Security Features

### JavaScript Evaluation

Expressions run in a QuickJS sandbox that reaches flow and session variables, `APPROVED_FUNCTIONS` and JavaScript built-ins, and nothing of the host (see [expression-sandbox-design.md](docs/expression-sandbox-design.md)). A caller's input is a value in a variable, never part of an expression.

```javascript
{{userName}}                                 // Variable access
{{age >= 18 && verified}}                    // Logical operators
{{price * quantity + tax}}                   // Arithmetic
{{status || 'default'}}                      // Defaults
{{items.length > 0 ? 'Has items' : 'Empty'}} // Ternary conditionals
{{Math.round(average)}}                      // Built-ins
```

## Advanced Expression Features

### Type Preservation Examples

Single expressions preserve JavaScript types:

```javascript
// SET steps preserve native types
{ type: "SET", variable: "attempt_count", value: "{{attempt_count + 1}}" }
// Result: attempt_count = 2 (number)

{ type: "SET", variable: "is_eligible", value: "{{age >= 18 && verified}}" }  
// Result: is_eligible = true (boolean)

{ type: "SET", variable: "user_profile", value: "{{api_response.user}}" }
// Result: user_profile = {name: "John", ...} (object)
```

### Template String Examples  

String templates automatically convert embedded expressions to strings:

```javascript
// SAY steps with templates create strings
{ type: "SAY", value: "Attempt {{attempt_count + 1}} of {{max_attempts}}" }
// Result: "Attempt 2 of 3"

{ type: "SAY", value: "Welcome {{user.name}} ({{verified ? 'Verified' : 'Pending'}})" }
// Result: "Welcome John (Verified)"
```

### Variable Access

```javascript
// Deep object traversal
{{user.profile.settings.notifications.email}}

// Array access
{{orders.items.length}}
{{user.addresses.primary.zipcode}}

// Complex nested expressions
{{user.account.balance > subscription.plan.price ? 'sufficient' : 'insufficient'}}
```

### Complex Business Logic

```javascript
// Multi-condition eligibility
{{(age >= 21 && creditScore > 650 && income > 30000) || (hasGuarantor && income > 20000)}}

// Dynamic pricing calculations
{{basePrice * quantity * (isMember ? 0.9 : 1.0) * (isHoliday ? 1.1 : 1.0)}}

// Status determination
{{isVerified && !isSuspended && balance > 0 && lastLogin < 90 ? 'active' : 'inactive'}}
```

### User-Defined Approved Functions

Register custom business logic functions for use in expressions:

```javascript
// Example: Register custom functions during engine initialization
const APPROVED_FUNCTIONS = {
  'currentTime': () => new Date().toISOString(),
  'extractCrypto': (text) => (/\b(BTC|ETH)\b/i.exec(text) || [''])[0].toUpperCase(),
  'formatCurrency': (amount, currency) => new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(amount),
  'validateEmail': (email) => /^\S+@\S+\.\S+$/.test(email)
};

// Use in expressions
{{currentTime()}}                               // Current timestamp
{{extractCrypto(userMessage)}}                 // Extract crypto symbols
{{formatCurrency(amount, 'USD')}}              // Format money
{{validateEmail(input) ? 'Valid' : 'Invalid'}} // Email validation
```

---

# Chapter 3: Workflows and Step Types

## Overview

Workflows are the core building blocks of the JavaScript Flow Engine. They define structured, conversational sequences that guide users through specific tasks or processes. This chapter explains what workflows are, how they're structured, and covers all supported step types that enable sophisticated user interactions.

## Understanding Workflows

### What is a Workflow?

A **workflow** is a structured sequence of steps that defines a conversational process between a user and the system. Workflows enable:

- **Guided Conversations**: Step-by-step user interactions
- **Dynamic Content**: Variable-driven responses and branching logic
- **Data Collection**: Gathering and validating user input
- **External Integration**: Calling tools, APIs, and services
- **Complex Business Logic**: Multi-step decision processes

### Workflow Structure

Every workflow is defined as a JSON structure with these key components:

```javascript
{
  id: "payment-workflow",              // Unique workflow identifier
  name: "ProcessPayment",              // Internal name for the workflow
  prompt: "Process a payment",         // Default user-facing description
  prompt_es: "Procesar un pago",       // Spanish description
                                       // prompt_<lang> for any other language
  description: "Handle payment processing with validation and confirmation",
  version: "1.0.0",                   // Version for compatibility
  
  // Workflow execution sequence
  steps: [
    { id: "welcome", type: "SAY", value: "Let's process your payment." },
    { id: "get-amount", type: "SAY-GET", variable: "amount", value: "Enter payment amount:" },
    { id: "validate", type: "CASE", branches: {
      "condition: Number(amount) > 0": { id: "valid", type: "SAY", value: "Thank you." },
      "default": { id: "invalid", type: "RETURN", value: "'Please start again with a valid amount.'" }
    } },
    { id: "process", type: "CALL-TOOL", tool: "PaymentProcessor" },
    { id: "confirm", type: "SAY", value: "Payment of ${{amount}} processed successfully!" }
  ],
  
  // Optional: Initial variable values
  variables: {
    currency: { type: "string", value: "USD" },
    maxAmount: { type: "number", value: 10000 }
  },
  
  // Optional: Workflow metadata
  metadata: {
    riskLevel: "high",
    category: "financial"
  }
}
```

### Workflow Execution Model

Workflows execute using a **stack-based model** that supports:

1. **Linear Execution**: Steps execute sequentially
2. **Branching**: Conditional logic routes to different paths
3. **Sub-workflows**: Calling other workflows as steps
4. **Interruption/Resumption**: Users can switch between workflows and return
5. **Variable Sharing**: Data flows between steps and workflows

### Variable Scope in Workflows

Variables operate at multiple levels:

- **Flow Variables**: Persist throughout the workflow execution
- **Step Variables**: Created by individual steps (user input, tool results)
- **Global Variables**: Shared across all workflows in a session
- **Session Variables**: Persist across workflow executions

## Step Types Reference

### SAY Steps - Display Messages

**Purpose**: Output messages to users with dynamic content support.

```javascript
{
  id: "welcome-message",
  type: "SAY",
  value: "Welcome {{user_name}}! Your balance is ${{account_balance}}.",
  value_es: "¡Bienvenido {{user_name}}! Su saldo es ${{account_balance}}."
}
```

**Key Features:**
- **Template Interpolation**: Use `{{variable}}` for dynamic content
- **Multi-language Support**: Different values per language (value_en, value_es, etc.)
- **Expression Support**: Full mathematical and logical expressions
- **Message Accumulation**: Multiple SAY steps combine into single output until the next wait state (SAY-GET)

**Advanced Examples:**
```javascript
// Conditional messaging with business logic
{
  id: "account-status",
  type: "SAY",
  value: "Account status: {{is_verified && balance > 0 && !is_suspended ? 'Active and ready' : 'Requires attention'}}"
}

// Complex calculations in messages
{
  id: "order-summary",
  type: "SAY",
  value: "Order total: ${{(item_price * quantity) + (shipping_cost) + (tax_rate * item_price * quantity)}}"
}

// Multi-condition personalization
{
  id: "greeting",
  type: "SAY",
  value: "{{timeOfDay === 'morning' ? 'Good morning' : timeOfDay === 'afternoon' ? 'Good afternoon' : 'Good evening'}}, {{user_preferred_name || user_first_name || 'there'}}!"
}
```

### SAY-GET Steps - Interactive Input Collection

**Purpose**: Display a message and collect user input, storing it in a variable.

```javascript
{
  id: "collect-payment-amount",
  type: "SAY-GET",
  variable: "payment_amount",
  value: "Enter payment amount (minimum ${{min_payment}}, maximum ${{max_payment}}):"
}
```

**Key Features:**
- **Variable Storage**: User input automatically saved to specified variable
- **Dynamic Prompts**: Template interpolation in questions
- **Context Awareness**: Previous conversation affects prompts
- **Validation Ready**: Collected data available for subsequent validation

**Practical Examples:**
```javascript
// Simple data collection
{
  id: "get-name",
  type: "SAY-GET",
  variable: "customer_name",
  value: "Please provide your full name:"
}

// Conditional prompting
{
  id: "get-verification",
  type: "SAY-GET",
  variable: "verification_code",
  value: "{{verification_method === 'sms' ? 'Enter the SMS code:' : 'Enter the email verification code:'}}"
}

// Dynamic prompts with calculations
{
  id: "get-loan-amount",
  type: "SAY-GET",
  variable: "requested_amount",
  value: "Enter loan amount. Based on your {{credit_score}} credit score and {{debt_to_income}}% debt ratio, you qualify for up to ${{max_qualifying_amount}}:"
}
```

**Voice input cleanup (`cargo.voice`):** when the session's `cargo.voice` is truthy, the answer is
cleaned by `aiCallback` before it is stored in `variable`, except an answer kept as spoken (`asSpoken`), an answer to a
one-key question, and an answer whose digit count fits the question's `digits` (see below). The cleaner sees the question just asked
and the caller's words, nothing else. It:
- removes filler words;
- maps yes/no answers to `"yes"` / `"no"`;
- writes spoken numbers, phone numbers and emails in their written form ("john dot doe at gmail
  dot com" → `john.doe@gmail.com`; "hot mail" → `@hotmail.com`).

It never returns an email address or phone number that appears **in the question**. When a prompt
reads a failed value back ("Sorry, I could not verify the email smith@example.com. Would you like
to try again?"), the caller's answer is a correction, so a near-miss such as `jsmith@…` is kept as
said rather than converged onto the rejected value. If the cleanup fails or returns nothing, the raw
answer is stored.

**Keypad collection (`digits`):** a SAY-GET may declare `digits` (e.g. `{ "min": 6, "max": 6 }`). The
engine copies it to `cargo.digits` while the answer is awaited, so a voice host can configure
DTMF collection, and removes it once the input is collected. On a call the engine also reads it: with `max: 1`
only a whole-answer key (`0`-`9`, `*`, `#`) counts as a key, and any other answer is kept as spoken; an answer whose
digit count is within `min`..`max` is stored as its digits, with no AI cleanup.

### SET Steps - Variable Assignment and Calculations

**Purpose**: Assign values to variables using expressions, calculations, or static values.

```javascript
{
  id: "calculate-total",
  type: "SET",
  variable: "order_total",
  value: "{{base_price * quantity + shipping_cost + (tax_rate * base_price * quantity)}}"
}
```

**Key Features:**
- **Expression Evaluation**: Full mathematical and logical expression support
- **Type Handling**: Automatic conversion between strings, numbers, booleans
- **Conditional Assignment**: Use ternary operators for dynamic values
- **Data Transformation**: Format and manipulate data for subsequent steps

**Common Patterns:**
```javascript
// Mathematical calculations
{
  id: "apply-discount",
  type: "SET",
  variable: "final_price",
  value: "{{base_price * (is_vip_member ? 0.85 : 0.95)}}"  // 15% VIP discount, 5% regular
}

// Business logic evaluation
{
  id: "determine-eligibility",
  type: "SET",
  variable: "loan_eligible",
  value: "{{credit_score >= 650 && annual_income >= 30000 && debt_ratio < 0.4}}"
}

// Data formatting and combination
{
  id: "create-display-name",
  type: "SET",
  variable: "full_name",
  value: "{{first_name}} {{middle_initial ? middle_initial + '. ' : ''}}{{last_name}}"
}

// Complex conditional logic
{
  id: "set-shipping-cost",
  type: "SET",
  variable: "shipping",
  value: "{{order_total > 100 ? 0 : (is_member ? 7.99 : 12.99)}}"
}
```

### CALL-TOOL Steps - External System Integration

**Purpose**: Execute external tools, APIs, or internal functions to fetch data or perform operations.

```javascript
{
  id: "process-payment",
  type: "CALL-TOOL",
  tool: "PaymentProcessor",
  variable: "payment_result",           // Store result here
  args: {                               // Tool arguments
    amount: "{{payment_amount}}",
    currency: "USD",
    method: "{{payment_method}}"
  },
  onFail: {                            // Error handling (any step type)
    id: "payment-failed",
    type: "SAY",
    value: "The payment did not go through."
  }
}
```

**Key Features:**
- **Arguments by path**: each argument is `{{path}}` only (`{{user.id}}`); an expression resolves to ''. A whole-value `{{path}}` passes the value itself; text mixed with a template is a string. Compute expressions in a preceding SET
- **Result Storage**: Automatically store tool responses in variables
- **Error Handling**: Define custom responses for tool failures. `onFail` supports `parameters` when invoking formatted flows.
- **Response Mapping**: Transform tool responses into usable data

**Advanced Tool Examples:**
```javascript
// API call with conditional arguments
{
  id: "fetch-weather",
  type: "CALL-TOOL",
  tool: "WeatherAPI",
  variable: "weather_data",
  args: {
    location: "{{user_location}}",
    units: "{{units}}",                    // set before: { type: "SET", variable: "units", value: "user_preference_metric ? 'metric' : 'imperial'" }
    include_forecast: "{{include_forecast}}"
  },
  onFail: {
    type: "FLOW",
    value: "WeatherErrorRecovery",
    parameters: {
      location: "{{user_location}}",
      error: "{{weather_data}}"              // The error text is in the CALL-TOOL step's own variable
    }
  }
}

// Financial service with validation
{
  id: "validate-account",
  type: "CALL-TOOL",
  tool: "AccountValidator",
  variable: "account_info",
  args: {
    account_number: "{{account_number}}",
    ssn_last_four: "{{ssn_digits}}"
  },
  onFail: {
    type: "SAY",
    value: "Account validation failed. Please verify your information."
  }
}
```

### FLOW Steps - Sub-workflow Execution

**Purpose**: Execute other workflows as sub-processes, enabling workflow composition and reusability.

```javascript
{
  id: "verify-identity",
  type: "FLOW",
  value: "IdentityVerification",         // Target workflow name
  callType: "call",                     // Execution mode
  parameters: {                          // Optional arguments
    userId: "{{session_user.id}}",
    "{{dynamic_key}}": "some_value"      // Dynamic key names supported
  }
}
```

**Key Properties:**
- **`value`**: The name or ID of the flow to execute. Supports template interpolation `{{...}}` for dynamic flow selection. (Alias: `name` is also supported for backward compatibility)
- **`callType`**: Controls execution behavior (`call`, `replace`, `reboot`).
- **`parameters`**: Object of arguments to pass to the sub-flow. Values are interpolated by path only: `{{path}}` resolves, an expression resolves to ''; a whole-value `{{path}}` passes the value itself, text mixed with a template is a string. Compute expressions in a SET first. **Dynamic keys** are supported using template syntax (e.g., `{{keyName}}: "value"`).

**Call Types:**
- **`"call"`** (default): Execute sub-workflow, return to current workflow after completion
- **`"replace"`**: Replace current workflow with new workflow (one-way transfer)
- **`"reboot"`**: Clear all active workflows (including parents) and start fresh (emergency recovery). SAY output accumulated before the reboot is not lost: it is delivered together with the new flow's output. `discardSay: true` on the step drops it instead: the new flow starts with nothing queued.

**Sub-workflow Examples:**

```javascript
// Passing parameters to a sub-flow
{
  id: "check-balance",
  type: "FLOW",
  value: "CheckAccountBalance",
  parameters: {
    accountId: "{{selected_account.id}}",
    currency: "USD"
  }
}

// Dynamic flow selection
{
  id: "route-support",
  type: "FLOW",
  value: "{{user_tier === 'premium' ? 'PremiumSupport' : 'StandardSupport'}}",
  callType: "call"
}

// Emergency flow replacement
{
  id: "emergency-stop",
  type: "FLOW",
  value: "SecurityLockdown",
  callType: "reboot"
}
```
### SWITCH and CASE Steps - Conditional Branching

**Purpose**: Route workflow execution based on variable values or complex conditions.

**SWITCH Steps** perform exact value matching:
```javascript
{
  id: "handle-user-choice",
  type: "SWITCH",
  variable: "user_selection",
  branches: {
    "1": { type: "SAY", value: "You selected account information" },
    "2": { type: "SAY", value: "You selected make payment" },
    "default": { type: "SAY", value: "Invalid selection" }
  }
}
```

**CASE Steps** evaluate complex conditions:
```javascript
{
  id: "eligibility-check", 
  type: "CASE",
  branches: {
    "condition: age >= 21 && is_verified && credit_score > 750": {
      type: "SAY", value: "Premium tier approved!"
    },
    "condition: age >= 18 && is_verified": {
      type: "SAY", value: "Standard features available"
    },
    "default": { type: "SAY", value: "Complete verification first" }
  }
}
```

**Key Features:**
- **SWITCH**: Exact string/number matching with multiple branches
- **CASE**: Complex conditional logic with full expression support
- **Default Branches**: Fallback handling for unmatched cases
- **Nested Logic**: Each branch can contain any step type

*Note: Advanced branching patterns and complex decision trees are covered in Chapter 4.*

### RETURN Steps - Flow Termination with Value

**Purpose**: Immediately terminate all active flows and return a computed value, useful for early exits or final results.

```javascript
{
  id: "early-exit",
  type: "RETURN",
  value: "user_name + ' completed the process with status: ' + completion_status"
}
```

**Key Features:**
- **Flow Termination**: Immediately stops execution of all active flows in the stack
- **Value Evaluation**: Evaluates expressions using the same powerful JavaScript evaluation as SET steps
- **Clean Exit**: Properly completes transactions and clears flow state
- **Return Value**: The evaluated expression becomes the final response

**Common Use Cases:**
```javascript
// Early validation failure
{
  id: "validation-failed",
  type: "RETURN",
  value: "'Validation failed: ' + error_message + '. Please correct and try again.'"
}

// Successful completion with summary
{
  id: "process-complete",
  type: "RETURN",
  value: "'Process completed successfully! Total processed: ' + processed_count + ', Final balance: $' + final_balance"
}

// Error handling with context
{
  id: "system-error",
  type: "RETURN",
  value: "'System error occurred: ' + error_code + '. Transaction ID: ' + transaction_id"
}

// Simple status return
{
  id: "quick-result",
  type: "RETURN",
  value: "operation_result"
}
```

**Technical Details:**
- **Expression Support**: Full JavaScript expression evaluation with variable interpolation
- **Type Conversion**: Automatically converts result to string for response
- **Transaction Handling**: Marks the terminated flows' transactions as completed, unless a flow declared `outcome: "unresolved"` (then failed; see [Declaring How a Flow Ended](#declaring-how-a-flow-ended-outcome-and-reason))
- **Empty Value**: `RETURN ''` produces an empty response, so the host handles the user's message itself (the standard `no-action-needed` flow is exactly this)
- **Queued SAY text**: by default a `RETURN` delivers only its value; text queued by earlier `SAY` steps this turn (in this flow, or in a flow that rebooted into it) is not delivered. `keepSay: true` delivers that text ahead of the value. An empty value hands the turn to the host either way
- **Stack Cleanup**: Clears all flow stacks to ensure clean state
- **Audit Logging**: Logs flow termination with reason

### END Steps - Return From the Current Flow

**Purpose**: End the **current** flow only and resume its parent flow (if any) — a functional `return`, in contrast to `RETURN`, which terminates **all** flows (an `EXIT`/abort). Use it to exit a flow early, or to give a `CASE`/`SWITCH` branch a clean "done, nothing more to do" outcome instead of NOOP hacks.

```javascript
{
  id: "done",
  type: "END"
}
```

**Key Features:**
- **Current-Flow Only**: Pops just the current flow frame; the parent flow resumes where it left off. Compare with `RETURN`, which clears the entire stack.
- **Natural Completion**: Behaves exactly like the flow running out of steps — pending SAY messages are flushed and delivered, the tentative `flow_init` is dropped, and the parent continues. It simply happens *early* and *explicitly*.
- **No Value**: `END` takes no `value`. Flows already share variables with their parent, so results pass via variables (as on normal completion). Use `RETURN` when you need to emit a final response value and stop everything.

**Common Use Cases:**
```javascript
// A CASE branch that should do nothing further and hand back to the parent
{
  id: "route",
  type: "CASE",
  branches: {
    "condition: alreadyHandled": { id: "noop", type: "END" },
    "default": { id: "proceed", type: "SET", variable: "next", value: "'continue'" }
  }
}

// Early exit from the current sub-flow once a condition is met — skips its
// remaining steps but keeps the parent flow alive
{
  id: "skip-rest",
  type: "END"
}
```

**END vs RETURN:**
- `END` — return from the **current** flow to its parent (functional `return`). No value.
- `RETURN` — terminate **all** flows and emit the evaluated value as the final response (an `EXIT`/abort).

### DISPATCH Steps - Hand the Input Back to Intent Detection

**Purpose**: End **every** flow and route the user's input for **this turn** through intent detection, exactly as if no flow had been active when they spoke. With `onResponse: "continue"` (a contextual DISPATCH) the reply ranker decides first, and only `new_request` ends the flows; see the README. Use it where a flow asks a closed question and the answer is really a new request — the `default` branch of a menu that matched none of its choices.

```javascript
{
  id: "handle_choice",
  type: "CASE",
  branches: {
    "condition: matchesChoice(user_choice, ['yes', 'si']) || user_choice === '1'": { id: "retry", type: "FLOW", value: "{{retry_flow}}", callType: "reboot" },
    "default": { id: "dispatch_unrecognised", type: "DISPATCH" }
  }
}
```

**Behaviour:**
- **A flow matches**: it starts in the same turn, and its output is the whole reply — identical to starting it directly.
- **No flow matches**: the engine returns no response (`null`) and leaves no flow active, so the host answers the turn (as on any turn with no active flow).
- **Everything is reset**: every flow stack, the queued SAY messages and the tentative `flow_init`. Nothing the ended flows said is delivered.
- **The input is the turn's own**: the message the turn started with, never a flow variable a step rewrote (e.g. a normalised `user_choice`).
- **Outcome, kept only when nothing matches**: the ended flows finalize like any terminating flow, so an `outcome` they declared (on the `DISPATCH` step itself, or earlier) is stamped with `endedBy: 'dispatch'`. When intent detection matches a flow, that outcome is **swallowed** (the user is being served); when nothing matches, it **reaches the host** (the flows' ending stands). `DISPATCH` takes only `id`, `outcome`, `reason` and `recovery` (no `value`); a contextual DISPATCH (`onResponse: "continue"`) adds `responseContext`, `responseParameters`, `responseVariable`, `responseChoices`, `responseReasonFor`, `responseConcern`, `responseConcernForm`, `responseStay` and `onNoIntent`.
- **Tool calls stay recorded**: a tool attempted earlier in the turn remains in `lastTurnToolCalls`.
- **Reported to the host**: `engineSessionContext.lastTurnDispatch = { fromFlow, matchedFlow }` (`matchedFlow` is `null` when nothing matched), one-shot like `lastFlowOutcome`.

**One routing per turn — any number of turns.** A turn's input is routed once: if the flow it starts reaches a `DISPATCH` before asking anything (it would only re-route the words that just started it), the engine does not route again — it logs an error and the host answers that turn. Once a flow asks (`SAY-GET`), the answer is a new turn, so flows can follow one another freely: *"Anything else?"* → a new request starts another flow, which may end with *"Anything else?"* too.

**DISPATCH vs RETURN vs END:**
- `DISPATCH` — end all flows and let intent detection decide what this input means.
- `RETURN` — end all flows and emit a value as the response (`RETURN ''` hands the turn to the host *without* intent detection).
- `END` — return from the current flow to its parent.

### Declaring How a Flow Ended: `outcome` and `reason`

A flow that ends has not necessarily succeeded. A deliberate give-up, such as "Sorry I couldn't help,
please call us", ends a flow just as cleanly as a finished task. An optional `outcome` (and `reason`)
on a step lets the flow say which. It is remembered on the flow and applied when the flow
terminates, so put it on the step that ends the flow: a `RETURN`, an `END`, a `DISPATCH` or a final `SAY`.
Both may use `{{…}}` interpolation with the flow's variables (e.g. `"reason": "{{failure_reason}}"`,
so a caller can pass its reason into a shared flow); an `outcome` that interpolates to an empty
string declares nothing.

```javascript
{
  id: "say_support_message",
  type: "SAY",
  value: "Sorry I couldn't help! {{contact_info}}.",
  outcome: "unresolved",
  reason: "contact_support_fallback"
}
```

| `outcome` | Transaction | Meaning for the host |
|---|---|---|
| `"unresolved"` | **failed** (reason = `reason`, or `"unresolved"`) | the user's need was not met; consider a recovery turn |
| `"deflected"` | completed | a decoy flow absorbed an intent-detection false positive by design; not a user struggle |
| `"resolved"` / anything else | completed | informational |
| *(none)* | completed | unchanged behaviour |

When a flow with a declared outcome terminates, the engine sets the one-shot
`sessionContext.lastFlowOutcome` to `{ flowName, outcome, reason, endedBy }`. `endedBy` is
`'return'` when a `RETURN` ended all flows, and `'completion'` when the flow ran out of steps
(including after `END`). When a `RETURN` terminates several flows, only the flow that executed it
carries the RETURN's declaration.

## Step Execution Lifecycle

### 1. Step Preparation
- Variables are resolved and expressions evaluated
- Dynamic content is generated
- Arguments are validated and prepared

### 2. Step Execution
- SAY: Message accumulation
- SAY-GET: Message output and input waiting
- SET: Variable assignment
- CALL-TOOL: External system integration
- FLOW: Sub-workflow execution

### 3. Result Processing
- Results stored in specified variables
- Context stack updated with step results
- Error handling triggered if needed
- Next step determined based on results

### 4. Flow Continuation
- Linear progression to next step
- Conditional branching based on results
- Sub-workflow calls or returns
- Flow completion or termination

When intent detection starts a flow, the engine queues a placeholder message (`flow_init`,
"Processing {{flowPrompt}}" by default) as the turn's first output. The placeholder is dropped as
soon as the flow produces output of its own: at its first SAY-GET, or when the flow completes
having said something.

## Multi-language Support and Internationalization

The JavaScript Flow Engine provides comprehensive internationalization (i18n) support through language-specific properties.

### Language-Specific Properties

All user-facing content supports language variants using the `_<lang>` suffix pattern:

```javascript
{
  id: "welcome-step",
  type: "SAY",
  value: "Welcome to our service!",             // Default 
  value_en: "Welcome to our service!",          // English
  value_es: "¡Bienvenido a nuestro servicio!",  // Spanish
  value_fr: "Bienvenue dans notre service!",    // French
  value_de: "Willkommen bei unserem Service!",  // German
  value_pt: "Bem-vindo ao nosso serviço!",      // Portuguese
}
```

**Language Selection:**
- Engine uses `language` property to select appropriate message
- Falls back to default `value` or `prompt` if language-specific version not available
- Supports any language code (en, es, fr, de, pt, zh, ja, etc.)

### Workflow-Level Internationalization

Complete workflows can be internationalized:

```javascript
{
  id: "payment-workflow",
  name: "ProcessPayment",              
  prompt: "Process a payment",         // Default English
  prompt_es: "Procesar un pago",       // Spanish
  prompt_fr: "Traiter un paiement",    // French  
  prompt_de: "Zahlung verarbeiten",    // German
  prompt_pt: "Processar pagamento",    // Portuguese
  
  description: "Handle payment processing with validation",
  
  steps: [
    {
      id: "amount-request",
      type: "SAY-GET",
      variable: "amount",
      value: "Enter payment amount:",
      value_es: "Ingrese el monto del pago:",
      value_fr: "Entrez le montant du paiement:",
      value_de: "Zahlungsbetrag eingeben:",
      value_pt: "Digite o valor do pagamento:",
      value_zh: "输入付款金额:",
      value_ja: "支払い金額を入力してください:"
    }
  ]
}
```

### GuidanceConfig - Advanced User Assistance

The `guidanceConfig` constructor argument controls the guidance shown with a flow's first question. These are the defaults:

```javascript
const guidanceConfig = {
  enabled: true,
  mode: "prepend",           // "prepend", "append", "template" or "none"
  separator: "\n\n",         // Between the guidance and the message
  contextSelector: "auto"    // "general", "payment" or "auto" (by the flow's name)
};
```

The text comes from the `flow_help_general` and `flow_help_payment` messages of the registry below, or from
`guidanceMessages`. With `mode: "template"`, `template` places `{{guidance}}`, `{{message}}` and `{{flowName}}`.

### Message Registry - Custom Templates

The `messageRegistry` constructor argument replaces the engine's built-in messages (English and Spanish). Pass every
message you need in each language: a message missing from your registry uses the built-in English text. For example:

```javascript
const messageRegistry = {
  en: {
    flow_help_general: "Starting: {{flowPrompt}}",
    flow_interrupted: "Switched to {{flowPrompt}}. We will return to \"{{previousFlowPrompt}}\" afterwards.",
    flow_resumed_with_guidance: "Back to {{flowPrompt}}.",
    cmd_flow_exited: "{{flowName}} was cancelled. How else can I help?"
  },
  es: {
    flow_help_general: "Iniciando: {{flowPrompt}}",
    flow_interrupted: "Cambiado a {{flowPrompt}}. Después volveremos a \"{{previousFlowPrompt}}\".",
    flow_resumed_with_guidance: "De vuelta a {{flowPrompt}}.",
    cmd_flow_exited: "{{flowName}} fue cancelado. ¿En qué más puedo ayudarle?"
  }
};
```

`DEFAULT_MESSAGE_REGISTRY` in `src/index.ts` lists every key with its placeholders.

### Best Practices for Internationalization

#### ✅ Recommended Approaches:
```javascript
// Always provide fallbacks
value: "Default English text",
value_es: "Spanish translation",
// Engine falls back to 'value' if user's language not available

// Use consistent language codes (ISO 639-1)
value_es: "Spanish",     // ✅ Correct
value_spa: "Spanish",    // ❌ Avoid

// Consider cultural context, not just translation
value: "Enter your ZIP code",
value_es: "Ingrese su código postal"
```

#### ❌ Common Mistakes to Avoid:
```javascript
// Don't choose the language inside an expression
value: "{{language === 'es' ? 'Hola' : 'Hello'}}"   // ❌ Bad - hardcoded

// Better - use language properties
value: "Hello",
value_es: "Hola"                                    // ✅ Good

// Don't assume text length will be similar
value: "OK",           // 2 characters
value_de: "Bestätigen" // 10 characters - breaks UI layouts
```

## Error Handling in Steps

All step types support error handling through various mechanisms:

### Step-Level Error Handling
```javascript
{
  id: "risky-operation",
  type: "CALL-TOOL",
  tool: "ExternalAPI",
  variable: "api_result",
  onFail: {
    id: "operation-failed",
    type: "SAY",
    value: "Sorry, the operation failed."
  }
}
```

### Graceful Degradation
```javascript
// Use fallback values in expressions
{
  id: "safe-greeting",
  type: "SAY",
  value: "Hello {{user_name || 'valued customer'}}!"
}
```

### Validation Steps
```javascript
// Validate user input before proceeding
{
  id: "validate-amount",
  type: "CASE",
  branches: {
    "condition: payment_amount > 0 && payment_amount <= max_amount": {
      type: "SAY",
      value: "Amount validated. Proceeding with payment."
    },
    "default": {
      type: "SAY",
      value: "Invalid amount. Please enter between $1 and ${{max_amount}}."
    }
  }
}
```

### Step-Level Input Validation

A `CALL-TOOL` step can validate the flow's variables *before* the tool runs, using an `inputValidation` block with regex `patterns` and/or a named `customValidator` (resolved from `APPROVED_FUNCTIONS`):

```javascript
{
  id: "submit-amount",
  type: "CALL-TOOL",
  tool: "PaymentProcessor",
  args: { amount: "{{amount}}" },
  inputValidation: {
    patterns: [
      {
        field: "amount",
        pattern: "^\\$?\\d+(\\.\\d{1,2})?$",
        message: "Please enter a valid amount (e.g., 25.50 or $25.50)"
      }
    ],
    customValidator: "validatePaymentAmount"   // optional: a function registered in APPROVED_FUNCTIONS
  }
}
```

Each pattern checks one flow variable (`field`) against a regex; on mismatch the step surfaces that pattern's `message`. The optional `customValidator` names an `APPROVED_FUNCTIONS` entry, called with the flow's variables, that returns `{isValid, errors?}`.

### Step-Level Retry Configuration

A `CALL-TOOL` step retries a failed tool call:

- With `maxRetries`, an error matching a `retryOnConditions` entry whose `action` is `retry`, or a timeout, network, 502, 503 or rate-limit error, is retried up to `maxRetries` times.
- Without `onFail` or `maxRetries`, a network or server error is retried up to 2 times.
- Once retries are spent, `onFail` runs.

| Field | Purpose |
|---|---|
| `maxRetries` | Maximum automatic retries |
| `retryDelay` | Wait between retries, in milliseconds |
| `retryStrategy` | `exponential`: wait 1 s, 2 s, 4 s … (at most 30 s) |
| `retryOnConditions` | `[{ errorPattern, action }]`: `retry` retries; `skip` and `fallback` do not |

`ask_user`, `fallbackStep`, `linear` and `manual` are not implemented.

```javascript
{
  id: "process-payment",
  type: "CALL-TOOL",
  tool: "PaymentProcessor",
  maxRetries: 2,
  retryStrategy: "exponential",
  retryOnConditions: [
    { errorPattern: "timeout|network", action: "retry" },
    { errorPattern: "invalid.*amount", action: "skip" }
  ],
  onFail: {
    type: "SAY",
    value: "Payment processing is unavailable right now. Please try again later."
  }
}
```

A charge is retried only where a lost response cannot repeat it; see the reliability rules in the flow author reference.

## Best Practices for Workflow Design

### 1. Clear Step Organization
```javascript
// ✅ Good: Clear, descriptive step IDs
{
  id: "collect-payment-amount",
  id: "validate-payment-amount", 
  id: "process-payment-transaction",
  id: "confirm-payment-success"
}

// ❌ Avoid: Generic step IDs
{
  id: "step1",
  id: "step2",
  id: "step3"
}
```

### 2. Effective Variable Management
```javascript
// ✅ Good: Descriptive variable names
{
  type: "SET",
  variable: "annual_income_verified",
  value: "{{income_amount >= 25000 && income_source_verified}}"
}

// ❌ Avoid: Cryptic variable names
{
  type: "SET", 
  variable: "x",
  value: "{{y >= 25000 && z}}"
}
```

### 3. User-Friendly Messages
```javascript
// ✅ Good: Clear, helpful messages
{
  type: "SAY-GET",
  variable: "account_number",
  value: "Please enter your 10-digit account number (found on your statement):"
}

// ❌ Avoid: Technical or unclear prompts
{
  type: "SAY-GET",
  variable: "acct_num",
  value: "Enter acct#:"
}
```

### 4. Robust Error Handling
```javascript
// ✅ Good: Comprehensive error handling
{
  type: "CALL-TOOL",
  tool: "CreditCheck",
  onFail: {
    type: "SAY",
    value: "We're unable to process your credit check right now. You can continue manually or try again later."
  }
}
```

---

This chapter provides the foundation for understanding workflows and step types. Chapter 4 will dive deep into conditional branching, complex decision trees, and advanced flow control patterns.

---

# Chapter 4: Conditional Execution and Advanced Branching

## Overview

The JavaScript Flow Engine provides sophisticated conditional execution capabilities through two primary step types: **SWITCH** and **CASE**. These steps enable complex decision trees, dynamic flow routing, and intelligent branching based on variable values and conditional logic.

### Key Concepts

- **SWITCH Steps**: Exact value matching for discrete choices
- **CASE Steps**: Condition-based branching with expression evaluation
- **Nested Branching**: Combining SWITCH and CASE for complex logic
- **Expression Safety**: Secure condition evaluation with variable interpolation
- **Performance Optimization**: Choosing the right branching strategy

## SWITCH Steps: Exact Value Matching

The **SWITCH** step provides traditional switch-case functionality with exact value matching. It's optimized for performance when you need to branch based on specific, known values.

### Basic SWITCH Syntax

```javascript
{
  id: "user_choice_switch",
  type: "SWITCH",
  variable: "user_choice",
  branches: {
    "1": {
      type: "SAY",
      value: "You selected option 1"
    },
    "2": {
      type: "SAY", 
      value: "You selected option 2"
    },
    "premium": {
      type: "FLOW",
      value: "PremiumUserFlow"
    },
    "default": {
      type: "SAY",
      value: "Invalid choice, please try again"
    }
  }
}
```

### SWITCH Characteristics

**Exact Matching Only**: SWITCH steps compare the variable value exactly with branch keys
```javascript
// If user_choice = "1", matches "1" branch
// If user_choice = "premium", matches "premium" branch  
// If user_choice = "Premium", NO MATCH (case sensitive)
```

**Single Step Per Branch**: Each branch must contain exactly one step
```javascript
{
  type: "SWITCH",
  variable: "status",
  branches: {
    "active": {
      type: "SAY",
      value: "Your account is active"
    },
    // ❌ INVALID - multiple steps not allowed
    "inactive": [
      { type: "SAY", value: "Account inactive" },
      { type: "SAY", value: "Contact support" }
    ],
    // ✅ VALID - use FLOW for multiple steps
    "suspended": {
      type: "FLOW",
      value: "AccountSuspendedFlow"  // Sub-flow handles multiple steps
    }
  }
}
```

**Performance Optimized**: SWITCH uses direct object property lookup for O(1) performance

### Advanced SWITCH Examples

#### Multi-Type Value Matching
```javascript
{
  id: "subscription_switch",
  type: "SWITCH", 
  variable: "subscription_tier",
  branches: {
    "free": {
      type: "SET",
      variable: "max_exports",
      value: "5"
    },
    "pro": {
      type: "SET",
      variable: "max_exports", 
      value: "100"
    },
    "enterprise": {
      type: "SET",
      variable: "max_exports",
      value: "unlimited"
    },
    "default": {
      type: "SAY",
      value: "Unknown subscription tier: {{subscription_tier}}"
    }
  }
}
```

#### SWITCH with Sub-Flow Branching
```javascript
{
  id: "payment_method_switch",
  type: "SWITCH",
  variable: "payment_method",
  branches: {
    "credit_card": {
      type: "FLOW",
      value: "CreditCardProcessing",
      callType: "call"
    },
    "paypal": {
      type: "FLOW", 
      value: "PayPalProcessing",
      callType: "call"
    },
    "bank_transfer": {
      type: "FLOW",
      value: "BankTransferProcessing", 
      callType: "replace"  // Replace current flow
    },
    "default": {
      type: "SAY",
      value: "Payment method {{payment_method}} not supported"
    }
  }
}
```

## CASE Steps: Condition-Based Branching

The **CASE** step provides powerful condition-based branching using expression evaluation. It's designed for complex logical conditions involving multiple variables, comparisons, and boolean operations.

### Basic CASE Syntax

```javascript
{
  id: "age_verification_case",
  type: "CASE",
  branches: {
    "condition: user_age >= 21": {
      type: "SAY",
      value: "Full access granted"
    },
    "condition: user_age >= 18": {
      type: "SAY",
      value: "Limited access granted"
    },
    "default": {
      type: "SAY",
      value: "Access denied - must be 18 or older"
    }
  }
}
```

### CASE Characteristics

**Condition Evaluation**: Branch keys must start with `condition:` followed by an expression
```javascript
"condition: variable > 100"      // Numeric comparison
"condition: status === 'active'" // String comparison  
"condition: verified && premium" // Boolean logic
```

**Expression Security**: Conditions run in the same sandbox as every other [expression](#javascript-evaluation). Write a condition as a bare expression, without `{{ }}`.

**Order Matters**: Conditions are evaluated in order, first match wins
```javascript
{
  type: "CASE",
  branches: {
    // ✅ Correct order - most specific first
    "condition: score >= 90": { /*...*/ },
    "condition: score >= 80": { /*...*/ },
    "condition: score >= 70": { /*...*/ },
    "default": { /*...*/ }
  }
}
```

### Advanced CASE Examples

#### Complex Multi-Variable Conditions
```javascript
{
  id: "loan_approval_case",
  type: "CASE",
  branches: {
    "condition: credit_score >= 750 && income >= 75000 && debt_ratio < 0.3": {
      type: "SET",
      variable: "loan_status", 
      value: "PRE_APPROVED"
    },
    "condition: credit_score >= 650 && income >= 50000 && debt_ratio < 0.4": {
      type: "FLOW",
      value: "ManualReviewFlow"
    },
    "condition: credit_score >= 600 && income >= 30000": {
      type: "SET",
      variable: "loan_status",
      value: "CONDITIONAL_APPROVAL" 
    },
    "default": {
      type: "SET",
      variable: "loan_status",
      value: "DENIED"
    }
  }
}
```

#### String and Pattern Matching
```javascript
{
  id: "email_domain_case",
  type: "CASE", 
  branches: {
    "condition: email.includes('@company.com')": {
      type: "SET",
      variable: "user_type",
      value: "EMPLOYEE"
    },
    "condition: email.length > 0": {
      type: "SET",
      variable: "user_type", 
      value: "EXTERNAL"
    },
    "default": {
      type: "SAY",
      value: "Invalid email address"
    }
  }
}
```

#### Time-Based Conditions
```javascript
{
  id: "business_hours_case",
  type: "CASE",
  branches: {
    "condition: current_hour >= 9 && current_hour < 17 && day_of_week <= 5": {
      type: "FLOW",
      value: "LiveAgentFlow"
    },
    "condition: current_hour >= 17 || current_hour < 9 || day_of_week > 5": {
      type: "FLOW", 
      value: "AfterHoursFlow"
    },
    "default": {
      type: "SAY",
      value: "Unable to determine business hours"
    }
  }
}
```

## Expression Syntax and Safety

### Supported Operators
All JavaScript operators and methods are supported. Expressions run in a QuickJS sandbox that reaches flow and session variables, `APPROVED_FUNCTIONS` and JavaScript built-ins, and nothing of the host (see [expression-sandbox-design.md](docs/expression-sandbox-design.md)). A caller's input is a value in a variable, never part of an expression.

### Variable Interpolation

Variables and expressions are interpolated using double curly braces `{{variable_name}}`.

## Error Handling in Conditional Steps

### Missing Variables

When variables referenced in conditions are undefined:

```javascript
// If user_age is undefined
"condition: user_age >= 18"  // Evaluates to false

// Defensive programming
"condition: user_age !== null && user_age >= 18"
```

### Fallback Strategies

Always provide meaningful default branches:

```javascript
{
  type: "CASE",
  branches: {
    "condition: score >= 90": {
      type: "SET",
      variable: "grade",
      value: "A"
    },
    "condition: score >= 80": {
      type: "SET", 
      variable: "grade",
      value: "B"
    },
    "default": {
      // Handle missing score or unexpected values
      type: "CASE",
      branches: {
        "condition: score !== null": {
          type: "SET",
          variable: "grade", 
          value: "F"
        },
        "default": {
          type: "SAY",
          value: "Score not available - please try again"
        }
      }
    }
  }
}
```

---

# Chapter 5: Flow Interruption and Resumption

## Overview

A user can start another workflow while one is in progress, **when the active flow allows it**: every flow in progress must declare `interruptable: true` (the default is `false`). The engine saves the interrupted flow, runs the new one, then resumes the first at the question it was asking.

## How Flow Interruption Works

### The Stack-of-Stacks Architecture

The engine maintains a sophisticated stack system:

```
Current Flow Stack:
┌─────────────────────┐
│   Weather Check     │ ← Current active flow
├─────────────────────┤  
│   Make Payment      │ ← Interrupted flow (saved state)
│   Step: Enter Amount│ ← Exact position saved
└─────────────────────┘
```

### Interruption Detection

When the active flow is interruptable, the engine checks each user input for the intent of another primary flow:

```javascript
// User is in payment flow, at amount entry step
// User says: "What's the weather in Tokyo?"
// The weather flow starts, and the reply begins:
"Switched to Weather Check"
"(Your previous \"Make a payment\" progress has been saved)"

// When the weather flow ends, the payment question is asked again:
"Resuming Make a payment - Type 'cancel flow' or 'help' for options."
```

---

# Chapter 6: Testing and Debugging Workflows

## Overview

Effective testing is crucial for reliable workflow deployment. Flows can be tested without a live AI or a live API, with your own test runner.

## Test Architecture

### Running a Flow in a Test

- **Flow definitions**: `engine.validateAllFlows()` lists the errors and warnings of the whole flow set
- **Intent**: with `aiCallback` set to `null`, a message that is exactly a flow's id or name starts it; or pass a stub that returns a fixed answer
- **Tools**: use [`type: "mock"`](#3-mock-implementation) tools, or stub functions in `APPROVED_FUNCTIONS`
- **Replies**: send each input through `updateActivity()` and compare `sessionContext.response`

### Test Structure

Your test runner can describe each scenario with its inputs and expected behaviors, for example:

```javascript
const testScenario = {
  id: "weatherMappingTest",
  description: "Test weather mapping functionality",
  inputs: ["What's the weather in London?"],
  expectedBehaviors: [
    "AI should trigger weather flow",
    "Weather data should be retrieved",
    "Response should include temperature and conditions"
  ]
};
```

## Best Practices for Testing

### 1. Comprehensive Test Coverage

```text
// ✅ Good - Test all paths
- Happy path scenarios
- Error conditions  
- Edge cases
- Boundary conditions
- Interruption scenarios
- Rate limiting scenarios

// ❌ Insufficient - Only happy path
- Basic functionality only
- No error testing
- No edge case coverage
```

## Troubleshooting Common Issues

### Session Management Problems

#### Problem: "engineSessionContext.flowStacks was invalid, initialized fresh flowStacks"

This warning is logged when the session passed to the engine has no flow stacks.

**Root Cause**: The session returned by `updateActivity()` was not kept, or was damaged when it was stored.

**Solutions**:

1. **Always capture updateActivity() return value**:
   ```javascript
   // ❌ Wrong - Session state lost
   await engine.updateActivity(entry, sessionContext);
   
   // ✅ Correct - Session state maintained
   sessionContext = await engine.updateActivity(entry, sessionContext);
   ```

2. **Use unique sessions for each user/test**:
   ```javascript
   // ❌ Wrong - Shared sessions cause contamination
   const sharedSession = engine.initSession('shared', 'shared');
   
   // ✅ Correct - Isolated sessions
   const userSession = engine.initSession(`user-${userId}`, `session-${sessionId}`);
   ```

3. **Create fresh sessions for each test case**:
   ```javascript
   // ✅ Correct test pattern
   for (let i = 0; i < testCases.length; i++) {
     let sessionContext = engine.initSession('test-user', `test-session-${i+1}`);
     await runTestCase(testCases[i], sessionContext);
   }
   ```

#### Problem: Workflows not triggering or receiving mock responses

**Root Cause**: Corrupted session state preventing proper flow execution.

**Solution**: Implement proper session lifecycle management:
```javascript
// Initialize session once per user/conversation
let sessionContext = engine.initSession(userId, sessionId);

// Always update session for every interaction
sessionContext = await engine.updateActivity(userInput, sessionContext);

// Check for workflow responses
if (sessionContext.response) {
  return sessionContext.response;
}

// Continue with regular conversation
sessionContext = await engine.updateActivity(assistantResponse, sessionContext);
```

#### Problem: State bleeding between different users or test runs

**Root Cause**: Shared session contexts between different users, conversations, or test cases.

**Solution**: Maintain strict session isolation:
```javascript
class SessionManager {
  constructor() {
    this.sessions = new Map();
  }
  
  getSessionKey(userId, sessionId) {
    return `${userId}-${sessionId}`;
  }
  
  async processMessage(userId, sessionId, message) {
    const key = this.getSessionKey(userId, sessionId);
    let sessionContext = this.sessions.get(key);
    
    if (!sessionContext) {
      sessionContext = engine.initSession(userId, sessionId);
    }
    
    // Process and update session
    sessionContext = await engine.updateActivity({
      role: 'user',
      content: message,
      timestamp: Date.now()
    }, sessionContext);
    
    // Store updated session
    this.sessions.set(key, sessionContext);
    
    return sessionContext.response;
  }
}
```

### Best Practices Summary

1. **Session Management**:
   - Always use `let` instead of `const` for session context variables
   - Always capture and update session context from `updateActivity()` calls
   - Create unique sessions for each user, conversation, and test case
   - Implement proper session persistence in production environments

2. **Testing**:
   - Isolate test cases with fresh session contexts
   - Test session management patterns explicitly
   - Verify session state preservation across workflow interruptions

3. **Production Deployment**:
   - Implement session persistence and recovery
   - Monitor for session corruption warnings in logs
   - Use proper session key strategies for multi-tenant systems
   - Include session management in your monitoring and alerting

---

# Conclusion and Next Steps

## Summary

The **JavaScript Flow Engine** runs declarative conversational workflows for any host platform. This guide covers:

- **Tools**: local functions, HTTP APIs and mock tools, with authentication, argument validation and response mapping
- **Workflows**: step types, sub-flows, outcomes, conditional execution, interruption and resumption
- **Languages**: `value_<lang>` and `prompt_<lang>` texts, and custom message templates
- **Security**: sandboxed expressions, approved functions and rate limits
- **Testing**: flow validation, mock tools and isolated sessions

Deployment, session storage, monitoring and access control belong to your host.

## Getting Started Checklist

### For New Implementations

#### 1. **Setup and Configuration**
```javascript
// ✅ Initialize the engine with proper configuration
context.engine = new WorkflowEngine(
  hostLogger,           // Any logger supporting .debug/.info/.warn/.error (or null)
  aiCallback,           // host provided access to AI function that receives <systemInstruction>, <userMessage> and returns <string response>
  flowsMenu,            // Available workflows
  toolsRegistry,        // Tool definitions
  APPROVED_FUNCTIONS,   // Secure local functions
  globalVariables,      // Session-wide variables (optional)
  validateOnInit,       // Integrity validation flag (optional, default: true)
  language,             // Language preference (optional, 'en', 'es', etc.)
  aiTimeOut,            // AI timeout in milliseconds (optional)
  messageRegistry,      // Custom message templates (optional)
  guidanceConfig        // User guidance settings (optional)
);
```

#### 2. **Create Your First Flow**
```javascript
// ✅ Start with a simple, linear workflow
{
  id: "welcome-flow",
  name: "UserWelcome",
  version: "1.0.0",
  primary: true,
  prompt: "Welcome new user",
  description: "Simple welcome flow for new users",
  steps: [
    { id: "greeting", type: "SAY", value: "Welcome! I'm here to help." },
    { id: "get-name", type: "SAY-GET", variable: "userName", value: "What's your name?" },
    { id: "personalized", type: "SAY", value: "Nice to meet you, {{userName}}!" }
  ]
}
```

#### 3. **Add Your First Tool**
```javascript
// ✅ Begin with a simple HTTP API tool
{
  id: "WeatherTool",
  name: "Get Weather",
  description: "Fetch weather information",
  parameters: {
    type: "object",
    properties: {
      city: { type: "string", description: "City name" }
    },
    required: ["city"]
  },
  implementation: {
    type: "http",
    url: "https://wttr.in/{city}",
    method: "GET",
    pathParams: ["city"],
    customQuery: "format=j1"
  }
}
```

#### 4. **Test and Validate**
```javascript
// ✅ Validate the flow set, then run your scenarios
const result = engine.validateAllFlows();
console.log(`${result.validFlows} of ${result.totalFlows} flows valid`, result.summary.errors);
```

## Common Implementation Patterns

### 1. **Multi-Step Business Process**
```javascript
// Complex workflows with validation, external calls, and error handling
{
  id: "payment-processing",
  steps: [
    { type: "SAY-GET", variable: "amount", value: "Enter payment amount:" },
    { type: "CASE", branches: { "condition: amount > 0 && amount <= 10000": { /* ... */ } } },
    { type: "CALL-TOOL", tool: "PaymentProcessor", onFail: { /* ... */ } },
    { type: "SAY", value: "Payment processed successfully!" }
  ]
}
```

### 2. **Information Gathering**
```javascript
// Collect user information with validation
{
  id: "user-onboarding",
  steps: [
    { type: "SAY-GET", variable: "email", value: "Enter your email:" },
    { type: "SAY-GET", variable: "phone", value: "Enter your phone:" },
    { type: "CALL-TOOL", tool: "ValidateUser", args: { /* ... */ } },
    { type: "SAY", value: "Account created successfully!" }
  ]
}
```

### 3. **External System Integration**
```javascript
// Integrate with external APIs and services
{
  id: "crm-integration",
  steps: [
    { type: "CALL-TOOL", tool: "GetCustomerData", variable: "customer" },
    { type: "CALL-TOOL", tool: "UpdatePreferences", args: { /* ... */ } },
    { type: "SAY", value: "Your preferences have been updated." }
  ]
}
```

## Best Practices Summary

### ✅ **Do These**

1. **Start Simple** - Begin with basic flows and gradually add complexity
2. **Validate Everything** - Use comprehensive parameter validation and error handling
3. **Secure by Default** - Always authenticate API calls and restrict approved functions
4. **Test Thoroughly** - Test happy paths, error conditions, and edge cases
5. **Monitor Actively** - Implement comprehensive monitoring and alerting
6. **Document Well** - Maintain clear documentation for flows and tools
7. **Internationalize Early** - Add i18n support from the beginning
8. **Plan for Scale** - Design for horizontal scaling and high availability

### ❌ **Avoid These**

1. **Skipping Validation** - Don't skip parameter validation or error handling
2. **Hardcoded Values** - Avoid hardcoding API keys or configuration
3. **Overly Complex Flows** - Keep individual flows focused and manageable
4. **Poor Error Messages** - Provide clear, actionable error messages
5. **Ignoring Security** - Don't skip security configuration
6. **No Testing** - Don't deploy without comprehensive testing
7. **Missing Monitoring** - Don't deploy without proper observability
8. **Tight Coupling** - Keep flows and tools loosely coupled

## Community and Support

### Resources

- **Documentation**: This comprehensive user guide
- **Examples**: Complete examples in test scenarios
- **Best Practices**: Proven patterns and approaches
- **Security Guidelines**: Enterprise security recommendations

### Contributing

The JavaScript Flow Engine benefits from community contributions:

- **Flow Libraries**: Share common workflow patterns
- **Tool Integrations**: Contribute new tool integrations
- **Language Support**: Add new language translations
- **Security Enhancements**: Improve security features
- **Performance Optimizations**: Enhance engine performance

### Getting Help

1. **Review Documentation** - This guide covers most scenarios
2. **Check Examples** - Test scenarios show real-world usage
3. **Enable Debug Logging** - Use debug mode for troubleshooting
4. **Validate Configuration** - Use built-in validation features
5. **Monitor Metrics** - Use observability for issue diagnosis

---

The **JavaScript Flow Engine** provides a robust foundation for building sophisticated conversational workflows. With proper implementation following this guide, you can create reliable, secure, and scalable workflow automation that enhances user experiences across any conversational platform.

---

# Chapter 7: Standard Flows Library

The JavaScript Flow Engine comes with a set of core flows for system tasks and common integrations.

## Designing a choice for both openings and replies

Suppose a customer says “Can you ship it?” before the form asks about delivery. The opening extractor needs the
meaning of each choice. The reply ranker needs the same distinction if the customer answers later. The browser
needs short button text. Here is one input for a version 2 primary form.

```js
const delivery = {
  name: 'delivery', label: 'Delivery method', description: 'How the customer wants to receive the order',
  question: 'Pick up or ship?', question_es: '¿Recoger en tienda o enviar?',
  rank_descriptions: true,
  extract_none: 'No method selected, including questions about available methods or prices',
  profile: { kind: 'choice', whole_phrases: true, choices: [
    { key: 'pickup', phrases: ['pick up', 'recoger en tienda'],
      description: 'Chooses to collect the order at a store',
      form_client: { label: 'Pick up', label_es: 'Recoger' } },
    { key: 'ship', phrases: ['ship', 'enviar'],
      description: 'Chooses to have the order shipped to an address',
      form_client: { label: 'Ship', label_es: 'Enviar' } }
  ] }
}
```

Check an explicit request (“Please ship my order”), an inquiry (“How much is shipping?”) and a correction
(“Actually, I’ll pick it up”). Inspect the opening parameters and the choices offered at the question and its
confirmation. A pricing inquiry alone should leave the method unset. For independent edits such as changing
both size and color, see [grouped replies](docs/copilot-reference.md#6-validation-reentry-and-contextual-uncertainty).
See [form client projections](docs/form-client.md) for display and submission behavior.

## System Flows
`flows/system.flows.json` and `flows/system.tools.json`. Full reference, step by step: **[docs/flows/system/README.md](docs/flows/system/README.md)**.

- **`authenticate-user`**: OTP authentication by SMS or email. It collects the contact, can run optional tenant validator flows (`cell_validator` / `email_validator`, fail-closed), sends the code, and verifies it. It sets `cargo.otpVerified`.
- **`get-cell-or-email`**: collects and normalizes a phone number or email, with caller-ID support.
- **`get-and-validate-otp-code`** / **`validate-otp-code`**: prompt for the 6-digit code and verify it, with help for "didn't get it" / "I'm driving" answers and an optional WhatsApp invite after a wrong code.
- **`generic-retry-with-options`**: the shared "try again / switch to text / exit" menu, with smart capture of a corrected value.
- **`live-agent-requested`** (primary): offers to keep helping, then transfers (the host performs the transfer), or shares contact info when no agent is available.
- **`switch-to-text`** (primary): moves a voice call to SMS.
- **`contact-support`**: shares support contact info. It ends with `outcome: "unresolved"`.
- **`global-exit`**: started by the engine on a whole answer `*`, EXIT, QUIT or SALIR unless the question declares that answer as its own choice. The global exit ends the flows and responds according to the outcome or tenant wrapper.
- **`send-copy`** (primary): sends the caller what they ask for (a sendable: a receipt, a statement, the conversation) by text or email.
- **`no-action-needed`**: `RETURN ''`, which hands the turn back to the host.

## Shopify Flows
`flows/shopify.flows.json` and `flows/shopify.tools.json`. Full reference, including every tool's `returns` contract: **[docs/flows/shopify/README.md](docs/flows/shopify/README.md)**.

**Note**: the tool definitions are `local` tools. The engine ships their definitions, not their implementations: the host must register the named functions (`searchShopifyProducts`, `lookupCustomerOrders`, `getShipStationTracking`…) in `APPROVED_FUNCTIONS`, together with the expression helpers the flows call (`matchesChoice`, `validatePhone`, `validateEmail`, `normalizeAndFindCapture`, `textWithUrlToSpeech`). `demos/make-payment.js` contains reference implementations of many of them.

- **`shopify-ql-product-search`** (primary): catalog search, then optional nearest-store stock lookup (needs the `global_store_locations` global variable).
- **`shopify-ql-get-search-query`**: helper that asks for a search query when the prompt did not contain one.
- **`shopify-ql-track-order`** (primary): authenticates with `authenticate-user`, then hands off to its order workers.
- **`shopify-ql-shipstation-track-by-number-verified`**: looks up a tracking number directly in ShipStation, offered when the customer has no Shopify orders.
- **`shopify-ql-store-policies`** (primary): answers policy/FAQ questions from Shopify, but only when the tenant opts in with the `global_shopify_policy` global variable. Otherwise it hands the question to the host.

## Usage
These flows are in the `flows/` directory of the source repository (the npm package does not include it) and can be added to your `flowsMenu` during engine initialization. Since they are standard object structures, you can import them directly from the JSON files.

## Related Documentation

- **[README.md](README.md)** - Technical API reference, installation guide, and architecture overview
- **[npm package](https://www.npmjs.com/package/jsfe)** - Latest version and installation instructions
- **Source Code** - Complete implementation with examples and test suites

For technical implementation details, API documentation, and quick-start instructions, refer to the **[README.md](README.md)** file.

**Happy Building!** 🚀