import type { ReactNode } from 'react';
import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';

interface ComingSoonProps {
  title: string;
  description: string;
  icon: ReactNode;
}

/** Placeholder for a module that has a menu entry but no screens yet. */
export function ComingSoon({ title, description, icon }: ComingSoonProps) {
  return (
    <>
      <PageHeader title={title} />
      <EmptyState icon={icon} title="Coming soon" description={description} />
    </>
  );
}
