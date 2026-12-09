import { createFileRoute } from '@tanstack/react-router';
import { CalendarCheckIcon } from 'lucide-react';

import { EmptyState } from '@/components/app/empty-state';
import { PageHeader } from '@/components/app/page-header';

// English until M0.9 moves every string into i18next. Home (IA §4 #4): the Today card is the
// only one shown while empty; New, Waiting and Needs attention join with their data.
export const Route = createFileRoute('/')({ component: Home });

function Home() {
  return (
    <>
      <PageHeader title="Home" />
      <section
        aria-labelledby="home-today"
        className="flex max-w-xl flex-col gap-4 rounded-xl border border-border bg-card p-5"
      >
        <h2 id="home-today" className="text-card-title">
          Today
        </h2>
        <EmptyState
          variant="card"
          icon={CalendarCheckIcon}
          title="Nothing due today"
          description="Reminders, interviews and deadlines appear here when they come up."
        />
      </section>
    </>
  );
}
