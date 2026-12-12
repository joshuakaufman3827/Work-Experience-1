const fs = require('fs');
const path = require('path');
const express = require('express');
const { sendToSupport } = require('./support');

const app = express();
const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, '..', 'public');

// Anything submitted faster than this after the page loaded is treated as a bot.
const MIN_FORM_TIME_MS = 3000;

app.use(express.json());
app.use(express.urlencoded({ extended: false }));

// Serve the contact page ourselves (instead of as a static file) so the server
// can stamp the time the form was loaded into it. The same server clock is then
// used to check the submission, so a visitor's wrong computer clock can't matter.
app.get(['/contact', '/contact.html'], (req, res) => {
  const html = fs.readFileSync(path.join(PUBLIC_DIR, 'contact.html'), 'utf8');
  res.set('Cache-Control', 'no-store');
  res.type('html').send(html.replace('{{FORM_LOADED_AT}}', String(Date.now())));
});

app.use(express.static(PUBLIC_DIR, { extensions: ['html'] }));

// Returns a reason string if the submission looks like spam, otherwise null.
function spamReason(body) {
  // 1. Honeypot: people can't see this field, so it should always be empty.
  if ((body.website || '').trim() !== '') {
    return 'honeypot filled in';
  }

  // 2. Timing: nobody types a name, email and message in under 3 seconds.
  const loadedAt = Number(body.formLoadedAt);
  if (!Number.isFinite(loadedAt) || loadedAt <= 0) {
    return 'missing load time';
  }
  const elapsed = Date.now() - loadedAt;
  if (elapsed < MIN_FORM_TIME_MS) {
    return `sent ${elapsed}ms after load`;
  }

  return null;
}

app.post('/contact', (req, res) => {
  const reason = spamReason(req.body);
  if (reason) {
    // Drop it, but answer exactly like a real submission so bots don't adapt.
    console.log(`[spam] Dropped contact submission (${reason})`);
    return res.json({ ok: true });
  }

  const name = (req.body.name || '').trim();
  const email = (req.body.email || '').trim();
  const message = (req.body.message || '').trim();

  if (!name || !email || !message) {
    return res.status(400).json({ ok: false, error: 'Please fill in your name, email and message.' });
  }

  sendToSupport({ name, email, message });
  res.json({ ok: true });
});

app.listen(PORT, () => {
  console.log(`Calico Media site running at http://localhost:${PORT}`);
});
