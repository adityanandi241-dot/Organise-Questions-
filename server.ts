import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { createServer as createViteServer } from 'vite';
import { sanitizeCategorizeAssignments, validateQuestionsBatch } from './src/utils/questionParser';
import { BLUEPRINT_LIMITS } from './src/types';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;

interface IncomingTopic {
  id: string;
  name: string;
  description?: string;
}

function getGenAIClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function callGeminiWithRetry(
  ai: GoogleGenAI,
  questions: string[],
  topics: IncomingTopic[]
): Promise<Array<{ index?: unknown; topicId?: unknown }>> {
  const topicsBlock = topics
    .map((t) =>
      t.description?.trim()
        ? `- id: "${t.id}" | name: "${t.name}" | description: "${t.description.trim()}"`
        : `- id: "${t.id}" | name: "${t.name}"`
    )
    .join('\n');

  const questionsBlock = questions.map((q, idx) => `${idx}: ${q}`).join('\n');

  const prompt = [
    'Topics (ONLY use one of these exact topic IDs, or "" if none fit):',
    topicsBlock,
    '',
    'Questions to categorize:',
    questionsBlock,
  ].join('\n');

  const systemInstruction = [
    'You are a strict question classifier.',
    'Assign each numbered question to the single best matching topic ID from the provided list.',
    'Rules:',
    '1. Only use an exact topic "id" from the provided Topics list.',
    '2. If a question clearly does not belong to any of the provided topics, return "" (empty string) for topicId.',
    '3. Never invent new topics and never omit any question index.',
    '4. Return a JSON array with one object per question index from 0 to N-1.',
  ].join('\n');

  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await ai.models.generateContent({
        model: 'gemini-3.1-flash-lite',
        contents: prompt,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                index: {
                  type: Type.INTEGER,
                  description: 'Zero-based index of the input question.',
                },
                topicId: {
                  type: Type.STRING,
                  description: 'Exact matching topic id from the provided list, or empty string if none match.',
                },
              },
              required: ['index', 'topicId'],
            },
          },
        },
      });

      const rawText = (response.text ?? '[]').trim();
      const parsed = JSON.parse(rawText);
      if (!Array.isArray(parsed)) {
        throw new Error('Model returned a non-array categorization payload.');
      }
      return parsed;
    } catch (err) {
      lastError = err;
      const status = typeof err === 'object' && err !== null && 'status' in err ? Number((err as { status?: unknown }).status) : 0;
      const retryable = status === 429 || status >= 500 || status === 0;
      if (!retryable || attempt === 1) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 750 * (attempt + 1)));
    }
  }
  throw lastError;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '512kb' }));

  app.post('/api/categorize', async (req, res) => {
    try {
      const rawQuestions = req.body?.questions;
      const rawTopics = req.body?.topics;

      if (!Array.isArray(rawQuestions)) {
        res.status(400).json({ error: 'Request must include a "questions" array.' });
        return;
      }
      if (!Array.isArray(rawTopics) || rawTopics.length === 0) {
        res.status(400).json({ error: 'Create at least one topic before categorizing questions.' });
        return;
      }
      if (rawTopics.length > 100) {
        res.status(400).json({ error: 'Up to 100 topics are supported per categorization request.' });
        return;
      }

      const questions = rawQuestions
        .filter((item): item is string => typeof item === 'string')
        .map((q) => q.trim())
        .filter((q) => q.length > 0);

      const batchCheck = validateQuestionsBatch(questions);
      if (!batchCheck.valid) {
        res.status(400).json({ error: batchCheck.error });
        return;
      }

      const topics: IncomingTopic[] = [];
      for (const item of rawTopics) {
        if (!item || typeof item !== 'object') continue;
        const id = typeof item.id === 'string' ? item.id.trim() : '';
        const name = typeof item.name === 'string' ? item.name.trim() : '';
        const description = typeof item.description === 'string' ? item.description.trim().slice(0, BLUEPRINT_LIMITS.TOPIC_DESC_MAX) : '';
        if (id && name && BLUEPRINT_LIMITS.ID_PATTERN.test(id) && name.length <= BLUEPRINT_LIMITS.TOPIC_NAME_MAX) {
          topics.push({ id, name, description });
        }
      }

      if (topics.length === 0) {
        res.status(400).json({ error: 'No valid topics were provided.' });
        return;
      }

      const ai = getGenAIClient();
      if (!ai) {
        res.status(503).json({
          error: 'Categorization service is not configured. Please check GEMINI_API_KEY in Settings > Secrets.',
        });
        return;
      }

      const assignments = await callGeminiWithRetry(ai, questions, topics);
      const results = sanitizeCategorizeAssignments(questions, assignments, topics);

      res.json({ results });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to categorize questions.';
      const status =
        typeof error === 'object' && error !== null && 'status' in error && typeof (error as { status?: unknown }).status === 'number'
          ? (error as { status: number }).status
          : 500;
      const safeStatus = status >= 400 && status < 600 ? status : 500;
      console.error('Categorization API error:', error);
      res.status(safeStatus).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TopicBank server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
