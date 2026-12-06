import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeTopicCounts,
  createSafeId,
  filterQuestions,
  formatQuestionsAsCsv,
  formatQuestionsAsJson,
  parseQuestionsInput,
  sanitizeCategorizeAssignments,
  validateQuestionsBatch,
  validateQuestionText,
  validateTopicInput,
} from './questionParser';
import { BLUEPRINT_LIMITS, type Question, type Topic } from '../types';

const sampleTopics: Topic[] = [
  { id: 'topic_math', name: 'Mathematics', description: 'Algebra, calculus', createdAt: 1, updatedAt: 1 },
  { id: 'topic_sci', name: 'Science', description: 'Physics, chemistry, biology', createdAt: 2, updatedAt: 2 },
  { id: 'topic_js', name: 'JavaScript', description: 'Web and JS', createdAt: 3, updatedAt: 3 },
];

test('parseQuestionsInput cleans bullets, numbers, Q-prefixes, and ignores blank lines', () => {
  const raw = `
    1. What is the derivative of sin(x)?
    - How does photosynthesis work?
    Q3: Explain event delegation in JavaScript.
    *   What is Avogadro's number?

    2) Solve 2x + 5 = 15
  `;
  const parsed = parseQuestionsInput(raw);
  assert.deepEqual(parsed, [
    'What is the derivative of sin(x)?',
    'How does photosynthesis work?',
    'Explain event delegation in JavaScript.',
    "What is Avogadro's number?",
    'Solve 2x + 5 = 15',
  ]);
});

test('validateQuestionsBatch rejects empty input and oversized questions', () => {
  assert.equal(validateQuestionsBatch([]).valid, false);
  assert.equal(validateQuestionsBatch(['a'.repeat(BLUEPRINT_LIMITS.QUESTION_TEXT_MAX + 1)]).valid, false);
  assert.equal(validateQuestionsBatch(['Valid question?']).valid, true);
});

test('validateQuestionText trims and enforces blueprint bounds', () => {
  assert.equal(validateQuestionText('   ').valid, false);
  const ok = validateQuestionText('  What is gravity?  ');
  assert.equal(ok.valid, true);
  assert.equal(ok.normalized, 'What is gravity?');
});

test('validateTopicInput prevents empty names, duplicates, and oversized values', () => {
  assert.equal(validateTopicInput('  ', '', sampleTopics).valid, false);
  assert.equal(validateTopicInput('mathematics', '', sampleTopics).valid, false);
  assert.equal(validateTopicInput('Mathematics', 'Updated', sampleTopics, 'topic_math').valid, true);
  assert.equal(validateTopicInput('a'.repeat(81), '', sampleTopics).valid, false);
  assert.equal(validateTopicInput('History', 'd'.repeat(241), sampleTopics).valid, false);
  assert.equal(validateTopicInput('History', 'World events', sampleTopics).valid, true);
});

test('sanitizeCategorizeAssignments rejects hallucinated topic IDs and preserves exact questions', () => {
  const questions = [
    'What is 2 + 2?',
    'Explain closures in JS.',
    'What is the capital of France?',
    'What is Newtons second law?',
  ];
  const modelOutput = [
    { index: 0, topicId: 'topic_math' },
    { index: 1, topicId: 'JavaScript' }, // name fallback allowed only for user's own topic
    { index: 2, topicId: 'hallucinated_geography_topic' }, // must become ''
    // index 3 omitted by model -> must become '' without dropping the question
    { index: 99, topicId: 'topic_sci' }, // out of range ignored
  ];

  const sanitized = sanitizeCategorizeAssignments(questions, modelOutput, sampleTopics);
  assert.deepEqual(sanitized, [
    { text: 'What is 2 + 2?', topicId: 'topic_math' },
    { text: 'Explain closures in JS.', topicId: 'topic_js' },
    { text: 'What is the capital of France?', topicId: '' },
    { text: 'What is Newtons second law?', topicId: '' },
  ]);
});

test('filterQuestions and computeTopicCounts work accurately across views', () => {
  const questions: Question[] = [
    { id: 'q1', text: 'What is sin(x)?', topicId: 'topic_math', createdAt: 100, updatedAt: 100 },
    { id: 'q2', text: 'Explain DOM bubbling', topicId: 'topic_js', createdAt: 200, updatedAt: 200 },
    { id: 'q3', text: 'Unmatched question', topicId: '', createdAt: 300, updatedAt: 300 },
  ];

  const counts = computeTopicCounts(questions, sampleTopics);
  assert.equal(counts.total, 3);
  assert.equal(counts.uncategorized, 1);
  assert.equal(counts.byTopicId['topic_math'], 1);
  assert.equal(counts.byTopicId['topic_sci'], 0);
  assert.equal(counts.byTopicId['topic_js'], 1);

  assert.equal(filterQuestions(questions, 'all', '').length, 3);
  assert.equal(filterQuestions(questions, 'topic_js', '').length, 1);
  assert.equal(filterQuestions(questions, 'uncategorized', '').length, 1);
  assert.equal(filterQuestions(questions, 'all', 'bubbling').length, 1);
});

test('CSV and JSON formatters escape commas/quotes and map topic names', () => {
  const topicsMap = new Map(sampleTopics.map((t) => [t.id, t]));
  const qs: Question[] = [
    { id: 'q1', text: 'Compare "let", "const", and var?', topicId: 'topic_js', createdAt: 1700000000000, updatedAt: 1700000000000 },
    { id: 'q2', text: 'Misc item', topicId: '', createdAt: 1700000000000, updatedAt: 1700000000000 },
  ];

  const csv = formatQuestionsAsCsv(qs, topicsMap);
  assert.match(csv, /^Topic,Question,SavedAt\n/);
  assert.match(csv, /JavaScript,"Compare ""let"", ""const"", and var\?"/);
  assert.match(csv, /Uncategorized,Misc item/);

  const parsedJson = JSON.parse(formatQuestionsAsJson(qs, topicsMap));
  assert.equal(parsedJson[0].topic, 'JavaScript');
  assert.equal(parsedJson[1].topic, 'Uncategorized');
});

test('createSafeId produces Firestore-rule compliant IDs', () => {
  const id = createSafeId('topic');
  assert.ok(id.length >= 1 && id.length <= BLUEPRINT_LIMITS.ID_MAX);
  assert.match(id, BLUEPRINT_LIMITS.ID_PATTERN);
});
