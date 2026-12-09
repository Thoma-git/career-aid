import { useEffect, useState } from 'react';

import { trpc } from './trpc';

// Placeholder shell; M0.8 brings the design system, sidebar and routes, M0.9 the translations.
export function App() {
  const [version, setVersion] = useState<string>();

  useEffect(() => {
    let current = true;
    trpc.system.info.query().then(
      (info) => {
        if (current) setVersion(info.version);
      },
      (error: unknown) => {
        console.error('career-aid: system.info failed', error);
      },
    );
    return () => {
      current = false;
    };
  }, []);

  return (
    <main className="shell">
      <h1>career-aid</h1>
      {version && <p>Version {version}</p>}
    </main>
  );
}
