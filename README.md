# Sponsor Kit

Sponsor an open-source project by buying a numbered homepage tile and an ad in its GitHub README. Each maintainer controls the sponsor list, the storefront, and the Stripe account. The free demo square and the numbered paid inventory share one storefront.

[Try the public demo](https://sponsor-kit-ad-desk.hellogoodbyetomorrow.chatgpt.site/) · [Use this GitHub template](https://github.com/BDesBrisay/sponsor-kit/generate)

Maintainers can run the standalone kit with zero platform fee. The optional network checkout splits a sale 90% to the repository maintainer and 10% to Sponsor Kit before payment processing fees and refunds. A $100 placement allocates $90 and $10 respectively.

## Try the ad desk

Use Node.js 22 or later and the system `zip` utility. From this directory run:

```sh
npm run setup
npm run build
npm start
```

Open [the local storefront](http://127.0.0.1:4173). Choose the blue **Demo** square, enter a company name and an HTTPS website, and add an optional logo or tagline. **Copy budget memo** gives you a purchasing brief and a link that opens the same design. **Save billboard postcard** puts the company name on a photographed roadside billboard and exports the design as a PNG. **Apply to demo square** saves a local proof you can edit, reopen, or download as Markdown. Proof links on privately hosted sites inherit that site's access restrictions.

The demo square is always free. A connected store also sells numbered tiles. Until a checkout is configured, visitors can prepare creative and save proofs. The sample rate card uses $25, $100, and $250 one-time, nonexclusive placements for 30 days. Every purchase gets the full term. There are no subscriptions or guaranteed traffic figures.

## The Open Source Wall

Each wall supports one repository. A sponsor picks an open tile, sees the price and term, and designs the credit that goes in the README. Six tiles make a sheet. Additional sheets open as the wall fills. If two completed checkouts select the same tile, GitHub commit ordering awards the preferred position to the first and the next available position to the second.

The public wall carries its own unpaid billboard and fills unclaimed numbered tiles with publisher projects from the optional `house_ads` list. The first list item fills tile 001. A purchased creative takes over its numbered tile until expiry. These fallback promotions appear only on the wall. Maintainers can mark an entry with `kind: house` to do the same. The downloadable template starts with empty sponsor lists. Set `repository` to `owner/repo` to link the wall to GitHub. Without that slug, the static wall includes a download of the project README generated at build time.

The default first funding goal is $1,000. Change `funding_goal_usd` in the repository to set your own. Progress measures gross payments recorded by this version of the checkout, before fees and refunds. House ads, manual credits, and local previews contribute zero. Expired ads leave the wall and README, while their recorded payments still count toward the goal.

The build writes a static wall snapshot. A connected store reads the Worker's `GET /wall` feed on load, after a successful purchase, and about once a minute while the page is visible. New sponsors appear without a storefront rebuild. Apply a design to the blue demo square and choose **View on the wall** to see it. Editing it replaces the same local proof. Its creative never enters numbered inventory or funding totals.

## Add sponsors to an existing repository

After `npm run setup`, run the following from the downloaded kit:

```sh
node scripts/install.mjs ../your-repo
```

The installer adds the core under `.sponsor-kit/`, its GitHub workflow, a repo-owned `sponsors.yml`, and one pair of README markers. It preserves an existing sponsor configuration, package manifest, and README copy. Re-running it with identical files is safe. Place the standalone markers `<!-- SPONSORS:START -->` and `<!-- SPONSORS:END -->` wherever the sponsor section should appear.

In the target repo, set `project`, `repository`, `description`, and optionally the storefront's `cta_url`. Keep the tier IDs stable and customize display names, USD prices, run lengths, and the three supported formats (`link`, `logo`, `feature`). For a manual placement, add a record under a tier's `sponsors` list:

```yaml
sponsors:
  - name: Example Company
    url: https://example.com
    blurb: Proudly funding the next release.
    expires_at: "2027-02-01T00:00:00Z"
```

A logo or featured placement also accepts an optional HTTPS `logo` URL ending in PNG, JPG, JPEG, or WebP. The README references that image directly. Use a stable public asset URL. Featured placements support a tagline of up to 90 characters. Manual records with no expiry stay visible until removed. Paid records retain a hashed transaction identifier after expiry, so webhook retries cannot restore an expired ad.

Commit the files to your default branch and enable GitHub Actions. The workflow needs **Contents: write** and a branch that permits its bot to commit the generated README. Sponsor edits trigger updates, and an hourly refresh removes expired placements. Scheduled Actions can run later than the scheduled time. For a local refresh inside the target repository:

```sh
npm ci --prefix .sponsor-kit --ignore-scripts
node .sponsor-kit/update.mjs
```

Customize `.sponsor-kit/sponsors.template.md` for a different layout. The generator accepts an alternate target file as its first argument and optional `markers.start` and `markers.end` settings in YAML. Update the workflow target and Git paths if you change the output filename. To start a new project, use the kit itself as the repository.

## README creation by coding agents

Use the GitHub template for a new repository, or use **Copy agent setup** in the demo’s developer section for an existing one. Installing the kit adds a short, repo-scoped block to `AGENTS.md`. Its instructions apply when an agent creates or rewrites this project's README.

After setup, `restore_readme_section: true` allows the generator to create a missing README or append the section if both sponsor markers are absent. A partial or duplicate pair produces an error so a maintainer can resolve it. README edits trigger the same refresh as sponsor edits. Set the option to `false` for strict marker placement. To retire sponsorships, disable the workflow and remove its agent instructions and README section.

Keep the credit related to the open-source project it funds. [GitHub's advertising guidance](https://docs.github.com/en/site-policy/acceptable-use-policies/github-acceptable-use-policies#10-advertising-on-github)

## Connect self-service payments

1. For standalone payments, keep a copy of the whole kit for your storefront and Worker. Set its `sponsors.yml` to the same catalog as the target repository. The Worker reads current prices from the target repo for every checkout.
2. In `worker/wrangler.toml`, set `GITHUB_REPOSITORY`, the repository's default `GITHUB_BRANCH`, and the exact deployed storefront `SITE_URL`, including its path. Pick a rate-limit namespace ID unique in your Cloudflare account. A Worker serves one store. For a non-default store branch, set the GitHub Actions repository variable `SPONSOR_KIT_STORE_BRANCH` to that branch and set `readme_branch` in its `sponsors.yml` so README links point there.
3. Create a fine-grained GitHub access token restricted to that repository with **Contents: read and write**. The Worker commits with this credential so the push triggers Actions. Set the credentials as Worker secrets. Use your own Stripe test keys for the first installation.

```sh
cd worker
npx wrangler@4 secret put GITHUB_TOKEN
npx wrangler@4 secret put STRIPE_SECRET_KEY
npx wrangler@4 secret put STRIPE_WEBHOOK_SECRET
npx wrangler@4 deploy
```

4. In Stripe, configure a webhook at `https://YOUR-WORKER.workers.dev/webhook` for `checkout.session.completed` and `checkout.session.async_payment_succeeded`. Use this endpoint's signing secret for `STRIPE_WEBHOOK_SECRET`. You can create the Stripe endpoint before deploying the Worker.
5. Set `checkout_origin` in the storefront's YAML to the deployed Worker origin. Set `cta_url` to the sponsorship page in the target repo. Rebuild the storefront with `npm run build` and serve the contents of `dist/` on your personal site or a static host that supports commercial checkout. All asset URLs are relative, so a `/sponsor/` subdirectory works. Rebuild whenever the advertised price, format, or term changes.
6. Make a Stripe test-mode purchase. Check the return page, the sponsor record commit, and the generated README on GitHub. After that check, switch to the owner's live key and matching live-mode webhook signing secret to take money.

The browser sends company information and a tier ID. The Worker checks the configured repo's price, creates a one-time Stripe Checkout Session, validates the signed webhook, and retrieves the paid session from Stripe. Only a confirmed matching payment produces a sponsor record. A hash of the session ID deduplicates retries. GitHub file SHA checks and bounded retries keep simultaneous purchases from overwriting each other. README content uses escaped text and HTTPS links. Billing emails and raw Stripe session identifiers stay out of the repository.

The return page checks whether payment cleared and whether the sponsor record was committed. The README appears after the separate GitHub Action runs. Keep a purchased tier's ID and format available while payments are outstanding. For refunds or content removal, refund in Stripe and set `disabled: true` on the sponsor record. Keeping this record prevents replay. This edition lets owners handle refunds individually.

[Stripe fulfillment guide](https://docs.stripe.com/checkout/fulfillment) · [GitHub repository contents API](https://docs.github.com/en/rest/repos/contents) · [GitHub workflow triggers](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/trigger-a-workflow)

## Platform-managed revenue sharing

In network mode, the platform operator deploys a Worker for an enrolled repository and binds it to the maintainer’s connected Stripe account. The operator verifies the repository owner and payee association and completes Stripe Connect onboarding once per publisher. The repository maintainer can then offer placements through their own wall. The browser supplies creative and tier selection. Repository and payee bindings come from the operator's deployment.

1. Set `SITE_URL`, `GITHUB_REPOSITORY`, `GITHUB_BRANCH`, and `STRIPE_CONNECTED_ACCOUNT` (the onboarded maintainer’s `acct_…` ID) as Worker variables. Configure the repository-scoped `GITHUB_TOKEN` as in standalone mode.
2. On the **platform-owned Worker**, set `STRIPE_PLATFORM_SECRET_KEY` as a secret. Use this in place of the standalone `STRIPE_SECRET_KEY`. A deployment with incomplete or conflicting credentials rejects checkout.
3. Configure a Stripe **connected accounts** webhook for that Worker using the two checkout events above. Set its signing secret in `STRIPE_WEBHOOK_SECRET`. The Worker verifies the signature and matches the event's account and repository to its configured publisher.
4. Use the platform's test credentials and a connected test account first. Verify a test payment on the maintainer account, the application fee on the platform account, and the sponsor credit in the repo. Configure live credentials and a corresponding live webhook when the operator is ready to accept real payments.

Stripe Checkout creates a direct charge on the maintainer's account with a 10% application fee. The webhook reads the actual application fee from the paid payment intent. It records gross cents, platform fee cents, and the maintainer's share before processing fees, once per paid session. Standalone checkout leaves the platform fee at zero. Gross records are historical and actual net payouts are reported by Stripe. On a refund, choose whether to refund the application fee in Stripe and disable the placement in the repo.

[Stripe Connect direct charges and fee refunds](https://docs.stripe.com/connect/direct-charges)

## Check the kit

`npm test` exercises README boundaries, expiry, the installer, and the checkout-to-README path against simulated Stripe and GitHub responses. This does not run a real charge.

<!-- SPONSORS:START -->

## Project sponsors

### The Billboard

<p><a href="https://sponsor-kit-ad-desk.hellogoodbyetomorrow.chatgpt.site/#kit"><strong>Sponsor Kit</strong></a><br>The open-source kit behind this wall. Run one for your own repository.<br><em>House ad · unpaid</em></p>

<a href="https://sponsor-kit-ad-desk.hellogoodbyetomorrow.chatgpt.site/#wall">Sponsor this project</a>

<!-- SPONSORS:END -->
