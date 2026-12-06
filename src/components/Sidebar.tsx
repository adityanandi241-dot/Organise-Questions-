import React, { useState } from 'react';
import { Pencil, Plus, Trash2, X } from 'lucide-react';
import { BLUEPRINT_LIMITS, type SelectedView, type Topic } from '../types';
import { validateTopicInput } from '../utils/questionParser';

interface SidebarProps {
  topics: Topic[];
  selectedView: SelectedView;
  totalCount: number;
  uncategorizedCount: number;
  countsByTopicId: Record<string, number>;
  isMobileOpen: boolean;
  onCloseMobile: () => void;
  onSelectView: (view: SelectedView) => void;
  onAddTopic: (name: string, description: string) => Promise<void>;
  onEditTopic: (topic: Topic) => void;
  onDeleteTopic: (topic: Topic) => void;
}

export function Sidebar({
  topics,
  selectedView,
  totalCount,
  uncategorizedCount,
  countsByTopicId,
  isMobileOpen,
  onCloseMobile,
  onSelectView,
  onAddTopic,
  onEditTopic,
  onDeleteTopic,
}: SidebarProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [showDesc, setShowDesc] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isAdding, setIsAdding] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const check = validateTopicInput(name, description, topics);
    if (!check.valid) {
      setError(check.error ?? 'Invalid topic name.');
      return;
    }

    setError(null);
    setIsAdding(true);
    try {
      await onAddTopic(check.normalizedName, check.normalizedDescription);
      setName('');
      setDescription('');
      setShowDesc(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create topic.');
    } finally {
      setIsAdding(false);
    }
  }

  function handleSelect(view: SelectedView) {
    onSelectView(view);
    onCloseMobile();
  }

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200 w-64 shrink-0">
      <div className="flex items-center justify-between px-4 h-14 border-b border-slate-200 lg:hidden">
        <span className="font-semibold text-slate-900 text-sm">Databases</span>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close topic navigation"
          className="p-2 text-slate-500 hover:text-slate-900 rounded-md focus-visible:outline-2 focus-visible:outline-slate-900"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav aria-label="Question databases" className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        <div className="space-y-0.5">
          <button
            type="button"
            onClick={() => handleSelect('all')}
            aria-current={selectedView === 'all' ? 'page' : undefined}
            className={`w-full flex items-center justify-between px-3 py-2 text-sm rounded-md transition-colors text-left ${
              selectedView === 'all'
                ? 'bg-slate-100 text-slate-900 font-semibold'
                : 'text-slate-700 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            <span className="truncate">All questions</span>
            <span className="font-mono text-xs tabular-nums text-slate-500 ml-2 shrink-0">
              {totalCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleSelect('uncategorized')}
            aria-current={selectedView === 'uncategorized' ? 'page' : undefined}
            className={`w-full flex items-center justify-between px-3 py-2 text-sm rounded-md transition-colors text-left ${
              selectedView === 'uncategorized'
                ? 'bg-slate-100 text-slate-900 font-semibold'
                : 'text-slate-700 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            <span className="truncate">Uncategorized</span>
            <span className="font-mono text-xs tabular-nums text-slate-500 ml-2 shrink-0">
              {uncategorizedCount}
            </span>
          </button>
        </div>

        <div>
          <div className="flex items-center justify-between px-3 mb-2">
            <h2 className="text-xs font-semibold text-slate-500 tracking-tight">
              Topic databases
            </h2>
            <span className="font-mono text-xs tabular-nums text-slate-400">
              {topics.length}
            </span>
          </div>

          {topics.length === 0 ? (
            <p className="px-3 py-2 text-xs text-slate-500 leading-relaxed">
              No topics yet. Add your first topic below to organize questions.
            </p>
          ) : (
            <ul className="space-y-0.5" data-testid="topic-list">
              {topics.map((topic) => {
                const isActive = selectedView === topic.id;
                const count = countsByTopicId[topic.id] ?? 0;
                return (
                  <li key={topic.id} className="group flex items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => handleSelect(topic.id)}
                      aria-current={isActive ? 'page' : undefined}
                      className={`flex-1 min-w-0 flex items-center justify-between px-3 py-2 text-sm rounded-md transition-colors text-left ${
                        isActive
                          ? 'bg-slate-100 text-slate-900 font-semibold'
                          : 'text-slate-700 hover:bg-slate-50 hover:text-slate-900'
                      }`}
                    >
                      <span className="truncate">{topic.name}</span>
                      <span className="font-mono text-xs tabular-nums text-slate-500 ml-2 shrink-0">
                        {count}
                      </span>
                    </button>

                    <div className="flex items-center shrink-0 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 lg:focus-within:opacity-100 transition-opacity">
                      <button
                        type="button"
                        onClick={() => onEditTopic(topic)}
                        aria-label={`Edit topic ${topic.name}`}
                        title={`Edit ${topic.name}`}
                        className="p-1.5 text-slate-400 hover:text-slate-700 rounded focus-visible:outline-2 focus-visible:outline-slate-900"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteTopic(topic)}
                        aria-label={`Delete topic ${topic.name}`}
                        title={`Delete ${topic.name}`}
                        className="p-1.5 text-slate-400 hover:text-red-600 rounded focus-visible:outline-2 focus-visible:outline-slate-900"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </nav>

      <div className="p-4 border-t border-slate-200 bg-slate-50/70">
        <form onSubmit={handleSubmit} className="space-y-2.5" noValidate>
          <label htmlFor="new-topic-name" className="block text-xs font-semibold text-slate-700">
            New topic database
          </label>
          <div className="flex items-center gap-1.5">
            <input
              id="new-topic-name"
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError(null);
              }}
              maxLength={BLUEPRINT_LIMITS.TOPIC_NAME_MAX}
              placeholder="e.g. Physics, SQL"
              className="flex-1 min-w-0 px-2.5 py-2 text-sm bg-white border border-slate-300 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-900"
            />
            <button
              type="submit"
              disabled={isAdding}
              aria-label="Add topic"
              className="inline-flex items-center justify-center gap-1 px-3 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Add</span>
            </button>
          </div>

          {!showDesc ? (
            <button
              type="button"
              onClick={() => setShowDesc(true)}
              className="text-xs text-slate-500 hover:text-slate-800 underline-offset-2 hover:underline"
            >
              Add optional scope note
            </button>
          ) : (
            <div className="space-y-1">
              <label htmlFor="new-topic-desc" className="sr-only">
                Optional topic description
              </label>
              <input
                id="new-topic-desc"
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={BLUEPRINT_LIMITS.TOPIC_DESC_MAX}
                placeholder="Optional note (e.g. mechanics, optics)"
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-900"
              />
            </div>
          )}

          {error && (
            <p role="alert" className="text-xs text-red-700 leading-snug">
              {error}
            </p>
          )}
        </form>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:flex lg:sticky lg:top-14 lg:h-[calc(100vh-3.5rem)] shrink-0">
        {sidebarContent}
      </aside>

      {isMobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/30"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-50 h-full">{sidebarContent}</aside>
        </div>
      )}
    </>
  );
}
