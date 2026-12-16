# Jason Rae - Commercial Analytics & Applied AI Website

Source and production build checks for [jasonrae.ai](https://jasonrae.ai/).

Production domain: [jasonrae.ai](https://jasonrae.ai)
Registrar: Cloudflare Registrar

## Website structure

- The root pages, `blog/`, `portfolio/`, German service pages and research pages are published as reviewed HTML. Netlify serves clean paths and the older HTML links.
- The assistant reads public profile and project data from `assets/data/`. The public résumé PDF lives in `assets/docs/`.
- Contact requests use the website form. Keep recipient addresses out of public markup, scripts and fallback messages.
- `netlify/functions/` contains the production functions. The build plugin installs the verified ZIPs and manifest from the locked packaging tools, then independently checks the final output before publication.

## Building the reviewed website

Netlify builds `main` with Node 24 and Python 3.11 or newer. Run the same checks from the repository root before pushing.

```sh
npm ci --ignore-scripts --no-audit --no-fund
python scripts/check_public_safety.py
npm run build
npm exec --offline -- netlify build --offline --context=production
```

Only `site-dist/` is published. The files listed in `release/static-inventory.json` are the reviewed release sources, including the final HTML and browser bundles. Legacy generators can overwrite them and are excluded from this build. The root `netlify.toml` controls the build. The portable copy in `release/` also supplies the reference headers and redirect for verification.

## Making a change

1. Start from the latest production branch. Keep private records and application documents outside the public repository. Review any public profile change across the résumé page, PDF, JSON, articles and assistant responses together.
2. Review the intended files and their diffs. For each approved change, update that exact output path in the inventory using `describe` from `scripts/build_public_bundle.py` on the source bytes. Respect `sourceOverrides`. Recompute `mapSha256` with `map_sha256(files)`. Preserve exact Git bytes with the matching `.gitattributes` entry for any new file.
3. Run the checks above. A hash mismatch stops the build. Investigate it before changing the inventory. Function changes require a separate package review against `release/functions-inventory.json`.
4. Check the preview and verify canonical routes, the sitemap, contact links, both résumé filename spellings, and the assistant. After publication compare the deployed inventory with the approved change. A manual release must be reconciled with Git before another push to `main`.

## 📧 Contact

- **LinkedIn**: [jason-c-rae](https://www.linkedin.com/in/jason-c-rae/)
- **GitHub**: [JSunRae](https://github.com/JSunRae)
- **Location**: Stuttgart area, Germany

## 📄 License

MIT
