import { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { Cloud, LogIn, LogOut, Menu } from 'lucide-react';
import { auth, googleProvider } from './lib/firebase';
import {
  createTopicInFirestore,
  deleteQuestionInFirestore,
  deleteTopicInFirestore,
  loadLocalWorkspace,
  saveLocalWorkspace,
  saveQuestionsInFirestore,
  subscribeQuestions,
  subscribeTopics,
  syncLocalToFirestore,
  updateQuestionInFirestore,
  updateTopicInFirestore,
} from './lib/storage';
import { computeTopicCounts, createSafeId } from './utils/questionParser';
import type { CategorizeResponse, Question, SelectedView, Topic } from './types';
import { Sidebar } from './components/Sidebar';
import { QuestionIntake } from './components/QuestionIntake';
import { DatabaseView } from './components/DatabaseView';
import { DeleteTopicModal, EditTopicModal } from './components/TopicModal';

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const [topics, setTopics] = useState<Topic[]>([]);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [isLoadingData, setIsLoadingData] = useState(true);
  const [syncError, setSyncError] = useState<string | null>(null);

  const [selectedView, setSelectedView] = useState<SelectedView>('all');
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [editingTopic, setEditingTopic] = useState<Topic | null>(null);
  const [deletingTopic, setDeletingTopic] = useState<Topic | null>(null);
  const [isSyncingLocal, setIsSyncingLocal] = useState(false);
  const [hasUnsyncedLocal, setHasUnsyncedLocal] = useState(false);

  const intakeRef = useRef<HTMLTextAreaElement | null>(null);

  // Auth listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  // Data loading: Firestore when signed in, local workspace otherwise
  useEffect(() => {
    if (!authReady) return;
    setSyncError(null);

    if (!user) {
      const local = loadLocalWorkspace();
      setTopics(local.topics);
      setQuestions(local.questions);
      setIsLoadingData(false);
      setHasUnsyncedLocal(false);
      return;
    }

    setIsLoadingData(true);
    let topicsLoaded = false;
    let questionsLoaded = false;

    const markReady = () => {
      if (topicsLoaded && questionsLoaded) {
        setIsLoadingData(false);
      }
    };

    const unsubTopics = subscribeTopics(
      user.uid,
      (cloudTopics) => {
        topicsLoaded = true;
        setTopics(cloudTopics);
        const local = loadLocalWorkspace();
        if (cloudTopics.length === 0 && local.topics.length > 0) {
          setHasUnsyncedLocal(true);
        } else {
          setHasUnsyncedLocal(false);
        }
        markReady();
      },
      (err) => {
        setSyncError(err.message);
        setIsLoadingData(false);
      }
    );

    const unsubQuestions = subscribeQuestions(
      user.uid,
      (cloudQuestions) => {
        questionsLoaded = true;
        setQuestions(cloudQuestions);
        markReady();
      },
      (err) => {
        setSyncError(err.message);
        setIsLoadingData(false);
      }
    );

    return () => {
      unsubTopics();
      unsubQuestions();
    };
  }, [authReady, user]);

  // Keep selectedView valid if a topic was deleted
  useEffect(() => {
    if (
      selectedView !== 'all' &&
      selectedView !== 'uncategorized' &&
      !topics.some((t) => t.id === selectedView)
    ) {
      setSelectedView('all');
    }
  }, [topics, selectedView]);

  const counts = useMemo(() => computeTopicCounts(questions, topics), [questions, topics]);

  const activeBreadcrumb = useMemo(() => {
    if (selectedView === 'all') return 'All questions';
    if (selectedView === 'uncategorized') return 'Uncategorized';
    return topics.find((t) => t.id === selectedView)?.name ?? 'All questions';
  }, [selectedView, topics]);

  async function handleSignIn() {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Sign-in failed.';
      if (!message.includes('popup-closed-by-user')) {
        setAuthError(message);
      }
    }
  }

  async function handleSignOut() {
    setAuthError(null);
    await signOut(auth);
  }

  async function handleSyncLocalToCloud() {
    if (!user) return;
    setIsSyncingLocal(true);
    setSyncError(null);
    try {
      const local = loadLocalWorkspace();
      await syncLocalToFirestore(user.uid, local.topics, local.questions);
      setHasUnsyncedLocal(false);
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Failed to import local databases.');
    } finally {
      setIsSyncingLocal(false);
    }
  }

  async function handleAddTopic(name: string, description: string) {
    if (user) {
      await createTopicInFirestore(user.uid, name, description);
      return;
    }
    const now = Date.now();
    const newTopic: Topic = {
      id: createSafeId('topic'),
      name,
      description,
      createdAt: now,
      updatedAt: now,
    };
    const nextTopics = [...topics, newTopic];
    setTopics(nextTopics);
    saveLocalWorkspace(nextTopics, questions);
  }

  async function handleUpdateTopic(topicId: string, name: string, description: string) {
    if (user) {
      await updateTopicInFirestore(user.uid, topicId, name, description);
      return;
    }
    const now = Date.now();
    const nextTopics = topics.map((t) =>
      t.id === topicId ? { ...t, name, description, updatedAt: now } : t
    );
    setTopics(nextTopics);
    saveLocalWorkspace(nextTopics, questions);
  }

  async function handleDeleteTopic(topicId: string, deleteAssociatedQuestions: boolean) {
    if (user) {
      await deleteTopicInFirestore(user.uid, topicId, deleteAssociatedQuestions);
      return;
    }
    const now = Date.now();
    const nextTopics = topics.filter((t) => t.id !== topicId);
    const nextQuestions = deleteAssociatedQuestions
      ? questions.filter((q) => q.topicId !== topicId)
      : questions.map((q) =>
          q.topicId === topicId ? { ...q, topicId: '', updatedAt: now } : q
        );
    setTopics(nextTopics);
    setQuestions(nextQuestions);
    saveLocalWorkspace(nextTopics, nextQuestions);
  }

  async function handleCategorizeAndSave(parsedQuestions: string[]) {
    const response = await fetch('/api/categorize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        questions: parsedQuestions,
        topics: topics.map((t) => ({
          id: t.id,
          name: t.name,
          description: t.description,
        })),
      }),
    });

    const data = (await response.json().catch(() => ({}))) as Partial<CategorizeResponse> & {
      error?: string;
    };

    if (!response.ok || !Array.isArray(data.results)) {
      throw new Error(data.error || 'Failed to categorize questions.');
    }

    const categorizedItems = data.results;

    if (user) {
      await saveQuestionsInFirestore(user.uid, categorizedItems);
    } else {
      const now = Date.now();
      const created: Question[] = categorizedItems.map((item, idx) => ({
        id: createSafeId('q'),
        text: item.text,
        topicId: item.topicId,
        createdAt: now + idx,
        updatedAt: now + idx,
      }));
      const nextQuestions = [...created.reverse(), ...questions];
      setQuestions(nextQuestions);
      saveLocalWorkspace(topics, nextQuestions);
    }

    const topicNameById = new Map(topics.map((t) => [t.id, t.name]));
    const tally = new Map<string, number>();
    for (const item of categorizedItems) {
      const label = item.topicId ? topicNameById.get(item.topicId) ?? 'Uncategorized' : 'Uncategorized';
      tally.set(label, (tally.get(label) ?? 0) + 1);
    }

    return {
      savedCount: categorizedItems.length,
      breakdown: Array.from(tally.entries()).map(([topicName, count]) => ({
        topicName,
        count,
      })),
    };
  }

  async function handleReassignQuestion(questionId: string, newTopicId: string) {
    if (user) {
      await updateQuestionInFirestore(user.uid, questionId, { topicId: newTopicId });
      return;
    }
    const now = Date.now();
    const nextQuestions = questions.map((q) =>
      q.id === questionId ? { ...q, topicId: newTopicId, updatedAt: now } : q
    );
    setQuestions(nextQuestions);
    saveLocalWorkspace(topics, nextQuestions);
  }

  async function handleUpdateQuestionText(questionId: string, newText: string) {
    if (user) {
      await updateQuestionInFirestore(user.uid, questionId, { text: newText });
      return;
    }
    const now = Date.now();
    const nextQuestions = questions.map((q) =>
      q.id === questionId ? { ...q, text: newText, updatedAt: now } : q
    );
    setQuestions(nextQuestions);
    saveLocalWorkspace(topics, nextQuestions);
  }

  async function handleDeleteQuestion(questionId: string) {
    if (user) {
      await deleteQuestionInFirestore(user.uid, questionId);
      return;
    }
    const nextQuestions = questions.filter((q) => q.id !== questionId);
    setQuestions(nextQuestions);
    saveLocalWorkspace(topics, nextQuestions);
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-30 h-14 bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setIsMobileSidebarOpen(true)}
            aria-label="Open topic databases menu"
            className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-md focus-visible:outline-2 focus-visible:outline-slate-900"
          >
            <Menu className="w-5 h-5" />
          </button>

          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setSelectedView('all');
            }}
            className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            TopicBank
          </a>

          <span className="text-slate-300 select-none hidden sm:inline" aria-hidden="true">
            /
          </span>
          <span className="text-sm text-slate-600 truncate hidden sm:inline">
            {activeBreadcrumb}
          </span>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {user ? (
            <>
              <span className="text-xs text-slate-500 hidden md:inline truncate max-w-[200px]">
                {user.email}
              </span>
              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Sign out</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={handleSignIn}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Sign in with Google</span>
            </button>
          )}
        </div>
      </header>

      <div className="flex-1 flex min-h-0">
        <Sidebar
          topics={topics}
          selectedView={selectedView}
          totalCount={counts.total}
          uncategorizedCount={counts.uncategorized}
          countsByTopicId={counts.byTopicId}
          isMobileOpen={isMobileSidebarOpen}
          onCloseMobile={() => setIsMobileSidebarOpen(false)}
          onSelectView={setSelectedView}
          onAddTopic={handleAddTopic}
          onEditTopic={setEditingTopic}
          onDeleteTopic={setDeletingTopic}
        />

        <main className="flex-1 min-w-0 overflow-y-auto">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8 space-y-6">
            {authError && (
              <div role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-4 py-3">
                {authError}
              </div>
            )}

            {syncError && (
              <div role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-4 py-3">
                {syncError}
              </div>
            )}

            {user && hasUnsyncedLocal && (
              <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-lg px-4 py-3 text-sm">
                <span className="text-slate-700">
                  Your cloud database is empty. Import your local topics and questions to Firestore?
                </span>
                <button
                  type="button"
                  disabled={isSyncingLocal}
                  onClick={handleSyncLocalToCloud}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <Cloud className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{isSyncingLocal ? 'Importing...' : 'Import local data'}</span>
                </button>
              </div>
            )}

            <QuestionIntake
              topics={topics}
              inputRef={intakeRef}
              onCategorizeAndSave={handleCategorizeAndSave}
            />

            <DatabaseView
              selectedView={selectedView}
              topics={topics}
              questions={questions}
              isLoading={isLoadingData}
              onReassignQuestion={handleReassignQuestion}
              onUpdateQuestionText={handleUpdateQuestionText}
              onDeleteQuestion={handleDeleteQuestion}
              onFocusIntake={() => intakeRef.current?.focus()}
            />
          </div>
        </main>
      </div>

      {editingTopic && (
        <EditTopicModal
          topic={editingTopic}
          allTopics={topics}
          onClose={() => setEditingTopic(null)}
          onSave={handleUpdateTopic}
        />
      )}

      {deletingTopic && (
        <DeleteTopicModal
          topic={deletingTopic}
          questionCount={counts.byTopicId[deletingTopic.id] ?? 0}
          onClose={() => setDeletingTopic(null)}
          onConfirm={handleDeleteTopic}
        />
      )}
    </div>
  );
}
