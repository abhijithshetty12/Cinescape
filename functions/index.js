const { onRequest } = require('firebase-functions/v2/https');
const { defineSecret } = require('firebase-functions/params');
const { assistantHandler } = require('./assistant');

const GEMINI_API_KEY = defineSecret('GEMINI_API_KEY');
const GROQ_API_KEY = defineSecret('GROQ_API_KEY');
const CLOUDFLARE_API_TOKEN = defineSecret('CLOUDFLARE_API_TOKEN');
const CLOUDFLARE_ACCOUNT_ID = defineSecret('CLOUDFLARE_ACCOUNT_ID');
const TMDB_API_KEY = defineSecret('TMDB_API_KEY');

exports.aiAssistant = onRequest({
  region: 'us-central1',
  cors: true,
  secrets: [GEMINI_API_KEY, GROQ_API_KEY, CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID, TMDB_API_KEY],
  timeoutSeconds: 60,
  memory: '256MiB',
  maxInstances: 10,
}, assistantHandler);
