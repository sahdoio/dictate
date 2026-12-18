# Agent architecture and communication

The **campaign strategist** is both the user-facing agent and the orchestrator. It decides when to call the **product operator** and writes the final reply. The operator alone can use the product catalog. There is no third agent routing messages.

[CHAT_AGENT_TEAM](../back-end/src/modules/ai-platform/application/agents/agent-team.ts) selects the strategist through `entryAgentId`. Each agent's `tools` list determines who it can call.

| Agent | Context on entry | Available tools |
| --- | --- | --- |
| [Campaign strategist](../back-end/src/modules/ai-platform/application/agents/campaign-strategist.agent.ts) | Recent conversation history including the current request | `plan_offer`, `present_campaign_draft`, `product_operator` |
| [Product operator](../back-end/src/modules/ai-platform/application/agents/product-operator.agent.ts) | One task supplied by the strategist | One generated tool per enabled catalog action |

## Why two agents, and not more

We considered a larger team: an orchestrator in front of a campaign strategist, a contact specialist, an analytics specialist and the product operator. We kept two agents on purpose.

- **An orchestrator that only routes adds cost, not value.** The strategist already talks to the user and decides when to delegate. A router above it would add one model call per turn and pass the message along.
- **Every extra hop costs tokens and time.** Each agent is its own model loop with its own prompt. Going from one agent to two already made a simple read take about 10 seconds. A third layer would add more for every request.
- **Every hand-off can lose context.** A delegated agent starts from the task text alone. While testing, the strategist saved an older draft than the one on screen, because card contents never reached it in later turns (fixed with `toAgentHistory`). More layers mean more places where this can happen.
- **The proposed specialists would have no work of their own yet.** A contact or analytics specialist would hold a slice of the same catalog tools the operator already has, with no business tools or rules of its own.

### When we would add a specialist

- **Tool selection degrades.** If evals show the operator picking the wrong action as the catalog grows (hundreds of actions instead of 32), split the operator by catalog category. Generate those operators from the catalog, as the tools are, rather than writing them by hand.
- **A role gets its own logic.** For example, an analytics specialist that compares campaigns and computes rates with business tools of its own.
- **The evals say so.** Measure first: tool selection, argument fidelity and asking for missing details, before and after a split.

Adding one stays cheap: write an `AgentDefinition` and point a caller at it (see [Adding a specialist](#adding-a-specialist)). The runner, tracing and validation need no change.

## How a definition becomes a running agent

1. **Domain.** [AgentDefinition](../back-end/src/modules/ai-platform/domain/agent-definition.ts) describes an agent as data. Its `role` tells a caller when to delegate. Its `instructions` become the agent's own system prompt.
2. **Application.** [ChatUseCase](../back-end/src/modules/ai-platform/application/chat.use-case.ts) passes the team, business tools, recent history, enabled actions, execution callback and limits to the [AgentRunner port](../back-end/src/modules/ai-platform/application/ports/agent-runner.port.ts). `AGENT_MAX_HISTORY` bounds the history passed to the entry agent.
3. **Dependency injection.** [AiPlatformModule](../back-end/src/modules/ai-platform/ai-platform.module.ts) binds `AgentRunner` to `LangChainAgentRunner`. Both agents use this adapter.
4. **Infrastructure.** [LangChainAgentRunner](../back-end/src/modules/ai-platform/infra/langchain/langchain-agent-runner.ts) validates the team and invokes the entry agent. Each invocation, including a delegation, creates a LangChain.js agent using the same code.

```ts
const agent = createAgent({
  model: createChatModel(),
  tools: toolsOf(definition),
  systemPrompt: fill(definition.instructions),
});
```

The runner substitutes `{product}` and `{today}` at runtime. It resolves each tool source by kind. A `business` source wraps a registered function, a `catalog` source expands into enabled action tools, and an `agent` source wraps a call to another agent.

## How delegation works

Suppose the user asks which contact lists are available in Brevo. The strategist can call the operator as a tool with this input.

```json
{ "task": "List the available contact lists in Brevo and return their names and IDs." }
```

```mermaid
sequenceDiagram
    actor User
    participant S as Campaign strategist
    participant O as Product operator
    participant E as Action executor
    User->>S: Which contact lists can I use?
    S->>O: product_operator({task})
    O->>E: Call an enabled list lookup tool
    E-->>O: Product result
    O-->>S: Names and IDs as a text tool result
    S-->>User: Present the available lists
```

The runner gives the operator a single message with `role: 'user'` and `content: task`. The operator can chain several actions within that invocation. Each new delegation starts fresh, so the strategist must include any relevant details from earlier turns. The runner returns the operator's final text, truncated if necessary, to the strategist.

For example, **previewing a campaign and saving it are separate steps**. The strategist calls `present_campaign_draft` to produce a preview card. Once the user approves, the strategist must include the target list, campaign name, subject, preview text, body, call to action and URL in the save task. Passing only “save it” would leave the operator without the approved content.

## Limits, failures and traces

- Business and catalog calls share the turn's `AGENT_MAX_TOOL_CALLS` budget. Delegation itself consumes no budget unit. All invocations share the `AGENT_TIMEOUT_MS` deadline.
- A successful delegation means the operator returned an answer. It may still report a failed product action or missing information. Check the catalog call result before claiming a change succeeded.
- If the operator throws, the delegation tool returns an `agent_failed` result to the strategist. If the shared deadline has expired, the runner propagates the error to the chat use case.
- In [traces](observability.md), look for nested `invoke_agent` spans under `chat.turn`. The delegation record identifies the strategist as caller and the operator as target. Catalog records identify the operator as caller. They can appear before the delegation record because the runner records delegation after the operator returns.
- The backend executes product requests and validates action arguments. Keep credentials out of prompts and delegated tasks. See [Guardrails](guardrails.md).

## Adding a specialist

Define an `AgentDefinition` alongside the existing agents, register it in `CHAT_AGENT_TEAM.agents`, and add an `agent` tool referencing its ID to each intended caller. Registration alone does not make the specialist reachable. Change `entryAgentId` only if the new agent should receive the conversation directly.

Reuse the existing runner for supported tool kinds. The [team validation tests](../back-end/src/modules/ai-platform/domain/agent-definition.spec.ts) are the starting point for checking the wiring. The runner rejects duplicate IDs, a missing entry agent, unknown agent or business tool references, and delegation cycles reachable from the entry agent.
