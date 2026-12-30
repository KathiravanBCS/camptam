import type { SortOrder } from '@/shared/api/types';

export const templateCategories = [
  'marketing',
  'newsletter',
  'promotional',
  'announcement',
  'transactional',
  'other',
] as const;
export type TemplateCategory = (typeof templateCategories)[number];

export const templateStatuses = ['draft', 'active', 'archived'] as const;
export type TemplateStatus = (typeof templateStatuses)[number];

/** Sort fields the backend accepts (ListTemplatesQueryDto); they are also the grid's column ids. */
export const templateSortFields = [
  'templateName',
  'category',
  'status',
  'createdDate',
  'modifiedDate',
] as const;
export type TemplateSortField = (typeof templateSortFields)[number];

export interface TemplateSummary {
  id: number;
  uniqueCode: string;
  templateName: string;
  subject: string | null;
  category: TemplateCategory;
  status: TemplateStatus;
  createdAt: string;
  updatedAt: string | null;
}

export interface Template extends TemplateSummary {
  htmlContent: string;
  plainTextContent: string | null;
  versionCount: number;
}

export interface TemplateInput {
  templateName: string;
  subject?: string;
  htmlContent?: string;
  plainTextContent?: string;
  category?: TemplateCategory;
  status?: TemplateStatus;
  changeDescription?: string;
}

export interface TemplatesQuery {
  page: number;
  pageSize: number;
  q?: string;
  status?: TemplateStatus;
  category?: TemplateCategory;
  sort: TemplateSortField;
  order: SortOrder;
}

export const templateCategoryLabels: Record<TemplateCategory, string> = {
  marketing: 'Marketing',
  newsletter: 'Newsletter',
  promotional: 'Promotional',
  announcement: 'Announcement',
  transactional: 'Transactional',
  other: 'Other',
};

export const templateStatusLabels: Record<TemplateStatus, string> = {
  draft: 'Draft',
  active: 'Active',
  archived: 'Archived',
};

export const templateStatusColors: Record<TemplateStatus, string> = {
  draft: 'yellow',
  active: 'teal',
  archived: 'gray',
};
