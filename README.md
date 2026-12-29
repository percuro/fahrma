# fahrma

> **fahrma** (FAR-mah): Austrian for "let's drive".

Shared cars run on trust. fahrma is a small, self-hosted cost tracker for cars shared by family, neighbours or friends. Log a trip in seconds on your phone, add the fuel receipt, and see who owes whom – to the cent, and traceable down to every single trip. No rental platform, no commission, no spreadsheet at the end of the month.

> Status: **1.0.0-rc.1**, the last trial before 1.0.0, in the author's household. Everything on this page works and is tested. What other apps build on, the settings, the export and the data volume stay compatible until 2.0; see [Stability](docs/api.md#stability). Ready to self-host for your family or club; see [hosting for others](docs/hosting-for-others.md) if you run it for people you do not know.

## Features

- **Trips in seconds:** start km is prefilled with the car's last reading. Start a trip now and finish it later, or enter it afterwards. Share a trip equally or by weights (2:1), and record money from passengers outside the group.
- **Fuel, charging and other costs:** fuel receipts with litres, charging with kWh, price per unit, and a photo of the receipt straight from the phone camera; insurance, tax, service, tyres, parking, toll and more, split by km, equally, to one person or like a specific trip.
- **Fair rate per km** per car and period, calculated from the actual fuel costs. Fuel without driven km carries over to the next period.
- **Works in the underground car park:** without a connection, entries are kept on the phone as drafts and sent automatically later – never twice. The app also starts offline.
- **Reservation calendar:** see who has which car when, reserve it for yourself or someone else; clashes are refused with the name of whoever has it.
- **Reminders on the phone** by Web Push: before your reservation, when someone books for you, when a trip is still running, on a new settlement, when the car needs something. No app store, no account with Google or Apple, nothing to configure.
- **Statistics per car:** km per month, consumption full to full, cost per 100 km, price per litre or kWh, costs by category and who drove how much.
- **Settlements** freeze a period and end in sentences: who pays whom how much, with at most n−1 transfers. Whoever pays sees the other person's IBAN or PayPal link and a GiroCode, if they entered one, and ticks it off. Only the latest settlement can be undone.
- **What the car needs next:** inspection, service, tyres, insurance, by day or by kilometres, with a reminder in time.
- **Checks instead of surprises:** overlapping odometer readings are rejected, gaps are shown and must be confirmed, running trips block settling.
- **Groups with roles:** every person has their own login; admins add cars and invite others with one link for the group's chat, or one for a single person. People who do not want an account can be added by name; the others record for them, and they can take over their place later. Audit log of every change, CSV and complete JSON export.
- **Move freely:** export a group as JSON and import it on another instance – self-hosted to hosted and back – with every entry and settlement intact.
- **Login through your own provider** (optional): Authelia, Authentik, Pocket ID, Keycloak or any other OpenID Connect provider, next to passwords or instead of them – for invitations, registration, the first setup and linking an existing account. See [docs/oidc.md](docs/oidc.md).
- **Optional e-mail:** forgot password, confirmed addresses, invitations by mail, registration with address confirmation. Without it, everything works with links.
- **Your data stays yours:** change your password, see and log out your devices, download everything about you, or delete your account – your trips stay anonymously, so the others' balances keep adding up. Operators can have unused accounts deleted after a warning.
- **Instance administration:** accounts, roles, invitation and password-reset links and a security log of logins and account changes – without seeing anybody's trips. Everyone sees their own account's security events. Optional open registration, operator links (imprint, privacy, terms) and limits for hosting it for others.
- **Plans per group** for hosting it for others: a free and a paid plan, say, each with its own limits; members see theirs on the group page. fahrma handles no money – you set plans by hand or let your own billing service do it through the [operator API](docs/operator-api.md). A plan that ends never locks anyone out.
- **Keys for other apps:** a household's start page such as vorzimma or Home Assistant can read who has the car today and tomorrow, running trips and the person's own balance, with a key that can do nothing else. See [docs/api.md](docs/api.md).
- **German and English**, currency and time zone per group.
- **Installable web app** for iPhone, Android and desktop, light and dark.
- **Small footprint:** one container, one SQLite file, no external services (a mail server only if you want e-mail; push goes through the browsers' own services).

How exactly it calculates: [docs/calculation.md](docs/calculation.md).

## Quick start

```bash
mkdir fahrma && cd fahrma
curl -fsSLO https://raw.githubusercontent.com/percuro/fahrma/main/compose.yaml
echo "PUBLIC_URL=https://cars.example.org" > .env
docker compose up -d && docker compose logs app   # shows the one-time setup token
```

Then point a TLS reverse proxy at `127.0.0.1:8000` and open `https://cars.example.org/setup`. Details: [docs/self-hosting.md](docs/self-hosting.md).

## Documentation

- [Self-hosting](docs/self-hosting.md): install, reverse proxy (Caddy, Traefik, Nginx Proxy Manager), updates, backup and restore
- [Configuration](docs/configuration.md): all environment variables
- [Login through your own provider](docs/oidc.md): OpenID Connect with Authelia, Authentik, Pocket ID and others
- [Hosting for others](docs/hosting-for-others.md): checklist when strangers use your instance, plans per group
- [Keys for other apps](docs/api.md): what another app can read, and how
- [Operator API](docs/operator-api.md): setting plans from your own billing service
- [How it calculates](docs/calculation.md): rates, splits, rounding, transfers, with an example
- [Development](docs/development.md): running and testing from source
- [Design notes](docs/design.md): why it works the way it does
- [Design language](docs/design-language.md): the look, and the rules behind it
- [Accessibility](docs/accessibility.md): what is built in, how it is checked, how to report a problem

## Roadmap

- ~~**0.11** login via OpenID Connect~~ ✓
- ~~**0.12** beta hardening: security log, tested updates, signed images, accessibility~~ ✓
- ~~**0.13** opened from other apps, logged in~~ ✓
- ~~**0.14** keys for other apps~~ ✓
- **1.0** stable API, settings and export; the group's link, dates for each car, a settlement in sentences
- **later** fuel prices, and what a group misses once it has lived with this

## Sibling projects

[pomale](https://github.com/percuro/pomale), a habit tracker, and [kochma](https://github.com/percuro/kochma), recipes, meal plan, shopping and pantry, are by the same author: hosted the same way, under the same license, and built with the same [design language](docs/design-language.md) in a different character. With [vorzimma](https://github.com/percuro/vorzimma), a start page for the household, the everyday things of all of them are done in one place: [how to set up the suite](https://github.com/percuro/vorzimma/blob/main/docs/suite.md).

## License

Source-available under the [PolyForm Noncommercial License 1.0.0](LICENSE) with an [addendum](LICENSE-ADDENDUM.md):

- **Free** for personal use and for non-profit organisations, including clubs and associations, also when they host it for their members.
- **Commercial use requires a license**: for example offering it as a paid hosted service or using it inside a company. See [COMMERCIAL.md](COMMERCIAL.md).

Contributions are welcome under the [Contributor License Agreement](CLA.md); see [CONTRIBUTING.md](CONTRIBUTING.md).
