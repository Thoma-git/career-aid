// The preload exposes exactly one thing to the page: the electron-trpc link (spec §3).
import { exposeElectronTRPC } from 'electron-trpc/preload';

exposeElectronTRPC();
