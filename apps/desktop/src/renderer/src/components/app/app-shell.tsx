import { AppSidebar } from './app-sidebar';
import { CommandPaletteProvider } from './command-palette';

/** The window inside the shell: workspace stripe on top, sidebar, the page, the palette (IA §5). */
export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <CommandPaletteProvider>
      <div className="flex h-screen flex-col">
        {/* WorkspaceStripe: decorative; the window title names the workspace (components.md). */}
        <div aria-hidden className="h-(--stroke-stripe-width) flex-none bg-workspace-indigo" />
        <div className="flex min-h-0 flex-1">
          <AppSidebar />
          <main className="min-w-0 flex-1 overflow-y-auto px-(--layout-main-padding-x) py-(--layout-main-padding-y) max-[900px]:p-5">
            <div className="mx-auto flex max-w-(--layout-content-max-width) flex-col gap-6">
              {children}
            </div>
          </main>
        </div>
      </div>
    </CommandPaletteProvider>
  );
}
