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

/** Columns a template list can be sorted by (the data grid's column ids). */
export const templateSortFields = [
  'templateName',
  'category',
  'status',
  'createdDate',
  'modifiedDate',
] as const;
export type TemplateSortField = (typeof templateSortFields)[number];

/** Generous cap for the HTML the editor produces (about 1 MB of text). */
export const maxTemplateHtmlLength = 1_000_000;
