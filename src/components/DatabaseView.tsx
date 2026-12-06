import React, { useMemo, useState } from 'react';
import { Check, Download, Pencil, Search, Trash2, X } from 'lucide-react';
import { BLUEPRINT_LIMITS, type Question, type SelectedView, type Topic } from '../types';
import {
  filterQuestions,
  formatQuestionsAsCsv,
  formatQuestionsAsJson,
  validateQuestionText,
} from '../utils/questionParser';

interface DatabaseViewProps {
  selectedView: SelectedView;
  topics: Topic[];
  questions: Question[];
  isLoading: boolean;
  onReassignQuestion: (questionId: string, newTopicId: string) => Promise<void>;
  onUpdateQuestionText: (questionId: string, newText: string) => Promise<void>;
  onDeleteQuestion: (questionId: string) => Promise<void>;
  onFocusIntake: () => void;
}

function formatDate(ms: number): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(new Date(ms));
  } catch {
    return '';
  }
}

function triggerDownload(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function DatabaseView({
  selectedView,
  topics,
  questions,
  isLoading,
  onReassignQuestion,
  onUpdateQuestionText,
  onDeleteQuestion,
  onFocusIntake,
}: DatabaseViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const topicsById = useMemo(() => new Map(topics.map((t) => [t.id, t])), [topics]);

  const activeTopic =
    selectedView !== 'all' && selectedView !== 'uncategorized'
      ? topicsById.get(selectedView) ?? null
      : null;

  const heading =
    selectedView === 'all'
      ? 'All questions'
      : selectedView === 'uncategorized'
      ? 'Uncategorized'
      : activeTopic?.name ?? 'Topic database';

  const visibleQuestions = useMemo(
    () => filterQuestions(questions, selectedView, searchQuery),
    [questions, selectedView, searchQuery]
  );

  function startEdit(q: Question) {
    setEditingId(q.id);
    setEditDraft(q.text);
    setEditError(null);
  }

  function cancelEdit() {
    setEditingId(null);
    setEditDraft('');
    setEditError(null);
  }

  async function saveEdit(questionId: string) {
    const check = validateQuestionText(editDraft);
    if (!check.valid) {
      setEditError(check.error ?? 'Invalid question.');
      return;
    }
    setBusyId(questionId);
    setEditError(null);
    try {
      await onUpdateQuestionText(questionId, check.normalized);
      setEditingId(null);
      setEditDraft('');
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Failed to save changes.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleReassign(questionId: string, newTopicId: string) {
    setBusyId(questionId);
    try {
      await onReassignQuestion(questionId, newTopicId);
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(questionId: string) {
    setBusyId(questionId);
    try {
      await onDeleteQuestion(questionId);
    } finally {
      setBusyId(null);
    }
  }

  function handleExport(format: 'csv' | 'json') {
    const slug = heading.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'questions';
    if (format === 'csv') {
      triggerDownload(formatQuestionsAsCsv(visibleQuestions, topicsById), `${slug}.csv`, 'text/csv;charset=utf-8');
    } else {
      triggerDownload(formatQuestionsAsJson(visibleQuestions, topicsById), `${slug}.json`, 'application/json');
    }
  }

  return (
    <section aria-labelledby="database-heading" className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-baseline gap-2.5">
            <h1 id="database-heading" className="text-xl font-semibold text-slate-900 truncate">
              {heading}
            </h1>
            <span className="font-mono text-xs tabular-nums text-slate-500 shrink-0" data-testid="visible-question-count">
              {visibleQuestions.length} {visibleQuestions.length === 1 ? 'record' : 'records'}
            </span>
          </div>
          {activeTopic?.description && (
            <p className="mt-1 text-sm text-slate-600">{activeTopic.description}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:flex-initial">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <label htmlFor="search-questions" className="sr-only">
              Search saved questions
            </label>
            <input
              id="search-questions"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search questions..."
              className="w-full sm:w-56 pl-9 pr-3 py-1.5 text-sm bg-white border border-slate-300 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-900"
            />
          </div>

          {visibleQuestions.length > 0 && (
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => handleExport('csv')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>CSV</span>
              </button>
              <button
                type="button"
                onClick={() => handleExport('json')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>JSON</span>
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {isLoading ? (
          <div className="divide-y divide-slate-200" aria-busy="true" aria-label="Loading questions">
            {[1, 2, 3].map((row) => (
              <div key={row} className="px-5 py-4 flex items-center justify-between gap-4 animate-pulse">
                <div className="h-4 bg-slate-200 rounded w-2/3" />
                <div className="h-4 bg-slate-100 rounded w-24" />
              </div>
            ))}
          </div>
        ) : visibleQuestions.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-900">
              {searchQuery.trim()
                ? 'No questions match your search'
                : `No questions saved in ${heading} yet`}
            </p>
            <p className="mt-1 text-sm text-slate-500 max-w-md mx-auto">
              {searchQuery.trim()
                ? 'Try a different keyword or clear the search filter.'
                : 'Paste questions in the box above and click Categorize & Save to populate this database.'}
            </p>
            <div className="mt-4">
              {searchQuery.trim() ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors"
                >
                  Clear search
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onFocusIntake}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors"
                >
                  Add questions
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600">
                  <th scope="col" className="py-2.5 pl-5 pr-4 w-full">
                    Question
                  </th>
                  <th scope="col" className="py-2.5 px-3 whitespace-nowrap">
                    Topic database
                  </th>
                  <th scope="col" className="py-2.5 px-3 whitespace-nowrap hidden sm:table-cell">
                    Saved
                  </th>
                  <th scope="col" className="py-2.5 pl-3 pr-5 text-right whitespace-nowrap">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200" data-testid="questions-table-body">
                {visibleQuestions.map((q) => {
                  const isEditing = editingId === q.id;
                  const isBusy = busyId === q.id;
                  const snippet = q.text.length > 40 ? `${q.text.slice(0, 40)}...` : q.text;
                  const validTopicValue = q.topicId && topicsById.has(q.topicId) ? q.topicId : '';

                  return (
                    <tr
                      key={q.id}
                      className={`hover:bg-slate-50/70 transition-colors ${isEditing ? 'align-top' : 'align-middle'}`}
                    >
                      <td className="py-3 pl-5 pr-4 text-sm text-slate-900 leading-relaxed">
                        {isEditing ? (
                          <div className="space-y-2">
                            <label htmlFor={`edit-q-${q.id}`} className="sr-only">
                              Edit question text
                            </label>
                            <textarea
                              id={`edit-q-${q.id}`}
                              rows={2}
                              value={editDraft}
                              onChange={(e) => setEditDraft(e.target.value)}
                              maxLength={BLUEPRINT_LIMITS.QUESTION_TEXT_MAX}
                              className="w-full px-2.5 py-1.5 text-sm bg-white border border-slate-400 rounded-md focus:outline-none focus:border-slate-900"
                            />
                            {editError && (
                              <p role="alert" className="text-xs text-red-700">
                                {editError}
                              </p>
                            )}
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => saveEdit(q.id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-slate-900 rounded hover:bg-slate-800 disabled:opacity-50"
                              >
                                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Save</span>
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={cancelEdit}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50"
                              >
                                <X className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Cancel</span>
                              </button>
                            </div>
                          </div>
                        ) : (
                          <span>{q.text}</span>
                        )}
                      </td>

                      <td className="py-3 px-3 whitespace-nowrap">
                        <select
                          aria-label={`Topic database for ${snippet}`}
                          value={validTopicValue}
                          disabled={isBusy}
                          onChange={(e) => handleReassign(q.id, e.target.value)}
                          className="text-xs font-medium text-slate-700 bg-transparent hover:bg-slate-100 border border-slate-200 rounded-md px-2 py-1.5 focus:outline-none focus:border-slate-900 max-w-[160px] truncate cursor-pointer"
                        >
                          <option value="">Uncategorized</option>
                          {topics.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name}
                            </option>
                          ))}
                        </select>
                      </td>

                      <td className="py-3.5 px-3 whitespace-nowrap hidden sm:table-cell">
                        <span className="font-mono text-xs tabular-nums text-slate-500">
                          {formatDate(q.createdAt)}
                        </span>
                      </td>

                      <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {!isEditing && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => startEdit(q)}
                              aria-label={`Edit question ${snippet}`}
                              title="Edit question"
                              className="p-1.5 text-slate-400 hover:text-slate-800 rounded focus-visible:outline-2 focus-visible:outline-slate-900"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDelete(q.id)}
                            aria-label={`Delete question ${snippet}`}
                            title="Delete question"
                            className="p-1.5 text-slate-400 hover:text-red-600 rounded focus-visible:outline-2 focus-visible:outline-slate-900"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
