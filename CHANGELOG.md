# Changelog

## 0.1.0

First release.

- `check` and `checkSync`, `createGuard` with three presets (`relaxed`, `balanced`, `strict`) and per-rule switches.
- Rules: `syntax`, `disposableDomain`, `tempGmailPool`, `mailServer`, `dotTrick`, `googlemailAlias`, `plusTag`, `inboxTaken`, `phoneReuse`, plus `allow` and `deny` lists.
- `normalizeEmail` and `normalizePhone` for one-inbox-one-account and per-phone limits.
- Data: about 152,000 public disposable domains, 38 extra domains, 53 temp-mail servers, 23 temp-mail server IPs, 213 temporary-Gmail inboxes.
