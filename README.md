# Website

Personal site for David Mai, built with Jekyll and served by GitHub Pages at
https://bydavemai.com (custom domain set by the `CNAME` file; DNS is on
Cloudflare). Pushing to `master` rebuilds the site.

## Layout

- `index.html` – home page (`_layouts/default.html`: intro photo, about, footer)
- `creations/`, `shop/` – subpages (`_layouts/subpage.html`)
- `_includes/` – shared pieces: nav, footer and social links, `<head>`, styles
- `_includes/css/grayscale.css` – all site styles (Bootstrap 3 is bundled alongside)
- `js/grayscale.js` – navbar scroll state, smooth scroll, typewriter tagline
- `_config.yml` – site title, email, URL, and footer social links

## Adding a shop product

1. Copy `_products/sesame-sticker.md` to `_products/<name>.md`; the filename
   becomes the URL (`/shop/<name>/`).
2. Put the photo in `img/shop/` (resize to ~1200px wide first) and set `image`.
   Any shape works: the site always shows shop photos as squares, cropped from
   the center. If the crop cuts off the subject, add e.g.
   `image_position: center 30%` (horizontal, then vertical) to shift it.
3. Fill in `title`, `price`, `order`, and the description below the front matter.
4. Leave `buy_url` blank to show "Coming soon", set it to a checkout link to
   show "Buy", or set `sold_out: true`. Purchase logic lives in
   `_includes/buy-button.html`.
5. Add `published: false` to hide an item without deleting it.

## Hidden Thoughts view

Every Nth click on the nav's "Thoughts" link (`thoughts.every` in `_config.yml`)
shows a hidden Thoughts view instead of opening Substack. Edit the greeting and
hot takes in `_data/thoughts.yml`.

Visitor hot takes are stored by a Cloudflare Worker + D1 database in
`hot-takes-worker/` (served at https://api.bydavemai.com). New submissions wait
for approval. Each one emails david@bydavemai.com a private review link with
Approve/Delete buttons (signed with the `REVIEW_SECRET` Worker secret, set via
`npx wrangler secret put REVIEW_SECRET`). The email also has step-by-step
Cloudflare dashboard instructions as a fallback. From a machine logged in with
`npx wrangler login`, you can also run:

    cd hot-takes-worker
    ./review.sh              # list pending submissions
    ./review.sh approve 12   # publish #12
    ./review.sh reject 12    # delete #12
    ./review.sh approved     # list published

Redeploy the Worker after editing it with `npx wrangler deploy`.
