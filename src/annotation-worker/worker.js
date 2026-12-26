// Annotation worker: turns a reader's note into a GitHub issue.
// .github/workflows/annotation-pr.yml then opens a pull request for it.
//
// The page POSTs JSON:
//   { season, episode, highlight, note, name, turnstileToken }
// The letter's text must be at SITE_URL/season{season}/text/{episode}.txt
// This worker never publishes anything. It only opens an issue.
//
// Settings (wrangler.toml):  SITE_URL, GITHUB_REPO, RATE_LIMITER
// Secrets  (wrangler secret put): GITHUB_TOKEN, TURNSTILE_SECRET
//   GITHUB_TOKEN should be a fine-grained token limited to this one repo,
//   with "Issues: read and write" and no other write permission.

const MAX_BODY = 10_000; // characters
const MAX_HIGHLIGHT = 500;
const MAX_NOTE = 2000;
const MAX_NAME = 80;

export default {
  async fetch(request, env) {
    const origin = new URL(env.SITE_URL).origin;
    const reply = (status, data) =>
      Response.json(data, {
        status,
        headers: { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' },
      });

    // Browsers send this first to ask whether the site may call us.
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': origin,
          'Access-Control-Allow-Methods': 'POST',
          'Access-Control-Allow-Headers': 'Content-Type',
        },
      });
    }

    if (request.method !== 'POST') return reply(405, { error: 'Method not allowed.' });

    // Origin can be faked outside a browser, so this only stops other websites.
    // Turnstile and manual review are the real protection.
    if (request.headers.get('Origin') !== origin) return reply(403, { error: 'Not allowed.' });

    try {
      const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
      const { success: withinLimit } = await env.RATE_LIMITER.limit({ key: ip });
      if (!withinLimit) return reply(429, { error: 'Too many notes at once. Please wait a minute.' });

      const input = await readInput(request);
      if (input.error) return reply(400, { error: input.error });

      if (!(await isHuman(input.turnstileToken, env))) {
        return reply(403, { error: 'Verification failed. Please try again.' });
      }

      if (!(await isInLetter(input.annotation, env))) {
        return reply(400, { error: 'That text was not found in the letter.' });
      }

      // The page uses this id to tell when the note has been published.
      const issueNumber = await createIssue(input.annotation, env);
      return reply(201, { id: `issue-${issueNumber}` });
    } catch (err) {
      // Details go to the worker's private log, not to the visitor.
      console.error(err);
      return reply(502, { error: 'Could not submit your note. Please try again later.' });
    }
  },
};

async function readInput(request) {
  const raw = await request.text();
  if (raw.length > MAX_BODY) return { error: 'Submission is too long.' };

  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return { error: 'Invalid submission.' };
  }

  const text = (key) => (typeof body?.[key] === 'string' ? body[key].trim() : '');
  const annotation = {
    season: body?.season ?? 1, // pages cached from before season 2 send none
    episode: text('episode'),
    highlight: text('highlight'),
    note: text('note'),
    name: text('name') || 'Anonymous',
  };

  // These become part of a URL below, so only allow a small whole number and
  // plain file names. The workflow repeats the same checks.
  const { season } = annotation;
  if (!Number.isInteger(season) || season < 1 || season > 99) return { error: 'Unknown letter.' };
  if (!/^[a-z0-9_-]{1,100}$/.test(annotation.episode)) return { error: 'Unknown letter.' };
  if (annotation.highlight.length < 3) return { error: 'Please select some text from the letter.' };
  if (annotation.highlight.length > MAX_HIGHLIGHT) return { error: 'Please select a shorter passage.' };
  if (!annotation.note) return { error: 'Please write a note.' };
  if (annotation.note.length > MAX_NOTE) return { error: 'Please shorten your note.' };
  if (annotation.name.length > MAX_NAME) return { error: 'Please shorten your name.' };

  return { annotation, turnstileToken: text('turnstileToken') };
}

// Ask Cloudflare whether the page's Turnstile check passed.
async function isHuman(token, env) {
  if (!token) return false;
  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ secret: env.TURNSTILE_SECRET, response: token }),
  });
  const result = await res.json();
  return result.success === true;
}

// The highlighted passage must really appear in the published letter.
async function isInLetter({ season, episode, highlight }, env) {
  const res = await fetch(`${env.SITE_URL}/season${season}/text/${episode}.txt`);
  if (res.status === 404) return false;
  if (!res.ok) throw new Error(`Letter fetch failed: ${res.status}`);
  const squash = (s) => s.replace(/\s+/g, ' ');
  return squash(await res.text()).includes(squash(highlight));
}

async function createIssue(annotation, env) {
  // The note goes in a JSON code block, so GitHub shows it literally: no
  // @mentions, links or images. JSON escapes line breaks, so a note cannot
  // close the block early.
  const body = [
    'A reader submitted this note. A pull request for it will open shortly.',
    '',
    '```json',
    JSON.stringify(annotation, null, 2),
    '```',
  ].join('\n');

  const res = await fetch(`https://api.github.com/repos/${env.GITHUB_REPO}/issues`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
      'User-Agent': 'annotation-worker',
    },
    body: JSON.stringify({
      title: `Annotation: ${annotation.episode}`,
      body,
      labels: ['annotation'],
    }),
  });
  if (!res.ok) throw new Error(`GitHub issue creation failed: ${res.status}`);
  return (await res.json()).number;
}
