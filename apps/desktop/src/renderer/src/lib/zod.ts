// Zod compiles object checks with `new Function` where it may. The app's CSP refuses that, and even
// Zod's harmless probe for it is logged as a violation, so the renderer turns it off (decision 0046).
// Imported by the module that checks forms, so Zod loads with the first page that has one.
import { z } from 'zod';

z.config({ jitless: true });
