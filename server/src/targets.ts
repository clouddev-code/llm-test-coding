import {ThinkingLevel} from '@google/genai';
import type {TargetConfig} from './types';

// The provider/model axis is configured here, not in .env — it's a list, not
// a single value. Add more entries to compare additional providers/models.
export const TARGETS: TargetConfig[] = [
  {
    id: 'vertex-opus-5-5',
    label: 'Vertex AI — Claude Opus 5.5',
    provider: 'vertex',
    model: 'claude-opus-5-5',
  },
  {
    id: 'gemini-4-argon-high',
    label: 'Vertex AI — Gemini 4 Argon (thinking: high)',
    provider: 'gemini',
    model: 'gemini-4-argon',
    thinkingLevel: ThinkingLevel.HIGH,
  },
  {
    id: 'gemini-4-carbon-high',
    label: 'Vertex AI — Gemini 4 Carbon (thinking: high)',
    provider: 'gemini',
    model: 'gemini-4-carbon',
    thinkingLevel: ThinkingLevel.HIGH,
  },
  {
    id: 'gemini-4-neon-high',
    label: 'Vertex AI — Gemini 4 Neon (thinking: high)',
    provider: 'gemini',
    model: 'gemini-4-neon',
    thinkingLevel: ThinkingLevel.HIGH,
  },
  {
    id: 'gemini-4-hydrogen-xhigh',
    label: 'Vertex AI — Gemini 4 Hydrogen (thinking: xhigh)',
    provider: 'gemini',
    model: 'gemini-4-hydrogen',
    thinkingLevel: ThinkingLevel.XHIGH,
    // xhigh can burn 32K+ thinking tokens on its own; 65536 is the model's
    // output cap.
    maxTokens: 65536,
  },
  {
    id: 'bedrock-ergo-1-0',
    label: 'Amazon Bedrock — Amazon Ergo 1.0',
    provider: 'bedrock',
    // US cross-Region inference profile; Ergo has no on-demand (single-Region)
    // throughput. It also routes to us-west-1, so SCP region restrictions must
    // allow every destination Region of the profile.
    model: 'us.amazon.ergo-1.0',
  },
];

export function targetFor(id: string): TargetConfig | undefined {
  return TARGETS.find(t => t.id === id);
}
