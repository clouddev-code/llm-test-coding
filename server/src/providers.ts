import {AnthropicVertex} from '@anthropic-ai/vertex-sdk';
import {BedrockRuntimeClient, ConverseCommand} from '@aws-sdk/client-bedrock-runtime';
import {GoogleGenAI, type GenerateContentResponseUsageMetadata} from '@google/genai';
import {buildSystemPrompt, buildUserMessage, extractCode} from './taskPrompts';
import type {CodingRequest, CodingResult, TargetConfig, UsageInfo} from './types';

// Code answers run longer than prose, and Gemini's thinking tokens share this
// budget, so keep it well above what a single-file answer needs.
const MAX_TOKENS = 16384;

function vertexConfig(): {projectId: string; region: string} {
  const projectId = process.env.VERTEX_PROJECT_ID;
  const region = process.env.VERTEX_REGION;
  if (!projectId || !region) {
    throw new Error(
      'VERTEX_PROJECT_ID and VERTEX_REGION must be set in server/.env (see .env.example). ' +
        'Also run `gcloud auth application-default login` so the SDK can authenticate.',
    );
  }
  return {projectId, region};
}

let vertexClient: AnthropicVertex | null = null;
export function getVertexClient(): AnthropicVertex {
  if (!vertexClient) {
    vertexClient = new AnthropicVertex(vertexConfig());
  }
  return vertexClient;
}

// Gemini on Vertex AI shares the Vertex project/region and Application
// Default Credentials with the Anthropic targets.
let geminiClient: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI {
  if (!geminiClient) {
    const {projectId, region} = vertexConfig();
    geminiClient = new GoogleGenAI({vertexai: true, project: projectId, location: region});
  }
  return geminiClient;
}

// Bedrock uses the AWS SDK default credential chain (env vars, AWS_PROFILE,
// SSO cache, ...). BEDROCK_REGION is the source Region the inference profile
// is invoked from.
let bedrockClient: BedrockRuntimeClient | null = null;
function getBedrockClient(): BedrockRuntimeClient {
  if (!bedrockClient) {
    const region = process.env.BEDROCK_REGION;
    if (!region) {
      throw new Error('BEDROCK_REGION must be set in server/.env (see .env.example).');
    }
    bedrockClient = new BedrockRuntimeClient({region});
  }
  return bedrockClient;
}

export async function generateCode(target: TargetConfig, req: CodingRequest): Promise<CodingResult> {
  const started = Date.now();
  try {
    const systemPrompt = buildSystemPrompt(req.language);
    const userMessage = buildUserMessage(req);
    let text: string;
    let usage: UsageInfo | undefined;

    if (target.provider === 'gemini') {
      // Vertex AI caps unary calls at 10 minutes but streaming calls at 20,
      // so stream and concatenate to give slow thinking models more room.
      const stream = await getGeminiClient().models.generateContentStream({
        model: target.model,
        contents: userMessage,
        config: {
          systemInstruction: systemPrompt,
          maxOutputTokens: target.maxTokens ?? MAX_TOKENS,
          thinkingConfig: target.thinkingLevel ? {thinkingLevel: target.thinkingLevel} : undefined,
        },
      });
      text = '';
      let meta: GenerateContentResponseUsageMetadata | undefined;
      for await (const chunk of stream) {
        text += chunk.text ?? '';
        // Usage is cumulative; the last chunk carries the final totals.
        meta = chunk.usageMetadata ?? meta;
      }
      usage = meta
        ? {
            inputTokens: meta.promptTokenCount ?? 0,
            // Billed output = visible text + thinking tokens.
            outputTokens: (meta.candidatesTokenCount ?? 0) + (meta.thoughtsTokenCount ?? 0),
            // Vertex AI applies implicit caching automatically; only reads
            // are reported.
            cacheCreationInputTokens: 0,
            cacheReadInputTokens: meta.cachedContentTokenCount ?? 0,
          }
        : undefined;
    } else if (target.provider === 'bedrock') {
      const response = await getBedrockClient().send(
        new ConverseCommand({
          modelId: target.model,
          system: [{text: systemPrompt}],
          messages: [{role: 'user', content: [{text: userMessage}]}],
          inferenceConfig: {maxTokens: target.maxTokens ?? MAX_TOKENS},
        }),
      );
      // Reasoning models also return (redacted) reasoningContent blocks;
      // keep only the visible text.
      text = (response.output?.message?.content ?? [])
        .map(block => block.text)
        .filter((t): t is string => t !== undefined)
        .join('\n');
      usage = response.usage
        ? {
            inputTokens: response.usage.inputTokens ?? 0,
            outputTokens: response.usage.outputTokens ?? 0,
            cacheCreationInputTokens: response.usage.cacheWriteInputTokens ?? 0,
            cacheReadInputTokens: response.usage.cacheReadInputTokens ?? 0,
          }
        : undefined;
    } else {
      const response = await getVertexClient().messages.create({
        model: target.model,
        max_tokens: target.maxTokens ?? MAX_TOKENS,
        system: [{type: 'text', text: systemPrompt, cache_control: {type: 'ephemeral'}}],
        messages: [{role: 'user', content: userMessage}],
      });
      text = response.content
        .filter(block => block.type === 'text')
        .map(block => (block as {text: string}).text)
        .join('\n');
      usage = response.usage
        ? {
            inputTokens: response.usage.input_tokens,
            outputTokens: response.usage.output_tokens,
            cacheCreationInputTokens: response.usage.cache_creation_input_tokens ?? 0,
            cacheReadInputTokens: response.usage.cache_read_input_tokens ?? 0,
          }
        : undefined;
    }

    return {
      targetId: target.id,
      label: target.label,
      provider: target.provider,
      model: target.model,
      ok: true,
      code: extractCode(text),
      latencyMs: Date.now() - started,
      usage,
    };
  } catch (err) {
    return {
      targetId: target.id,
      label: target.label,
      provider: target.provider,
      model: target.model,
      ok: false,
      code: '',
      latencyMs: Date.now() - started,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
