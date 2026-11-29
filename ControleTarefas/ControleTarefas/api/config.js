export default function handler(req, res) {
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Método não permitido' });
    return;
  }

  const firebase = {
    apiKey: process.env.FIREBASE_API_KEY || '',
    authDomain: process.env.FIREBASE_AUTH_DOMAIN || '',
    projectId: process.env.FIREBASE_PROJECT_ID || '',
    storageBucket: process.env.FIREBASE_STORAGE_BUCKET || '',
    messagingSenderId: process.env.FIREBASE_MESSAGING_SENDER_ID || '',
    appId: process.env.FIREBASE_APP_ID || '',
  };

  const firebaseConfigured = Boolean(
    firebase.apiKey && firebase.authDomain && firebase.projectId && firebase.appId
  );

  const rawModel = (process.env.GEMINI_MODEL || 'gemini-3.8-flash').trim();
  const aiModel = rawModel.replace(/^models\//i, '') || 'gemini-3.8-flash';

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    firebaseConfigured,
    firebase: firebaseConfigured ? firebase : null,
    aiConfigured: Boolean(process.env.GEMINI_API_KEY),
    aiModel,
  });
}
