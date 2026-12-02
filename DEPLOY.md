# Deploying the website

`npm run deploy` publishes the website at **skyloom.kylewillett.com**: the web
app at the root, and the privacy policy and support page that the App Store
listing and the app's About sheet link to, at `/privacy` and `/support`. The iOS
app is built separately (`npm run ios`).

The site is a static build (`dist/`) hosted on **S3 behind CloudFront**:

- **Bucket:** `kylewillett.com`, objects under the `skyloom/` prefix (`s3://kylewillett.com/skyloom/`)
- **Region:** `us-east-1`
- **Served at a subdomain root** (`skyloom.kylewillett.com`). CloudFront's
  **Origin Path** is `/skyloom`, so the app sees itself at `/`. That's why
  Vite's `base` stays the default `/`.
- The bucket stays **private**; CloudFront reads it through an **Origin Access Control (OAC)**.
- A **CloudFront Function** ([`deploy/index-rewrite.js`](deploy/index-rewrite.js))
  serves `/privacy` and `/support` from their `index.html`, since S3 behind OAC
  has no directory index.
- **No access logs.** The privacy policy says Skyloom keeps no logs of visits, so
  leave the distribution's standard logging and real-time logs off.

## One-time setup

In the AWS console:

1. **Certificate:** use the existing ACM certificate in `us-east-1` if it covers
   `*.kylewillett.com`; otherwise request one for `skyloom.kylewillett.com`.
2. **CloudFront Function:** CloudFront → Functions → Create function, named
   `skyloom-index-rewrite`, runtime `cloudfront-js-2.0`. Paste
   `deploy/index-rewrite.js`, save, and **Publish**.
3. **Distribution:** CloudFront → Create distribution.
   - Origin: the `kylewillett.com` S3 bucket, with **Origin access control**
     (reuse the existing OAC), and **Origin path** `/skyloom`.
   - Default cache behavior: Redirect HTTP to HTTPS. Under Function
     associations, set **Viewer request** to the CloudFront Function
     `skyloom-index-rewrite`.
   - Alternate domain name `skyloom.kylewillett.com`, with the certificate from step 1.
   - Default root object `index.html`. Standard logging off.
4. **Bucket policy:** add the new distribution's ARN to the statement that lets
   CloudFront read the bucket (the console offers the policy to copy).
5. **DNS:** in Route 53, add an `A` (and `AAAA`) **alias** record for
   `skyloom.kylewillett.com` pointing at the distribution.
6. **Deployer:** add the distribution's ARN to the shared deployer user's
   `InvalidateCloudFront` statement (see [IAM permissions](#iam-permissions)).
7. **Local config:** copy the example and set the distribution ID (the real file is gitignored):
   ```bash
   cp scripts/deploy.config.local.example scripts/deploy.config.local
   # edit scripts/deploy.config.local and set CLOUDFRONT_DISTRIBUTION_ID
   ```

The AWS CLI needs to be configured with the shared deployer's credentials
(`aws configure`).

## Deploy

```bash
npm run deploy
```

That runs [`scripts/deploy.sh`](scripts/deploy.sh), which:

1. **Builds** the site (`npm run build` → `dist/`).
2. **Syncs `assets/`** with a 1-year immutable cache. Those filenames are
   content-hashed; `--delete` prunes old bundles.
3. **Syncs the other files** with fixed names (the sound loops in `samples/`,
   `licences.json`, the icon) with a 1-hour cache, since they can change between deploys.
4. **Uploads the HTML pages** (`index.html`, `privacy/index.html`, `support/index.html`)
   with `Cache-Control: no-cache`, so new deploys are picked up immediately.
5. **Invalidates CloudFront** (`/*`).

Then check the three URLs: `/`, `/privacy` and `/support`.

## Config overrides

The script reads these from the environment or `scripts/deploy.config.local`:

| Variable | Default | Purpose |
| --- | --- | --- |
| `CLOUDFRONT_DISTRIBUTION_ID` | *(required)* | Distribution to invalidate |
| `DEPLOY_BUCKET` | `kylewillett.com` | Target bucket |
| `DEPLOY_PREFIX` | `skyloom` | Key prefix within the bucket |
| `DEPLOY_REGION` | `us-east-1` | Bucket region |

## IAM permissions

Every site in the `kylewillett.com` bucket deploys with **one shared deployer
IAM user**. Its policy is in [`deploy/iam-policy.json`](deploy/iam-policy.json)
and grants exactly what the deploy scripts call:

- `s3:ListBucket` on `kylewillett.com` (so `s3 sync` can diff)
- `s3:PutObject` / `s3:DeleteObject` on the **whole bucket** (`kylewillett.com/*`).
  This is intentional, because the same user deploys every site's prefix.
- `cloudfront:CreateInvalidation` on each site's distribution

**Adding this site:** don't create a new user. Add the new distribution's ARN
(`arn:aws:cloudfront::ACCOUNT_ID:distribution/<DIST_ID>`) to the `Resource` list
of the deployer's `InvalidateCloudFront` statement. If you skip this, the S3 sync
succeeds but the invalidation fails with AccessDenied.

If `s3 sync` ever reports a permission error, add `s3:GetObject` on
`arn:aws:s3:::kylewillett.com/*`. Some sync comparisons use it.
