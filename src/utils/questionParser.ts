import { BLUEPRINT_LIMITS, type CategorizedItem, type Question, type Topic } from '../types';

const LEADING_LIST_PREFIX_RE = /^(?:[-*•]\s+|\d+[.)]\s+|Q\d+[:.)]\s+)/i;

/**
 * Parses raw multi-line user input into individual cleaned question strings.
 * Strips optional bullet or numbered list prefixes, trims whitespace, and ignores empty lines.
 */
export function parseQuestionsInput(raw: string): string[] {
  if (!raw || !raw.trim()) return [];
  const lines = raw.split(/\r?\n/);
  const questions: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const cleaned = trimmed.replace(LEADING_LIST_PREFIX_RE, '').trim();
    if (cleaned.length > 0) {
      questions.push(cleaned);
    }
  }
  return questions;
}

/**
 * Validates a list of parsed questions against Firestore blueprint constraints.
 */
export function validateQuestionsBatch(questions: string[]): { valid: boolean; error?: string } {
  if (questions.length === 0) {
    return { valid: false, error: 'Enter at least one question before categorizing.' };
  }
  if (questions.length > 100) {
    return { valid: false, error: 'Please submit up to 100 questions at a time.' };
  }
  const tooLongIndex = questions.findIndex((q) => q.length > BLUEPRINT_LIMITS.QUESTION_TEXT_MAX);
  if (tooLongIndex !== -1) {
    return {
      valid: false,
      error: `Question #${tooLongIndex + 1} exceeds the ${BLUEPRINT_LIMITS.QUESTION_TEXT_MAX}-character limit.`,
    };
  }
  return { valid: true };
}

/**
 * Validates a single edited question text.
 */
export function validateQuestionText(text: string): { valid: boolean; normalized: string; error?: string } {
  const normalized = text.trim();
  if (normalized.length < BLUEPRINT_LIMITS.QUESTION_TEXT_MIN) {
    return { valid: false, normalized, error: 'Question text cannot be empty.' };
  }
  if (normalized.length > BLUEPRINT_LIMITS.QUESTION_TEXT_MAX) {
    return {
      valid: false,
      normalized,
      error: `Question must be ${BLUEPRINT_LIMITS.QUESTION_TEXT_MAX} characters or fewer.`,
    };
  }
  return { valid: true, normalized };
}

/**
 * Validates topic creation/edit input against blueprint bounds and duplicate names.
 */
export function validateTopicInput(
  name: string,
  description: string,
  existingTopics: Pick<Topic, 'id' | 'name'>[],
  excludeId?: string
): { valid: boolean; normalizedName: string; normalizedDescription: string; error?: string } {
  const normalizedName = name.trim();
  const normalizedDescription = description.trim();

  if (normalizedName.length < BLUEPRINT_LIMITS.TOPIC_NAME_MIN) {
    return {
      valid: false,
      normalizedName,
      normalizedDescription,
      error: 'Topic name is required.',
    };
  }
  if (normalizedName.length > BLUEPRINT_LIMITS.TOPIC_NAME_MAX) {
    return {
      valid: false,
      normalizedName,
      normalizedDescription,
      error: `Topic name must be ${BLUEPRINT_LIMITS.TOPIC_NAME_MAX} characters or fewer.`,
    };
  }
  if (normalizedDescription.length > BLUEPRINT_LIMITS.TOPIC_DESC_MAX) {
    return {
      valid: false,
      normalizedName,
      normalizedDescription,
      error: `Description must be ${BLUEPRINT_LIMITS.TOPIC_DESC_MAX} characters or fewer.`,
    };
  }

  const lowerName = normalizedName.toLowerCase();
  const duplicate = existingTopics.some(
    (t) => t.id !== excludeId && t.name.trim().toLowerCase() === lowerName
  );
  if (duplicate) {
    return {
      valid: false,
      normalizedName,
      normalizedDescription,
      error: `A topic named "${normalizedName}" already exists.`,
    };
  }

  return { valid: true, normalizedName, normalizedDescription };
}

/**
 * Strictly maps model classification assignments onto the original user questions
 * and guarantees every returned topicId either matches a user-defined topic or is '' (Uncategorized).
 * Prevents any hallucinated topic IDs or mutated question text.
 */
