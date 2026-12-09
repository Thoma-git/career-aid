// Spike S1 renderer: one tab per library the spike tries. Throwaway code.
import { markdown } from '@codemirror/lang-markdown';
import { AlertDialog } from '@base-ui/react/alert-dialog';
import { Dialog } from '@base-ui/react/dialog';
import { useVirtualizer } from '@tanstack/react-virtual';
import { basicSetup, EditorView } from 'codemirror';
import { StrictMode, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Document, Page, pdfjs } from 'react-pdf';
import 'react-pdf/dist/Page/TextLayer.css';
import 'react-pdf/dist/Page/AnnotationLayer.css';
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, Tooltip, XAxis, YAxis } from 'recharts';

import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

import './styles.css';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

const info = (() => {
  try {
    return JSON.parse(decodeURIComponent(location.hash.slice(1))) as Record<string, unknown>;
  } catch {
    return {};
  }
})();

/** Frames per second and the longest frame over the last second: smoothness in numbers. */
function FrameMeter() {
  const [stats, setStats] = useState({ fps: 0, worst: 0, jank: 0 });
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let start = last;
    let frames = 0;
    let worst = 0;
    let jank = 0;
    const tick = (now: number) => {
      const dt = now - last;
      last = now;
      frames++;
      worst = Math.max(worst, dt);
      if (dt > 50) jank++;
      if (now - start >= 1000) {
        setStats({ fps: Math.round((frames * 1000) / (now - start)), worst: Math.round(worst), jank });
        start = now;
        frames = 0;
        worst = 0;
        jank = 0;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <span className="meter" data-testid="frame-meter">
      {stats.fps} fps · longest frame {stats.worst} ms · frames &gt; 50 ms: {stats.jank}
    </span>
  );
}

function InfoPanel() {
  return (
    <section>
      <h2>Machine</h2>
      <pre>{JSON.stringify({ ...info, devicePixelRatio: window.devicePixelRatio }, null, 2)}</pre>
    </section>
  );
}

function DialogsPanel() {
  return (
    <section>
      <h2>Base UI dialogs</h2>
      <p>Open each one. Check: the backdrop dims, focus moves into the dialog, Tab stays inside, Esc closes, focus returns to the button.</p>
      <div className="row">
        <Dialog.Root>
          <Dialog.Trigger className="btn">Open dialog</Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Backdrop className="backdrop" />
            <Dialog.Popup className="popup">
              <Dialog.Title>Edit job</Dialog.Title>
              <Dialog.Description>A normal dialog with a field and a nested dialog.</Dialog.Description>
              <label>
                Company <input defaultValue="Beispiel AG" />
              </label>
              <div className="row">
                <Dialog.Root>
                  <Dialog.Trigger className="btn">Open nested dialog</Dialog.Trigger>
                  <Dialog.Portal>
                    <Dialog.Backdrop className="backdrop" />
                    <Dialog.Popup className="popup nested">
                      <Dialog.Title>Nested</Dialog.Title>
                      <Dialog.Description>Esc closes only this one.</Dialog.Description>
                      <Dialog.Close className="btn">Close</Dialog.Close>
                    </Dialog.Popup>
                  </Dialog.Portal>
                </Dialog.Root>
                <Dialog.Close className="btn">Close</Dialog.Close>
              </div>
            </Dialog.Popup>
          </Dialog.Portal>
        </Dialog.Root>

        <AlertDialog.Root>
          <AlertDialog.Trigger className="btn danger">Delete variant…</AlertDialog.Trigger>
          <AlertDialog.Portal>
            <AlertDialog.Backdrop className="backdrop" />
            <AlertDialog.Popup className="popup">
              <AlertDialog.Title>Delete this CV variant?</AlertDialog.Title>
              <AlertDialog.Description>An alert dialog: clicking the backdrop does not close it.</AlertDialog.Description>
              <div className="row">
                <AlertDialog.Close className="btn">Cancel</AlertDialog.Close>
                <AlertDialog.Close className="btn danger">Delete</AlertDialog.Close>
              </div>
            </AlertDialog.Popup>
          </AlertDialog.Portal>
        </AlertDialog.Root>
      </div>
    </section>
  );
}

const COMPANIES = ['Beispiel AG', 'Muster GmbH', 'Alpenblick Software', 'Seeufer Daten', 'Pilatus Labs', 'Reuss Analytics'];
const ROLES = ['Werkstudent:in Software', 'Data Engineering Intern', 'Working student, ML', 'Praktikum Backend', 'Junior Data Analyst'];
const ROWS = Array.from({ length: 3000 }, (_, i) => ({
  id: i + 1,
  company: COMPANIES[i % COMPANIES.length],
  role: ROLES[(i * 7) % ROLES.length],
  place: i % 3 === 0 ? 'Luzern' : i % 3 === 1 ? 'Zürich' : 'Remote',
  fit: ['Strong', 'Good', 'Partial', 'Weak'][(i * 13) % 4],
  workload: `${40 + ((i * 3) % 3) * 10} %`,
}));

function ListPanel() {
  const parent = useRef<HTMLDivElement>(null);
  const virtualizer = useVirtualizer({
    count: ROWS.length,
    getScrollElement: () => parent.current,
    estimateSize: () => 40,
    overscan: 10,
  });
  return (
    <section>
      <h2>Virtual list: 3,000 rows</h2>
      <p>Scroll fast with the wheel, the touchpad and the scrollbar, and with PgDn/End after a click inside. Watch the frame meter in the top bar.</p>
      <div ref={parent} className="list" tabIndex={0}>
        <div style={{ height: virtualizer.getTotalSize(), position: 'relative' }}>
          {virtualizer.getVirtualItems().map((v) => {
            const r = ROWS[v.index];
            return (
              <div key={v.key} className="list-row" style={{ transform: `translateY(${v.start}px)` }}>
                <span className="num">#{r.id}</span>
                <span className="grow">{r.role}</span>
                <span>{r.company}</span>
                <span>{r.place}</span>
                <span>{r.workload}</span>
                <span className={`pill fit-${r.fit.toLowerCase()}`}>{r.fit}</span>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

const EDITOR_TEXT = `# Motivationsschreiben (Test)

Type these with the Swiss German keyboard's dead keys, below the last line:
  ^ then e → ê      ´ then e → é      \` then a → à      ¨ then u → ü      ~ then n → ñ
  ^ then space → ^  (the bare accent)
Then Shift+¨ (!), AltGr+e (€), and the umlaut keys ä ö ü directly.

Check: every character appears once, in the right place, and the cursor doesn't jump.

`;

function EditorPanel() {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!host.current) return;
    // CodeMirror adds its styles as a <style> tag, which the strict CSP (style-src 'self') blocks.
    // Inside a shadow root it uses constructed stylesheets instead, which CSP allows.
    const shadow = host.current.shadowRoot ?? host.current.attachShadow({ mode: 'open' });
    shadow.replaceChildren();
    const view = new EditorView({
      doc: EDITOR_TEXT,
      extensions: [basicSetup, markdown(), EditorView.lineWrapping],
      root: shadow,
      parent: shadow,
    });
    view.dispatch({ selection: { anchor: view.state.doc.length } });
    view.focus();
    return () => view.destroy();
  }, []);
  return (
    <section>
      <h2>CodeMirror 6 with German dead keys</h2>
      <div ref={host} className="editor" />
      <h3>For comparison: a plain text area</h3>
      <textarea className="plain" rows={3} aria-label="Plain text area" defaultValue="Type the same here: " />
    </section>
  );
}

function PdfPanel() {
  const [pages, setPages] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [ms, setMs] = useState<number | null>(null);
  const t0 = useRef(performance.now());
  return (
    <section>
      <h2>react-pdf page</h2>
      <p>
        A Typst-made page (fictional persona). Check: text sharp at your scale, text selectable, no console errors.{' '}
        {pages > 0 && `Pages: ${pages}. `}
        {ms !== null && `First page rendered in ${ms} ms.`}
        {error && <strong className="error"> Error: {error}</strong>}
      </p>
      <div className="pdf">
        <Document
          file="./sample.pdf"
          onLoadSuccess={(d) => setPages(d.numPages)}
          onLoadError={(e) => setError(e.message)}
          onSourceError={(e) => setError(e.message)}
        >
          <Page pageNumber={1} width={640} onRenderSuccess={() => setMs(Math.round(performance.now() - t0.current))} />
        </Document>
      </div>
    </section>
  );
}

const MONTHS = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun'];
const CHART = MONTHS.map((m, i) => ({ month: m, applied: 3 + ((i * 5) % 7), interviews: (i * 3) % 4, offers: i === 5 ? 1 : 0 }));

function ChartPanel() {
  return (
    <section>
      <h2>Recharts</h2>
      <p>Hover the bars and the line. Check: tooltips follow the pointer, lines are crisp at your scale.</p>
      <div className="row">
        <BarChart width={520} height={300} data={CHART}>
          <CartesianGrid strokeDasharray="3 3" />
          <XAxis dataKey="month" />
          <YAxis allowDecimals={false} />
          <Tooltip />
          <Legend />
          <Bar dataKey="applied" fill="#4F5BD5" />
          <Bar dataKey="interviews" fill="#8B93E6" />
        </BarChart>
        <LineChart width={520} height={300} data={CHART}>
          <CartesianGrid strokeDasharray="3 3" />
          <XAxis dataKey="month" />
          <YAxis allowDecimals={false} />
          <Tooltip />
          <Line type="monotone" dataKey="applied" stroke="#4F5BD5" />
          <Line type="monotone" dataKey="offers" stroke="#2F855A" />
        </LineChart>
      </div>
    </section>
  );
}

const TABS = { Machine: InfoPanel, Dialogs: DialogsPanel, List: ListPanel, Editor: EditorPanel, PDF: PdfPanel, Chart: ChartPanel } as const;
type Tab = keyof typeof TABS;

function App() {
  const [tab, setTab] = useState<Tab>('Machine');
  const Panel = TABS[tab];
  // S1_TOUR=1: visit every tab once; main.mjs saves a screenshot when the title changes.
  useEffect(() => {
    if (!info.tour) return;
    const tabs = Object.keys(TABS) as Tab[];
    let i = 0;
    const id = setInterval(() => {
      if (i >= tabs.length) {
        clearInterval(id);
        document.title = 'tour:done';
        return;
      }
      const t = tabs[i++];
      setTab(t);
      setTimeout(() => (document.title = `tour:${t}`), 2500);
    }, 4000);
    return () => clearInterval(id);
  }, []);
  return (
    <>
      <header>
        <strong>Spike S1</strong>
        <nav>
          {(Object.keys(TABS) as Tab[]).map((t) => (
            <button key={t} className={t === tab ? 'btn active' : 'btn'} onClick={() => setTab(t)} aria-pressed={t === tab}>
              {t}
            </button>
          ))}
        </nav>
        <FrameMeter />
      </header>
      <main>
        <Panel />
      </main>
    </>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
