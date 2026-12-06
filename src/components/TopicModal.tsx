import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { BLUEPRINT_LIMITS, type Topic } from '../types';
import { validateTopicInput } from '../utils/questionParser';

interface EditTopicModalProps {
  topic: Topic;
  allTopics: Topic[];
  onClose: () => void;
  onSave: (topicId: string, name: string, description: string) => Promise<void>;
}

export function EditTopicModal({ topic, allTopics, onClose, onSave }: EditTopicModalProps) {
  const [name, setName] = useState(topic.name);
  const [description, setDescription] = useState(topic.description);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const check = validateTopicInput(name, description, allTopics, topic.id);
    if (!check.valid) {
      setError(check.error ?? 'Invalid topic input.');
      return;
    }

    setError(null);
    setIsSaving(true);
    try {
      await onSave(topic.id, check.normalizedName, check.normalizedDescription);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update topic.');
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-topic-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40"
    >
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-md p-6">
        <div className="flex items-center justify-between">
          <h2 id="edit-topic-title" className="text-base font-semibold text-slate-900">
            Edit topic database
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="p-1 text-slate-400 hover:text-slate-700 rounded"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4" noValidate>
          <div>
            <label htmlFor="edit-topic-name" className="block text-xs font-medium text-slate-700 mb-1">
              Topic name
            </label>
            <input
              id="edit-topic-name"
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError(null);
              }}
              maxLength={BLUEPRINT_LIMITS.TOPIC_NAME_MAX}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
            />
          </div>

          <div>
            <label htmlFor="edit-topic-desc" className="block text-xs font-medium text-slate-700 mb-1">
              Optional scope note
            </label>
            <input
              id="edit-topic-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={BLUEPRINT_LIMITS.TOPIC_DESC_MAX}
              placeholder="Helps guide categorization for this topic"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
            />
          </div>

          {error && (
            <p role="alert" className="text-xs text-red-700">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50"
            >
              {isSaving ? 'Saving...' : 'Save changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface DeleteTopicModalProps {
  topic: Topic;
  questionCount: number;
  onClose: () => void;
  onConfirm: (topicId: string, deleteQuestions: boolean) => Promise<void>;
}

export function DeleteTopicModal({
  topic,
  questionCount,
  onClose,
  onConfirm,
}: DeleteTopicModalProps) {
  const [deleteQuestions, setDeleteQuestions] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  async function handleDelete() {
    setIsDeleting(true);
    try {
      await onConfirm(topic.id, deleteQuestions);
      onClose();
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-topic-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40"
    >
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-md p-6">
        <div className="flex items-center justify-between">
          <h2 id="delete-topic-title" className="text-base font-semibold text-slate-900">
            Delete &ldquo;{topic.name}&rdquo;?
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="p-1 text-slate-400 hover:text-slate-700 rounded"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="mt-3 text-sm text-slate-600 leading-relaxed">
          {questionCount === 0
            ? 'This topic database has no saved questions and will be removed.'
            : `This topic database currently holds ${questionCount} ${
                questionCount === 1 ? 'question' : 'questions'
              }. By default, those questions will be moved to Uncategorized.`}
        </p>

        {questionCount > 0 && (
          <label className="mt-4 flex items-start gap-2.5 text-sm text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={deleteQuestions}
              onChange={(e) => setDeleteQuestions(e.target.checked)}
              className="mt-0.5 rounded border-slate-300"
            />
            <span>Also permanently delete the {questionCount} saved questions in this topic</span>
          </label>
        )}

        <div className="flex items-center justify-end gap-2 mt-6">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isDeleting}
            onClick={handleDelete}
            className="px-4 py-2 text-sm font-medium text-white bg-red-600 rounded-md hover:bg-red-700 disabled:opacity-50"
          >
            {isDeleting ? 'Deleting...' : 'Delete topic'}
          </button>
        </div>
      </div>
    </div>
  );
}
