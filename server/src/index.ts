import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import {generateCode} from './providers';
import {runJudge} from './judge';
import {TARGETS, targetFor} from './targets';
import {LANGUAGES} from './taskPrompts';
import type {JudgeCandidate, Language} from './types';

const app = express();
app.use(cors());
app.use(express.json({limit: '1mb'}));

const PORT = Number(process.env.PORT) || 8791;
const JUDGE_TARGET_ID = process.env.JUDGE_TARGET_ID || TARGETS[0].id;

app.get('/api/health', (_req, res) => {
  res.json({ok: true});
});

app.get('/api/targets', (_req, res) => {
  res.json({
    targets: TARGETS.map(({id, label, provider, model}) => ({id, label, provider, model})),
    judgeTargetId: JUDGE_TARGET_ID,
  });
});

app.post('/api/generate/compare', async (req, res) => {
  const {language, instruction, sourceCode, targetIds} = req.body as {
    language?: Language;
    instruction?: string;
    sourceCode?: string;
    targetIds?: string[];
  };

  if (!language || !LANGUAGES.includes(language)) {
    res.status(400).json({error: `language must be one of: ${LANGUAGES.join(', ')}`});
    return;
  }
  if (!instruction || typeof instruction !== 'string' || !instruction.trim()) {
    res.status(400).json({error: 'instruction is required'});
    return;
  }
  if (!Array.isArray(targetIds) || targetIds.length === 0) {
    res.status(400).json({error: 'targetIds must be a non-empty array'});
    return;
  }
  const targets = targetIds.map(id => targetFor(id));
  const missing = targetIds.filter((id, i) => !targets[i]);
  if (missing.length > 0) {
    res.status(400).json({error: `Unknown target id(s): ${missing.join(', ')}`});
    return;
  }

  const results = await Promise.all(
    targets.map(target => generateCode(target!, {language, instruction, sourceCode})),
  );
  res.json({results});
});

app.post('/api/judge', async (req, res) => {
  const {language, instruction, sourceCode, candidates} = req.body as {
    language?: Language;
    instruction?: string;
    sourceCode?: string;
    candidates?: JudgeCandidate[];
  };

  if (!language || !LANGUAGES.includes(language)) {
    res.status(400).json({error: `language must be one of: ${LANGUAGES.join(', ')}`});
    return;
  }
  if (!instruction || typeof instruction !== 'string' || !instruction.trim()) {
    res.status(400).json({error: 'instruction is required'});
    return;
  }
  if (!Array.isArray(candidates) || candidates.length < 2) {
    res.status(400).json({error: 'At least 2 candidates are required'});
    return;
  }

  try {
    const result = await runJudge(JUDGE_TARGET_ID, language, instruction, sourceCode, candidates);
    res.json(result);
  } catch (err) {
    res.status(500).json({error: err instanceof Error ? err.message : String(err)});
  }
});

app.listen(PORT, () => {
  console.log(`Coding-comparison server listening on http://localhost:${PORT}`);
});
