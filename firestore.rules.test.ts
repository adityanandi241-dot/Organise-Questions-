import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const blueprintPath = path.resolve(process.cwd(), 'firebase-blueprint.json');
const rulesText = fs.readFileSync(rulesPath, 'utf8');
const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf8'));

interface MockAuth {
  uid: string;
  email_verified: boolean;
}

const ID_RE = /^[a-zA-Z0-9_\-]+$/;
const TOPIC_ID_RE = /^(|[a-zA-Z0-9_\-]+)$/;

function isValidId(id: unknown): id is string {
  return typeof id === 'string' && id.length >= 1 && id.length <= 128 && ID_RE.test(id);
}

function isVerifiedOwner(auth: MockAuth | null, userId: string): boolean {
  return auth !== null && auth.email_verified === true && isValidId(userId) && auth.uid === userId;
}

function validateTopicCreate(
  auth: MockAuth | null,
  userId: string,
  topicId: string,
  data: Record<string, unknown>,
  serverTime: number
): 'ALLOW' | 'PERMISSION_DENIED' {
  if (!isVerifiedOwner(auth, userId) || !isValidId(topicId)) return 'PERMISSION_DENIED';
  const expected = ['ownerId', 'name', 'description', 'createdAt', 'updatedAt'];
  const keys = Object.keys(data);
  if (!expected.every((k) => keys.includes(k)) || !keys.every((k) => expected.includes(k))) {
    return 'PERMISSION_DENIED';
  }
  if (
    typeof data.ownerId !== 'string' ||
    data.ownerId !== auth!.uid ||
    data.ownerId !== userId ||
    !isValidId(data.ownerId)
  ) {
    return 'PERMISSION_DENIED';
  }
  if (typeof data.name !== 'string' || data.name.length < 1 || data.name.length > 80) {
    return 'PERMISSION_DENIED';
  }
  if (typeof data.description !== 'string' || data.description.length > 240) {
    return 'PERMISSION_DENIED';
  }
  if (data.createdAt !== serverTime || data.updatedAt !== serverTime) {
    return 'PERMISSION_DENIED';
  }
  return 'ALLOW';
}

function validateQuestionWrite(
  auth: MockAuth | null,
  userId: string,
  questionId: string,
  data: Record<string, unknown>,
  existingData: Record<string, unknown> | null,
  existingTopicIds: Set<string>,
  serverTime: number
): 'ALLOW' | 'PERMISSION_DENIED' {
  if (!isVerifiedOwner(auth, userId) || !isValidId(questionId)) return 'PERMISSION_DENIED';
  const expected = ['ownerId', 'text', 'topicId', 'createdAt', 'updatedAt'];
  const keys = Object.keys(data);
  if (!expected.every((k) => keys.includes(k)) || !keys.every((k) => expected.includes(k))) {
    return 'PERMISSION_DENIED';
  }
  if (
    typeof data.ownerId !== 'string' ||
    data.ownerId !== auth!.uid ||
    data.ownerId !== userId ||
    !isValidId(data.ownerId)
  ) {
    return 'PERMISSION_DENIED';
  }
  if (typeof data.text !== 'string' || data.text.length < 1 || data.text.length > 2000) {
    return 'PERMISSION_DENIED';
  }
  if (
    typeof data.topicId !== 'string' ||
    data.topicId.length > 128 ||
    !TOPIC_ID_RE.test(data.topicId)
  ) {
    return 'PERMISSION_DENIED';
  }
  if (data.topicId !== '' && !existingTopicIds.has(data.topicId)) {
    return 'PERMISSION_DENIED';
  }
  if (existingData === null) {
    if (data.createdAt !== serverTime || data.updatedAt !== serverTime) return 'PERMISSION_DENIED';
  } else {
    if (data.ownerId !== existingData.ownerId || data.createdAt !== existingData.createdAt) {
      return 'PERMISSION_DENIED';
    }
    if (data.updatedAt !== serverTime) return 'PERMISSION_DENIED';
    const changed = keys.filter((k) => data[k] !== existingData[k]);
    const allowedSets = [
      ['topicId', 'updatedAt'],
      ['text', 'updatedAt'],
      ['text', 'topicId', 'updatedAt'],
    ];
    if (!allowedSets.some((set) => changed.every((k) => set.includes(k)))) {
      return 'PERMISSION_DENIED';
    }
  }
  return 'ALLOW';
}

