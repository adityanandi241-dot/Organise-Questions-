import React, { useMemo, useState } from 'react';
import { Loader2, X } from 'lucide-react';
import type { Topic } from '../types';
import { parseQuestionsInput, validateQuestionsBatch } from '../utils/questionParser';

interface QuestionIntakeProps {
  topics: Topic[];
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
  onCategorizeAndSave: (questions: string[]) => Promise<{
    savedCount: number;
    breakdown: Array<{ topicName: string; count: number }>;
  }>;
}

export function QuestionIntake({
  topics,
  inputRef,
  onCategorizeAndSave,
}: QuestionIntakeProps) {
  const [rawInput, setRawInput] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastSummary, setLastSummary] = useState<string | null>(null);

  const parsedQuestions = useMemo(() => parseQuestionsInput(rawInput), [rawInput]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLastSummary(null);

    if (topics.length === 0) {
      setError('Create at least one topic in the sidebar before categorizing questions.');
      return;
    }

    const check = validateQuestionsBatch(parsedQuestions);
    if (!check.valid) {
      setError(check.error ?? 'Enter at least one question.');
      return;
    }

    setIsSubmitting(true);
    try {
      const outcome = await onCategorizeAndSave(parsedQuestions);
      const breakdownText = outcome.breakdown
        .map((item) => `${item.count} in ${item.topicName}`)
        .join(' · ');
      setLastSummary(
        `Saved ${outcome.savedCount} ${outcome.savedCount === 1 ? 'question' : 'questions'}: ${breakdownText}.`
      );
      setRawInput('');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not categorize questions right now. Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <section
      aria-labelledby="intake-heading"
      className="bg-white border border-slate-200 rounded-lg p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="intake-heading" className="text-base font-semibold text-slate-900">
          Add questions to categorize
        </h2>
        <span className="text-xs text-slate-500">
          Sorted strictly into your{' '}
          <span className="font-mono tabular-nums text-slate-700">{topics.length}</span>{' '}
          {topics.length === 1 ? 'topic' : 'topics'}
        </span>
      </div>

      <form onSubmit={handleSubmit} className="mt-3 space-y-3" noValidate>
        <div>
          <label htmlFor="questions-input" className="sr-only">
            Questions to categorize (one per line)
          </label>
          <textarea
            ref={inputRef}
            id="questions-input"
            rows={4}
            value={rawInput}
            onChange={(e) => {
              setRawInput(e.target.value);
              if (error) setError(null);
            }}
            disabled={isSubmitting}
            placeholder="Paste or type one or more questions (one per line). Numbered or bulleted lists are cleaned automatically."
            className="w-full px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 bg-slate-50/50 border border-slate-300 rounded-md placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-slate-900 disabled:opacity-60 resize-y"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-500 flex items-center gap-2">
            <span className="font-mono tabular-nums text-slate-700" data-testid="detected-count">
              {parsedQuestions.length}
            </span>
            <span>
              {parsedQuestions.length === 1 ? 'question ready' : 'questions ready'}
            </span>
            {rawInput.trim().length > 0 && !isSubmitting && (
              <>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => {
                    setRawInput('');
                    setError(null);
                  }}
                  className="text-slate-600 hover:text-slate-900 underline-offset-2 hover:underline"
                >
                  Clear
                </button>
              </>
            )}
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
            <span>{isSubmitting ? 'Categorizing...' : 'Categorize & Save'}</span>
          </button>
        </div>

        {error && (
          <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-3.5 py-2.5">
            {error}
          </p>
        )}

        {lastSummary && (
          <div
            role="status"
            className="flex items-center justify-between gap-3 text-sm text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-md px-3.5 py-2.5"
          >
            <span>{lastSummary}</span>
            <button
              type="button"
              onClick={() => setLastSummary(null)}
              aria-label="Dismiss confirmation"
              className="p-1 text-emerald-700 hover:text-emerald-950 rounded"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
      </form>
    </section>
  );
}
