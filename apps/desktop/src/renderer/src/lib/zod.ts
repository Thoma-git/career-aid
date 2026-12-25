// Zod compiles object checks with `new Function` where it may. The app's CSP refuses that, and even
// Zod's harmless probe for it is logged as a violation, so the renderer turns it off (decision 0046).
// Imported first in main.tsx, before any schema is used.
import { z } from 'zod';

z.config({ jitless: true });