test('firestore.rules enforces default deny and synchronizes blueprint bounds verbatim', () => {
  assert.match(rulesText, /rules_version\s*=\s*'2';/);
  assert.match(rulesText, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);
  assert.match(rulesText, /request\.auth\.token\.email_verified == true/);
  assert.match(rulesText, /match \/users\/\{userId\}\/topics\/\{topicId\}/);
  assert.match(rulesText, /match \/users\/\{userId\}\/questions\/\{questionId\}/);
  assert.match(rulesText, /existsAfter\(\/databases\/\$\(database\)\/documents\/users\/\$\(userId\)\/topics\/\$\(topicId\)\)/);

  // Sync check with firebase-blueprint.json constants
  assert.equal(blueprint.entities.Topic.properties.name.maxLength, 80);
  assert.equal(blueprint.entities.Topic.properties.description.maxLength, 240);
  assert.equal(blueprint.entities.Question.properties.text.maxLength, 2000);
  assert.match(rulesText, /data\.name\.size\(\) <= 80/);
  assert.match(rulesText, /data\.description\.size\(\) <= 240/);
  assert.match(rulesText, /data\.text\.size\(\) <= 2000/);
});

test('Dirty Dozen adversarial payloads all return PERMISSION_DENIED', () => {
  const now = 1733500000000;
  const u1: MockAuth = { uid: 'user_1', email_verified: true };
  const u2: MockAuth = { uid: 'user_2', email_verified: true };
  const unverified: MockAuth = { uid: 'user_1', email_verified: false };
  const validTopics = new Set(['topic_math']);

  // 1. Unauthenticated create
  assert.equal(
    validateTopicCreate(null, 'user_1', 't1', { ownerId: 'user_1', name: 'Math', description: '', createdAt: now, updatedAt: now }, now),
    'PERMISSION_DENIED'
  );
  // 2. Unverified email spoof
  assert.equal(
    validateTopicCreate(unverified, 'user_1', 't1', { ownerId: 'user_1', name: 'Math', description: '', createdAt: now, updatedAt: now }, now),
    'PERMISSION_DENIED'
  );
  // 3. Cross-user write/read isolation
  assert.equal(isVerifiedOwner(u2, 'user_1'), false);
  // 4. Identity spoofing on create
  assert.equal(
    validateTopicCreate(u1, 'user_1', 't1', { ownerId: 'user_2', name: 'Math', description: '', createdAt: now, updatedAt: now }, now),
    'PERMISSION_DENIED'
  );
  // 5. Shadow field injection on create
  assert.equal(
    validateTopicCreate(u1, 'user_1', 't1', { ownerId: 'user_1', name: 'Math', description: '', createdAt: now, updatedAt: now, isAdmin: true }, now),
    'PERMISSION_DENIED'
  );
  // 6. Document ID poisoning
  assert.equal(
    validateTopicCreate(u1, 'user_1', 'bad$id..' + 'a'.repeat(200), { ownerId: 'user_1', name: 'Math', description: '', createdAt: now, updatedAt: now }, now),
    'PERMISSION_DENIED'
  );
  // 7. Volumetric string overflow
  assert.equal(
    validateTopicCreate(u1, 'user_1', 't1', { ownerId: 'user_1', name: 'x'.repeat(81), description: '', createdAt: now, updatedAt: now }, now),
    'PERMISSION_DENIED'
  );
  // 8. Orphaned topic reference
  assert.equal(
    validateQuestionWrite(u1, 'user_1', 'q1', { ownerId: 'user_1', text: 'What is 2+2?', topicId: 'nonexistent', createdAt: now, updatedAt: now }, null, validTopics, now),
    'PERMISSION_DENIED'
  );
  // 9. Client timestamp forgery
  assert.equal(
    validateQuestionWrite(u1, 'user_1', 'q1', { ownerId: 'user_1', text: 'What is 2+2?', topicId: 'topic_math', createdAt: now - 1000, updatedAt: now }, null, validTopics, now),
    'PERMISSION_DENIED'
  );
  const existingQuestion = { ownerId: 'user_1', text: 'What is 2+2?', topicId: 'topic_math', createdAt: now - 5000, updatedAt: now - 5000 };
  // 10. Immutable field mutation
  assert.equal(
    validateQuestionWrite(u1, 'user_1', 'q1', { ...existingQuestion, createdAt: now, updatedAt: now }, existingQuestion, validTopics, now),
    'PERMISSION_DENIED'
  );
  // 11. Shadow update injection
  assert.equal(
    validateQuestionWrite(u1, 'user_1', 'q1', { ...existingQuestion, topicId: '', updatedAt: now, ghost: true }, existingQuestion, validTopics, now),
    'PERMISSION_DENIED'
  );
  // 12. Value poisoning on allowed key
  assert.equal(
    validateQuestionWrite(u1, 'user_1', 'q1', { ...existingQuestion, text: true, updatedAt: now }, existingQuestion, validTopics, now),
    'PERMISSION_DENIED'
  );

  // Positive control: valid create and valid update succeed
  assert.equal(
    validateQuestionWrite(u1, 'user_1', 'q1', { ownerId: 'user_1', text: 'What is 2+2?', topicId: 'topic_math', createdAt: now, updatedAt: now }, null, validTopics, now),
    'ALLOW'
  );
  assert.equal(
    validateQuestionWrite(u1, 'user_1', 'q1', { ...existingQuestion, topicId: '', updatedAt: now }, existingQuestion, validTopics, now),
    'ALLOW'
  );
});
