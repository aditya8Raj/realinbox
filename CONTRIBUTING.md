# Contributing

Thanks for helping keep fake accounts out.

## Adding entries

Every list is a plain text file in `data/`, one entry per line. Use the add script, which checks each entry and keeps the files sorted:

```sh
node scripts/add.mjs domains throwaway.example          # data/extra-domains.txt
node scripts/add.mjs hosts mx.throwaway.example         # data/mail-hosts.txt
node scripts/add.mjs ips 203.0.113.7                    # data/mail-ips.txt
pbpaste | node scripts/add.mjs inboxes                  # data/temp-gmail-inboxes.txt (full Gmail addresses are fine)
npm test
```

Please add to `extra-domains.txt`, not `disposable-domains.txt`. The second file is replaced by the weekly refresh.

What belongs where:
- **Domains:** a domain that hands out throwaway inboxes. Subdomains match automatically.
- **Mail hosts:** an MX server that only receives mail for throwaway inboxes, so every domain pointed at it is caught. Never add a shared provider (Google, Microsoft, Zoho, Cloudflare Email Routing and the like). That would block real people.
- **Mail IPs:** the same, by IP address, for servers named after each domain (`mail.<domain>`).
- **Temp-Gmail inboxes:** Gmail addresses you got from a "temporary Gmail" site. The script strips dots and `+tags`, so every spelling of the inbox is caught.

In the pull request, say how you know an entry is throwaway: the site that gave it out, or the abuse you saw. Leave out other people's personal details.

## Reporting a real person who got blocked

Open an issue with the domain (and the rule from `reasons`). If the domain belongs to a real provider or organisation, it goes into `data/never-block.txt` or out of the list that caught it.

## Checks

`npm test` builds the package and runs every test. The build refuses to finish if a block list contains a provider from `never-block.txt`. A bad line in any data file stops it too.

## Data sources

`data/disposable-domains.txt` is fetched by `scripts/update-upstream.mjs` from https://github.com/aditya8Raj/disposable-email. Set `UPSTREAM_URLS` to use other sources. The other lists are collected by hand from real abuse.

## Releasing (maintainers)

```sh
npm version patch      # or minor / major
git push --follow-tags
npm publish --access public
```

The weekly `update-data` workflow does this by itself when the public list changes.
