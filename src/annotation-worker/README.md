# Annotation worker

A small Cloudflare Worker that lets readers submit notes without a GitHub account.

1. The page (`index.html`) sends the note and a Turnstile (CAPTCHA) token to this worker.
2. The worker checks the note and opens a GitHub issue.
3. `.github/workflows/annotation-pr.yml` opens a pull request for that issue.
4. Merge the PR to publish the note, or close it to reject it.

Every season works the same way: the page sends the letter's season number, and
the note is saved in that season's `annotations` folder.

Live at: https://agnes-annotations.garyschulte.workers.dev

## Secrets

Stored encrypted in Cloudflare. **Never commit these.**

| Name | What it is | Where it comes from |
|---|---|---|
| `TURNSTILE_SECRET` | Lets the worker ask Cloudflare whether a reader passed the CAPTCHA | Cloudflare dashboard → Turnstile → `AgnesReads` widget → secret key |
| `GITHUB_TOKEN` | Lets the worker open issues | GitHub → Settings → Developer settings → Fine-grained tokens |

The GitHub token should have:

- **Resource owner:** `garyschulte` (the workflow ignores issues from any other account)
- **Repository access:** only `AgnesReads`
- **Permissions:** Issues → Read and write, and nothing else (GitHub adds Metadata: Read-only)

It expires. When it does, readers see "Could not submit your note" until it is replaced.

## Settings that are not secret

| Name | Where | What it is |
|---|---|---|
| `SITE_URL` | `wrangler.toml` | The site. Only pages from this address may submit, and letters are read from it |
| `GITHUB_REPO` | `wrangler.toml` | The repo where issues are opened |
| `RATE_LIMITER` | `wrangler.toml` | About 5 submissions a minute per IP address |
| `ANNOTATION_URL` | `index.html` | This worker's address |
| `TURNSTILE_SITE_KEY` | `index.html` | The public half of the Turnstile widget |

## Commands

Run these from `src/annotation-worker`.

```sh
# Sign in (opens a browser)
npx wrangler@latest login

# Deploy. Needed after changing worker.js or wrangler.toml. Secrets are kept.
npx wrangler@latest deploy

# Set or replace a secret. Prompts for the value and takes effect immediately.
npx wrangler@latest secret put TURNSTILE_SECRET
npx wrangler@latest secret put GITHUB_TOKEN

# List secret names (values are never shown)
npx wrangler@latest secret list

# Watch live logs and errors
npx wrangler@latest tail

# Undo the last deploy
npx wrangler@latest rollback
```

Pushing to GitHub does not deploy the worker.

## First-time setup

1. Create a Turnstile widget (Managed mode) with hostname `garyschulte.github.io`.
2. Create the GitHub token described above.
3. Run `login`, `deploy`, then both `secret put` commands.
4. Put the worker address and Turnstile site key in `index.html`.
5. In the GitHub repo, go to Settings → Actions → General and tick
   "Allow GitHub Actions to create and approve pull requests".

## Check that it is running

```sh
curl -i -X POST https://agnes-annotations.garyschulte.workers.dev \
  -H 'Origin: https://garyschulte.github.io' \
  -H 'Content-Type: application/json' \
  -d '{"episode":"1942-05-07-agnes-to-all","highlight":"pet goat","note":"test"}'
```

A `403` with "Verification failed" is the right answer: the worker is up and is
refusing a request with no CAPTCHA token. This does not test the secrets. Only a
real submission from the site does.

## Troubleshooting

| What you see | Likely cause |
|---|---|
| "Verification failed" on the site | `TURNSTILE_SECRET` is missing or wrong |
| "Could not submit your note" | `GITHUB_TOKEN` is missing, wrong or expired. Check `tail` |
| "Could not send your note. Please check your connection" | The reader is offline, `ANNOTATION_URL` is wrong, or the page's address does not match `SITE_URL` |
| "Too many notes at once" | The rate limit. Wait a minute |
| Issue appears but no PR | Check the Actions tab, and the setting in setup step 5 |

If a secret leaks, revoke the token on GitHub or rotate the key in Turnstile,
then run `secret put` with the new value.
