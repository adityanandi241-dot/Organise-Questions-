export const BLUEPRINT_LIMITS = {
  TOPIC_NAME_MIN: 1,
  TOPIC_NAME_MAX: 80,
  TOPIC_DESC_MAX: 240,
  QUESTION_TEXT_MIN: 1,
  QUESTION_TEXT_MAX: 2000,
  ID_MAX: 128,
  ID_PATTERN: /^[a-zA-Z0-9_\-]+$/,
  TOPIC_ID_PATTERN: /^(|[a-zA-Z0-9_\-]+)$/,
} as const;

export interface Topic {
  id: string;
  name: string;
  description: string;
  createdAt: number;
  updatedAt: number;
}

export interface Question {
  id: string;
  text: string;
  topicId: string; // '' represents Uncategorized
  createdAt: number;
  updatedAt: number;
}

export type SelectedView = 'all' | 'uncategorized' | string;

export interface CategorizedItem {
  text: string;
  topicId: string;
}

export interface CategorizeResponse {
  results: CategorizedItem[];
}
