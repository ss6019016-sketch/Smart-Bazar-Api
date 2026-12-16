// Vercel entry point: the compiled Express app (npm run build -> dist/) as one Node.js function.
// server.ts is not used here: Vercel handles the HTTP server, and there is no long-running timer
// (the daily jobs also run when the admin panel loads notifications).
import '../dist/src/config/timezone.js';
import { createApp } from '../dist/src/app.js';

export default createApp();
