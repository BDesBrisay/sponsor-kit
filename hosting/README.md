# Activate checkout on the public wall

The public Site includes its own payment Worker. It sells the prices in the showcase branch of BDesBrisay/sponsor-kit. The blue demo square works independently of merchant configuration.

1. In the Stripe account that should receive the money, create a live webhook endpoint at `https://sponsor-kit-ad-desk.hellogoodbyetomorrow.chatgpt.site/webhook`. Select `checkout.session.completed` and `checkout.session.async_payment_succeeded`.
2. In the Site's production environment, store three secrets. Use `STRIPE_SECRET_KEY` for the live Stripe API key with access to create and retrieve Checkout Sessions, `STRIPE_WEBHOOK_SECRET` for that endpoint's signing secret, and `GITHUB_TOKEN` for a fine-grained token with Contents read/write on BDesBrisay/sponsor-kit. The Worker writes paid records to the showcase branch. Configure secrets through the hosting settings.
3. Deploy the saved Site version with the new environment revision. A numbered tile should now offer **Continue to Stripe**. The free square should still offer **Apply to demo square**. The first confirmed payment adds the sponsor to the wall and triggers the GitHub README refresh.

An existing standalone Sponsor Kit Worker can also drive this Site. Configure its storefront origin, catalog, webhook and repository, then set the Site's `SPONSOR_KIT_CHECKOUT_ORIGIN` to its public HTTPS origin and redeploy. This option uses the remote Worker's credentials.
