import { lazy, Suspense, useEffect, useState } from 'react';

import { ThemeSwitch } from './components/app/theme-switch';
import { trpc } from './trpc';

// Dev builds only: the constant condition lets the bundler drop the chunk from release builds.
// M0.8b moves it to the router as /dev/kitchen-sink.
const KitchenSink = import.meta.env.DEV ? lazy(() => import('./dev/kitchen-sink')) : null;
const KITCHEN_SINK_HASH = '#/dev/kitchen-sink';

// Placeholder page; M0.8b brings the shell, sidebar and routes, M0.9 the translations.
export function App() {
  const [version, setVersion] = useState<string>();

  useEffect(() => {
    trpc.system.info.query().then(
      (info) => {
        setVersion(info.version);
      },
      (error: unknown) => {
        console.error('career-aid: system.info failed', error);
      },
    );
  }, []);

  // Read on render: after changing the hash by hand, reload the window.
  if (KitchenSink && location.hash === KITCHEN_SINK_HASH) {
    return (
      <Suspense>
        <KitchenSink />
      </Suspense>
    );
  }

  return (
    <main className="grid min-h-screen place-items-center">
      <div className="flex flex-col items-center gap-4">
        <h1 className="text-page-title">career-aid</h1>
        {version && <p className="text-muted-foreground">Version {version}</p>}
        <ThemeSwitch />
      </div>
    </main>
  );
}
