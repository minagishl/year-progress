# year-progress

Pre-generated PNG images that show how much of a year has passed, served by Cloudflare Workers Static Assets. Google Apps Script (GAS) only calculates the progress and posts to Slack.

![2027 is 50% complete.](docs/preview.png)

## Image URLs

```
<CDN_BASE_URL>/v1/<year>/<progress>.png
```

Example: `<CDN_BASE_URL>/v1/2027/50.png`

| Part         | Description           |
| ------------ | --------------------- |
| `v1`         | Design version        |
| `<year>`     | 2026 to 2035          |
| `<progress>` | Integer from 0 to 100 |

Images are 1200 × 320 px PNG files served with `Cache-Control: public, max-age=31536000, immutable`. Missing images return 404.

## Local usage

Requires Node.js 24 or later and pnpm. Image generation needs no network access.

```sh
pnpm install
pnpm build      # generate 1,010 images into dist/
pnpm lint       # static analysis
pnpm test       # unit tests
pnpm verify     # check the output and the Wrangler local server (after build)
pnpm preview    # build and serve locally
```

After `pnpm preview` starts, open `/v1/2027/50.png` on the URL it prints.

### Choosing the years to generate

```sh
pnpm build --from 2036 --to 2040
```

The arguments are for local use. `dist/` then holds only those years, and `pnpm verify` fails. To publish more years, follow the next section.

## Adding years

1. Raise `YEARS.to` in `src/config.js`. Do not change `from`, or published images disappear.
2. Run `pnpm build && pnpm lock`.
3. Run `pnpm verify`, commit `src/config.js` and `designs.lock.json`, then deploy.

Cloudflare allows 100 rules in `_headers`. This project uses one per design version and year.

## Changing the design

Do not change published images. Add a new version instead.

1. Copy `src/designs/v1.js` to `v2.js`, edit `layout`, `colors` and so on, and rename the export at the bottom to `v2`.
2. Add `v2` to `DESIGNS` in `src/config.js`, keeping `v1`.
3. Run `pnpm build && pnpm lock && pnpm verify`.
4. After deploying, set `DESIGN_VERSION` to `v2` in the GAS script.

`designs.lock.json` holds hashes of the published images. `pnpm verify` fails if the `v1` output changes (including through dependency updates) or an image is missing. Every deploy replaces the whole asset set, so old versions are generated each time. Only for a design that was never published, you may delete its entry and run `pnpm lock` again.

## Deploying to Cloudflare

```sh
pnpm exec wrangler login
pnpm run deploy:cloudflare   # build, verify, wrangler deploy
```

The Worker is named `year-progress`. Wrangler prints the public URL when it deploys. To use a custom domain, see the commented `routes` entry in `wrangler.jsonc`.

## GitHub Actions

| Workflow | Trigger                         | What it does                                           |
| -------- | ------------------------------- | ------------------------------------------------------ |
| `CI`     | Pushes to `main`, pull requests | Lint, test, build, verify. Saves `dist` as an artifact |
| `Deploy` | Manual (`main` only)            | Runs the same checks, then deploys                     |

Add these secrets under Settings → Secrets and variables → Actions:

- `CLOUDFLARE_API_TOKEN`: an API token created from the "Edit Cloudflare Workers" template
- `CLOUDFLARE_ACCOUNT_ID`: the ID of the account to deploy to

Then run Actions → Deploy → Run workflow.

## Connecting GAS and Slack

1. Create an [Apps Script](https://script.google.com/) project and paste in `examples/gas/Code.js`. If you are replacing existing code, remove the Google Slides and Drive logic and any old triggers you no longer need.
2. In the project settings, turn on showing the `appsscript.json` manifest in the editor, then replace it with `examples/gas/appsscript.json`.
3. Add these Script Properties in the project settings:

| Property                     | Value                                 |
| ---------------------------- | ------------------------------------- |
| `CDN_BASE_URL`               | The `https://` URL of your deployment |
| `SLACK_WORKFLOW_WEBHOOK_URL` | Workflow Builder webhook URL          |
| `SLACK_INCOMING_WEBHOOK_URL` | Incoming Webhook URL                  |

Set only the webhooks you use. If both are set, both receive the post.

4. Run `postYearProgress` manually to check the result. This posts to Slack for real.
5. Run `setupDailyTrigger` once. It recreates only the trigger for `postYearProgress` and leaves other triggers alone.

In Workflow Builder, define the text variables `year`, `progress` and `image_url`.

### Limitations

- GAS time-driven triggers do not run at an exact time. Even with `atHour(9).nearMinute(0)`, the run may be earlier or later than 09:00 JST.
- A failed post marks the execution as failed. The trigger stays and posts again the next day, but the failed post is not retried.
- Add more images before 2036. A post for a year without images shows no picture.

## License

The code is under the [MIT License](LICENSE). The bundled font [Inter](https://github.com/rsms/inter) 4.1 Bold (`fonts/Inter-Bold.ttf`, Copyright The Inter Project Authors) is under the [SIL Open Font License 1.1](fonts/OFL.txt).
