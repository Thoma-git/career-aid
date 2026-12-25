import { useQuery } from '@tanstack/react-query';

import { useWorkspaceChanges } from '@/lib/workspace-changes';
import { ACCENT_FILL, workspaceStateQuery } from '@/lib/workspace';
import { cn } from 'cn';

import { AppSidebar } from './app-sidebar';
import { CommandPaletteProvider } from './command-palette';
import { WorkspaceActionsProvider } from './workspace-actions';

/** The window inside the shell: workspace stripe on top, sidebar, the page, the palette (IA §5). */
export function AppShell({ children }: { children: React.ReactNode }) {
  useWorkspaceChanges();
  const { data: state } = useQuery(workspaceStateQuery);
  const accent = state?.status === 'open' ? ACCENT_FILL[state.accent] : 'bg-transparent';
  return (
    <CommandPaletteProvider>
      <WorkspaceActionsProvider>
        <div className="flex h-screen flex-col">
          {/* WorkspaceStripe: decorative; the window title names the workspace (components.md). */}
          <div aria-hidden className={cn('h-(--stroke-stripe-width) flex-none', accent)} />
          <div className="flex min-h-0 flex-1">
            <AppSidebar />
            {/* `relative` holds screen-reader-only text inside: placed on the page instead, it would
                make the window scroll as well. */}
            <main className="relative min-w-0 flex-1 overflow-y-auto px-(--layout-main-padding-x) py-(--layout-main-padding-y) collapsed:p-5">
              <div className="mx-auto flex max-w-(--layout-content-max-width) flex-col gap-6">
                {children}
              </div>
            </main>
          </div>
        </div>
      </WorkspaceActionsProvider>
    </CommandPaletteProvider>
  );
}
