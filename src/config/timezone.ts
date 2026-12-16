/**
 * Calendar dates ("today", due dates) follow the store's time zone, like the Angular app does in the
 * browser. Imported first by every entry point, before any Date is created.
 */
process.env.TZ = process.env.APP_TIMEZONE || 'Asia/Karachi';

export {};
