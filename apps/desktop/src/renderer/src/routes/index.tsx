import { createFileRoute } from '@tanstack/react-router';
import { CalendarCheckIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { EmptyState } from '@/components/app/empty-state';
import { PageHeader } from '@/components/app/page-header';
import { navItem } from '@/lib/nav';

// Home (IA §4 #4): the Today card is the
// only one shown while empty; New, Waiting and Needs attention join with their data.
export const Route = createFileRoute('/')({ component: Home });

function Home() {
  const { t } = useTranslation();
  return (
    <>
      <PageHeader title={navItem('/').label(t)} />
      <section
        aria-labelledby="home-today"
        className="flex max-w-xl flex-col gap-4 rounded-xl border border-border bg-card p-5"
      >
        <h2 id="home-today" className="text-card-title">
          {t('home.today.title')}
        </h2>
        <EmptyState
          variant="card"
          icon={CalendarCheckIcon}
          title={t('home.today.empty.title')}
          description={t('home.today.empty.description')}
        />
      </section>
    </>
  );
}
