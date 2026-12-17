/** No language model is configured on the server (e.g. OPENAI_API_KEY is missing). */
export class LlmNotConfiguredError extends Error {
  constructor() {
    super('No LLM is configured. Set OPENAI_API_KEY (and optionally LLM_MODEL) in the root .env.');
  }
}
