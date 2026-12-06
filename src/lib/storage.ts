import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { BLUEPRINT_LIMITS, type CategorizedItem, type Question, type Topic } from '../types';
import { createSafeId } from '../utils/questionParser';

const LOCAL_TOPICS_KEY = 'topicbank_local_topics_v1';
const LOCAL_QUESTIONS_KEY = 'topicbank_local_questions_v1';
const LOCAL_SEEDED_KEY = 'topicbank_local_seeded_v1';

function toMillis(value: unknown): number {
  if (value instanceof Timestamp) return value.toMillis();
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return Date.now();
}

export function getStarterSeedData(): { topics: Topic[]; questions: Question[] } {
  const now = Date.now();
  const topics: Topic[] = [
    {
      id: 'topic_math',
      name: 'Mathematics',
      description: 'Algebra, calculus, geometry, and probability',
      createdAt: now - 300000,
      updatedAt: now - 300000,
    },
    {
      id: 'topic_science',
      name: 'Science',
      description: 'Physics, chemistry, biology, and earth science',
      createdAt: now - 200000,
      updatedAt: now - 200000,
    },
    {
      id: 'topic_history',
      name: 'History',
      description: 'World history, timelines, and historical events',
      createdAt: now - 100000,
      updatedAt: now - 100000,
    },
  ];

  const questions: Question[] = [
    {
      id: 'q_seed_1',
      text: 'How do you find the eigenvalues of a 2x2 matrix?',
      topicId: 'topic_math',
      createdAt: now - 180000,
      updatedAt: now - 180000,
    },
    {
      id: 'q_seed_2',
      text: 'Why does water expand when it freezes into ice?',
      topicId: 'topic_science',
      createdAt: now - 120000,
      updatedAt: now - 120000,
    },
    {
      id: 'q_seed_3',
      text: 'What economic factors contributed to the fall of the Western Roman Empire?',
      topicId: 'topic_history',
      createdAt: now - 60000,
      updatedAt: now - 60000,
    },
  ];

  return { topics, questions };
}

export function loadLocalWorkspace(): { topics: Topic[]; questions: Question[] } {
  try {
    const seeded = localStorage.getItem(LOCAL_SEEDED_KEY);
    if (!seeded) {
      const seed = getStarterSeedData();
      saveLocalWorkspace(seed.topics, seed.questions);
      localStorage.setItem(LOCAL_SEEDED_KEY, '1');
      return seed;
    }

    const rawTopics = localStorage.getItem(LOCAL_TOPICS_KEY);
    const rawQuestions = localStorage.getItem(LOCAL_QUESTIONS_KEY);
    const topics: Topic[] = rawTopics ? JSON.parse(rawTopics) : [];
    const questions: Question[] = rawQuestions ? JSON.parse(rawQuestions) : [];
    return {
      topics: Array.isArray(topics) ? topics : [],
      questions: Array.isArray(questions) ? questions : [],
    };
  } catch {
    return getStarterSeedData();
  }
}

export function saveLocalWorkspace(topics: Topic[], questions: Question[]): void {
  try {
    localStorage.setItem(LOCAL_TOPICS_KEY, JSON.stringify(topics));
    localStorage.setItem(LOCAL_QUESTIONS_KEY, JSON.stringify(questions));
    localStorage.setItem(LOCAL_SEEDED_KEY, '1');
  } catch {
    // Ignore storage quota errors in restricted environments
  }
}