export function sanitizeCategorizeAssignments(
  questions: string[],
  rawAssignments: Array<{ index?: unknown; topicId?: unknown }>,
  allowedTopics: Pick<Topic, 'id' | 'name'>[]
): CategorizedItem[] {
  const validTopicIds = new Set(allowedTopics.map((t) => t.id));
  const topicIdByLowerName = new Map<string, string>();
  for (const topic of allowedTopics) {
    topicIdByLowerName.set(topic.name.trim().toLowerCase(), topic.id);
  }

  const assignedByIndex = new Map<number, string>();
  for (const entry of rawAssignments) {
    if (typeof entry.index !== 'number' || !Number.isInteger(entry.index)) continue;
    if (entry.index < 0 || entry.index >= questions.length) continue;
    if (assignedByIndex.has(entry.index)) continue;

    const rawTopic = typeof entry.topicId === 'string' ? entry.topicId.trim() : '';
    let resolvedId = '';
    if (rawTopic && validTopicIds.has(rawTopic)) {
      resolvedId = rawTopic;
    } else if (rawTopic) {
      const byName = topicIdByLowerName.get(rawTopic.toLowerCase());
      if (byName) resolvedId = byName;
    }
    assignedByIndex.set(entry.index, resolvedId);
  }

  return questions.map((text, index) => ({
    text,
    topicId: assignedByIndex.get(index) ?? '',
  }));
}

/**
 * Filters questions by active sidebar view ('all', 'uncategorized', or a topic ID) and search query.
 */
export function filterQuestions(
  questions: Question[],
  selectedView: string,
  searchQuery: string
): Question[] {
  const normalizedSearch = searchQuery.trim().toLowerCase();
  return questions.filter((q) => {
    if (selectedView === 'uncategorized') {
      if (q.topicId !== '') return false;
    } else if (selectedView !== 'all') {
      if (q.topicId !== selectedView) return false;
    }
    if (normalizedSearch && !q.text.toLowerCase().includes(normalizedSearch)) {
      return false;
    }
    return true;
  });
}

/**
 * Computes question counts per topic ID plus total and uncategorized counts.
 */
export function computeTopicCounts(questions: Question[], topics: Topic[]): {
  total: number;
  uncategorized: number;
  byTopicId: Record<string, number>;
} {
  const validIds = new Set(topics.map((t) => t.id));
  const byTopicId: Record<string, number> = {};
  for (const t of topics) {
    byTopicId[t.id] = 0;
  }

  let uncategorized = 0;
  for (const q of questions) {
    if (q.topicId && validIds.has(q.topicId)) {
      byTopicId[q.topicId] += 1;
    } else {
      uncategorized += 1;
    }
  }

  return {
    total: questions.length,
    uncategorized,
    byTopicId,
  };
}

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function formatQuestionsAsCsv(questions: Question[], topicsById: Map<string, Topic>): string {
  const header = 'Topic,Question,SavedAt';
  const rows = questions.map((q) => {
    const topicName = q.topicId ? topicsById.get(q.topicId)?.name ?? 'Uncategorized' : 'Uncategorized';
    const isoDate = new Date(q.createdAt).toISOString();
    return [escapeCsvCell(topicName), escapeCsvCell(q.text), escapeCsvCell(isoDate)].join(',');
  });
  return [header, ...rows].join('\n');
}

export function formatQuestionsAsJson(questions: Question[], topicsById: Map<string, Topic>): string {
  const payload = questions.map((q) => ({
    topic: q.topicId ? topicsById.get(q.topicId)?.name ?? 'Uncategorized' : 'Uncategorized',
    question: q.text,
    savedAt: new Date(q.createdAt).toISOString(),
  }));
  return JSON.stringify(payload, null, 2);
}

/**
 * Generates a Firestore-rule-safe alphanumeric document ID (matches ^[a-zA-Z0-9_\-]+$).
 */
export function createSafeId(prefix: string): string {
  const randomPart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${randomPart}`.slice(0, BLUEPRINT_LIMITS.ID_MAX);
}
