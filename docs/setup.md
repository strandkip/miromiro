# Deploying miromiro

This takes miromiro from nothing to https://whybogus.org/. It is done once.
After that, every push to `main` that passes the tests is deployed by
GitHub Actions, which applies any new D1 migrations first.

korimako has to be running in the same Cloudflare account. Cloudflare's
dashboard changes often, so expect the odd menu to have moved.

## 1. The bucket

In https://dash.cloudflare.com, **Storage & databases**, **R2 object
storage**, **Create bucket**, named exactly `miromiro`, location automatic,
default storage class Standard. Leave public access off.

## 2. The database

**Storage & databases**, **D1 SQL database**, **Create database**, named
exactly `miromiro`. Its page shows a **Database ID**, a UUID. It is not a
secret: it is `database_id` in `wrangler.jsonc`, and has to be on `main`
before the deploy.

## 3. A placeholder Worker, and the name

**Compute**, **Workers & Pages**, **Create application**, **Start with
Hello World!**, named exactly `miromiro`. The first deploy replaces its
code.

Then, in that Worker, **Settings**, **Domains & Routes**, **Add**, **Custom
domain**: `whybogus.org`. A custom domain added in the dashboard survives
wrangler's deploys.

## 4. The deploy token

Once the pull request that adds the deploy job is merged, its **deploy**
job fails, because it has no token. In a clone of strandkip/conventions, on
a machine with curl, jq and a signed-in gh(1):

    tools/deploy-token miromiro+d1+r2

It prints a link that makes a token for it to work with, asks for that
token, and does the rest, the deploy included.

## 5. Check that it works

    curl -L -d name=dnssec-failed.org https://whybogus.org/

says that dnssec-failed.org does not validate, and why.