export function subscribeTopics(
  uid: string,
  onData: (topics: Topic[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `users/${uid}/topics`;
  const q = query(
    collection(db, path),
    where('ownerId', '==', uid),
    orderBy('createdAt', 'asc'),
    limit(200)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: Topic[] = snapshot.docs.map((snap) => {
        const d = snap.data();
        return {
          id: snap.id,
          name: String(d.name ?? ''),
          description: String(d.description ?? ''),
          createdAt: toMillis(d.createdAt),
          updatedAt: toMillis(d.updatedAt),
        };
      });
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export function subscribeQuestions(
  uid: string,
  onData: (questions: Question[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `users/${uid}/questions`;
  const q = query(
    collection(db, path),
    where('ownerId', '==', uid),
    orderBy('createdAt', 'desc'),
    limit(500)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: Question[] = snapshot.docs.map((snap) => {
        const d = snap.data();
        return {
          id: snap.id,
          text: String(d.text ?? ''),
          topicId: String(d.topicId ?? ''),
          createdAt: toMillis(d.createdAt),
          updatedAt: toMillis(d.updatedAt),
        };
      });
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function createTopicInFirestore(
  uid: string,
  name: string,
  description: string
): Promise<string> {
  const topicId = createSafeId('topic');
  const path = `users/${uid}/topics/${topicId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'topics', topicId), {
      ownerId: uid,
      name: name.trim().slice(0, BLUEPRINT_LIMITS.TOPIC_NAME_MAX),
      description: description.trim().slice(0, BLUEPRINT_LIMITS.TOPIC_DESC_MAX),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return topicId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateTopicInFirestore(
  uid: string,
  topicId: string,
  name: string,
  description: string
): Promise<void> {
  const path = `users/${uid}/topics/${topicId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'topics', topicId), {
      name: name.trim().slice(0, BLUEPRINT_LIMITS.TOPIC_NAME_MAX),
      description: description.trim().slice(0, BLUEPRINT_LIMITS.TOPIC_DESC_MAX),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTopicInFirestore(
  uid: string,
  topicId: string,
  deleteAssociatedQuestions: boolean
): Promise<void> {
  const questionsPath = `users/${uid}/questions`;
  const topicPath = `users/${uid}/topics/${topicId}`;
  try {
    const q = query(
      collection(db, questionsPath),
      where('ownerId', '==', uid),
      where('topicId', '==', topicId),
      limit(500)
    );
    const snapshot = await getDocs(q);

    // Process associated questions in safe batch chunks (< 450 ops per batch)
    const docs = snapshot.docs;
    for (let i = 0; i < docs.length; i += 400) {
      const batch = writeBatch(db);
      const slice = docs.slice(i, i + 400);
      for (const questionSnap of slice) {
        if (deleteAssociatedQuestions) {
          batch.delete(questionSnap.ref);
        } else {
          batch.update(questionSnap.ref, {
            topicId: '',
            updatedAt: serverTimestamp(),
          });
        }
      }
      await batch.commit();
    }

    await deleteDoc(doc(db, 'users', uid, 'topics', topicId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, topicPath);
  }
}

export async function saveQuestionsInFirestore(
  uid: string,
  items: CategorizedItem[]
): Promise<void> {
  const path = `users/${uid}/questions`;
  try {
    for (let i = 0; i < items.length; i += 400) {
      const batch = writeBatch(db);
      const slice = items.slice(i, i + 400);
      for (const item of slice) {
        const questionId = createSafeId('q');
        const ref = doc(db, 'users', uid, 'questions', questionId);
        batch.set(ref, {
          ownerId: uid,
          text: item.text.trim().slice(0, BLUEPRINT_LIMITS.QUESTION_TEXT_MAX),
          topicId: item.topicId,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateQuestionInFirestore(
  uid: string,
  questionId: string,
  patch: { text?: string; topicId?: string }
): Promise<void> {
  const path = `users/${uid}/questions/${questionId}`;
  try {
    const updatePayload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (patch.text !== undefined) {
      updatePayload.text = patch.text.trim().slice(0, BLUEPRINT_LIMITS.QUESTION_TEXT_MAX);
    }
    if (patch.topicId !== undefined) {
      updatePayload.topicId = patch.topicId;
    }
    await updateDoc(doc(db, 'users', uid, 'questions', questionId), updatePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteQuestionInFirestore(uid: string, questionId: string): Promise<void> {
  const path = `users/${uid}/questions/${questionId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'questions', questionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncLocalToFirestore(
  uid: string,
  localTopics: Topic[],
  localQuestions: Question[]
): Promise<void> {
  const path = `users/${uid}/topics`;
  try {
    const idMap = new Map<string, string>();
    const batch = writeBatch(db);

    for (const t of localTopics.slice(0, 100)) {
      const newId = createSafeId('topic');
      idMap.set(t.id, newId);
      batch.set(doc(db, 'users', uid, 'topics', newId), {
        ownerId: uid,
        name: t.name.trim().slice(0, BLUEPRINT_LIMITS.TOPIC_NAME_MAX),
        description: t.description.trim().slice(0, BLUEPRINT_LIMITS.TOPIC_DESC_MAX),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    for (const q of localQuestions.slice(0, 300)) {
      const newQId = createSafeId('q');
      const mappedTopicId = q.topicId ? idMap.get(q.topicId) ?? '' : '';
      batch.set(doc(db, 'users', uid, 'questions', newQId), {
        ownerId: uid,
        text: q.text.trim().slice(0, BLUEPRINT_LIMITS.QUESTION_TEXT_MAX),
        topicId: mappedTopicId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
