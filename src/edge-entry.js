'use strict';
/** Titik masuk bundel untuk Edge Function (dibundel oleh scripts/build.js menjadi supabase/functions/task-api/app.js). */
module.exports = { store: require('./store'), api: require('./api') };
