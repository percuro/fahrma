# Keys for other apps

Other apps can read a group's day with a key: a start page for the household such as vorzimma, Home Assistant or a shortcut shows who has the car today and tomorrow, whether a trip is still running, and where the person stands. A key made by hand can do nothing else. vorzimma can also be [connected](#connecting-vorzimma) and then reserves the cars and records trips as well. No key can log in, enter fuel or expenses, see other members' money, the group's settings or the account, or create other keys.

For tools of whoever hosts an instance there is a separate [operator API](operator-api.md); it has nothing to do with these keys.

## Creating a key

In the profile, under **Keys for other apps**: give it a name ("Start page"), choose the group and how long it is valid (30, 90 or 365 days, or until revoked). The key is shown once; copy it into the other app. The server keeps only a hash of it.

| May | Allows |
|---|---|
| read | `GET /api/v1/groups/{id}/today`, `GET /api/v1/groups/{id}/days` |
| drive | `GET …/drive`, `GET` and `POST …/reservations`, `PUT` and `DELETE …/reservations/{reservation}`, `POST …/trips`, `POST …/trips/{trip}/finish`; only by [connecting](#connecting-vorzimma), from 0.20.0 |
| invite | `POST /api/v1/connect/invitations`; only by [connecting](#inviting-somebody-from-there), from 1.0.0 |

A key belongs to its person and one group, and it answers for that person: `mine` and `balance` are theirs. When the person leaves the group, is deactivated or deletes the account, the key stops working. Revoking it in the profile takes effect at once. The profile lists when each key was used last; creating and revoking appear in the person's security log, and a wrong key appears among the failed attempts of the instance.

Each person can have up to 20 keys.

## Using a key

Send it as a bearer token, without a cookie:

```sh
curl -H "Authorization: Bearer ak_…" https://car.example.org/api/v1/groups/1/today
```

The group's number is in the address of the app (`/g/1/…`).

`GET …/today` answers for today in the group's time zone, or with `?date=` for tomorrow; any other day is refused.

```json
{
  "date": "2026-12-01",
  "reservations": [
    { "id": 31, "car": "Golf", "starts_at": "2026-12-01T14:00:00", "ends_at": "2026-12-01T18:00:00", "name": "Anna", "mine": false },
    { "id": 32, "car": "Golf", "starts_at": "2026-12-02T07:30:00", "ends_at": "2026-12-02T09:00:00", "name": "Ben", "mine": true }
  ],
  "open_trips": [{ "id": 512, "car": "Golf", "date": "2026-12-01", "start_km": 48210, "name": "Anna", "mine": false }],
  "balance": { "cents": -2350, "currency": "EUR" }
}
```

- `reservations`: from the asked day to the end of tomorrow, the earliest first, at most 10. Times are the wall-clock times of the group's time zone.
- `open_trips`: trips with a start but no end km yet, at most 10; `name` is who recorded it.
- `id` (from 0.16.0): the number of the entry, for a link to its page in the app: `/g/<group>/reservation/<id>` and `/g/<group>/trip/<id>`.
- `balance`: the person's own balance of everything not settled yet, as in the app's preview of the next settlement: above 0 they get money back, below 0 they pay. Never another member's. `null` when the calculation cannot be done right now (the app says why).

### Several days at once

From 0.17.0, `GET …/days?from=2026-12-07&to=2026-12-13` answers for a week or a month. `from` and `to` are both included, at most 62 days at once, past days too; without them it is this week, Monday to Sunday, and with `from` alone the seven days from it. `today` is the group's today.

```json
{
  "today": "2026-12-09", "start": "2026-12-07", "end": "2026-12-13",
  "reservations": [
    { "id": 31, "car": "Golf", "starts_at": "2026-12-09T14:00:00", "ends_at": "2026-12-09T18:00:00", "name": "Anna", "mine": false }
  ],
  "trips": 3
}
```

- `reservations`: every reservation that touches one of the days, the earliest first; the fields are those of `…/today`.
- `trips`: how many trips were recorded in these days, running ones included. There is no money in this answer, not even the person's own.

A key created before this release can read it as well.

## Connecting vorzimma

From 0.20.0. With `VORZIMMA_URL` set, vorzimma can ask for its key itself instead of having one copied over. The person starts in vorzimma, fahrma opens, says in words what vorzimma may do, and asks which group; one tap later both are connected. The key is an ordinary one: listed in the profile under the host of `VORZIMMA_URL`, bound to the person and the group, revoked there or in vorzimma.

How it works, for the curious and for other start pages:

1. The start page opens `/connect#state=…&code_challenge=…&scopes=read,drive` in the browser: `state` is random (16 to 128 characters of `A–Z a–z 0–9 _ -`), `code_challenge` the base64url SHA-256 of a secret it keeps (as in PKCE, `S256`). Both are in the fragment, so no server and no log sees them. With `?via=provider` before the `#`, someone logged out goes straight to the login provider.
2. The person agrees. The browser goes to `VORZIMMA_URL/connected#code=…&state=…`, or with `#error=declined&state=…`. The address is the configured one, never one from the request.
3. The start page's server collects the key, once and within two minutes:

```sh
curl -X POST https://car.example.org/api/v1/connect/token -H "Content-Type: application/json" \
  -d '{"code": "…", "code_verifier": "…"}'
# 201 {"token": "ak_…", "scopes": ["read", "drive"], "group_id": 1, "group_name": "Our car", "account": "Alex"}
```

A wrong secret uses the code up. Scopes this version does not know are left out, so an older fahrma can be connected with a newer start page. `DELETE /api/v1/connect/token` with the key itself revokes it: that is how a start page ends the connection from its side.

### Inviting somebody from there

From 1.0.0. An admin of a group can let the start page bring others into it: then one invitation, made there, is enough for all the apps of the household.

1. The start page also asks for `invite`. fahrma says so in words, and only to an admin of the group chosen; for everybody else the scope is left out of the answer. A key made by hand never has it.
2. When the invited person gets to fahrma, the start page's server fetches a one-time link for them with the admin's key. It leads into the group of the key, as a member, and is valid for half an hour:

```sh
curl -X POST https://car.example.org/api/v1/connect/invitations -H "Authorization: Bearer ak_…"
# 201 {"token": "…", "expires_at": "2026-12-29T10:30:00"}
```

   If they need another one (the half hour is over, or they broke off), send the earlier link along: `{"instead_of": "<token>"}`. That one stops working, so nobody ever holds two. If somebody already came in with it, there is no other one: the answer is 409 `invite_used`, and they come to `/connect` without a link and log in.

3. It opens `/connect` for them as above, with `&invite=<token>` and, if it likes, `&name=…&username=…` as suggestions. fahrma shows one page: which group, what the start page may do, and one button that makes the account (with the login provider or a password), joins and connects. Somebody with an account joins with that one.

At most 20 links a day for each key. It stops working as soon as the owner of the key is no admin of the group any more, or the key is revoked; what it made stands in the security log.

## Stability

From 1.0 on, fahrma follows [Semantic Versioning](https://semver.org/) for everything you can build on. **Stable until 2.0** are:

- **What other apps read with a key:** `GET /api/v1/groups/{id}/today`, `…/days` and `…/drive`, how [vorzimma is connected](#connecting-vorzimma) and lets others in (`POST` and `DELETE /api/v1/connect/token`, `POST /api/v1/connect/invitations`), and `GET /api/health`. They are marked `x-stability: stable` in the API description.
- **The error format and the codes** [below](#errors).
- **The settings** in [configuration](configuration.md): names, meaning and defaults.
- **The exports:** the JSON documents name their format, `fahrma-group/1` for a group and `fahrma-account/1` for your own data, and only get new fields; the CSV table keeps its columns in their order.
- **The data volume:** every 1.x starts on the data of an earlier one, also of a 0.x, and migrates it.

Within 1.x nothing of this is removed or renamed, no request field becomes required, no limit becomes stricter and no field that always had a value becomes null. What may be added: operations, optional request fields, response fields, error codes and values of an enum (another category, for example). So **ignore fields and values you do not know** instead of failing on them. A test in every build compares the stable API with the one of 1.0.0.

**Internal** are all other operations under `/api/v1`, also the [operator API](operator-api.md). They may change in any release. A key cannot reach them, except for what **drive** lets vorzimma do beyond reading: the `reservations` and `trips` of the group are the same operations the web app uses, so they may change too; vorzimma keeps up with them. With a key, `POST …/trips` only begins a trip: with an `end_km` or with payments from passengers (`external`) it answers 403 `token_not_allowed`.

**Not part of the promise** are the texts for people (`message`).

## Errors

Errors come as `{"detail": {"code": "…", "params": {…}, "message": "…"}}`.

| Status | Code | Meaning |
|---|---|---|
| 400 | `connect_code_invalid` | Wrong, used or expired code, or the wrong secret for it: start again |
| 401 | `token_invalid` | Unknown, revoked or expired key, or the account is deactivated |
| 403 | `token_not_allowed` | A key cannot use this address |
| 403 | `token_missing_scope` | The key may not do this (`params.scope`) |
| 403 | `token_other_group` | The key is for another group |
| 403 | `admin_only` | Only an admin of the group can invite: the owner of the key is none (any more) |
| 404 | `connect_off` | `VORZIMMA_URL` is not set |
| 404 | `group_not_found` | The person is not (any more) in this group |
| 422 | `connect_nothing_known` | None of the scopes asked for exists here |
| 422 | `date_out_of_range` | `date` is neither today nor tomorrow (`params.today`) |
| 422 | `invalid_range` | `to` is before `from` |
| 422 | `range_too_long` | More than 62 days at once |
| 429 | `too_many_attempts` | Too many wrong keys from this address (valid ones go on); wait a quarter of an hour. With `POST /connect/invitations`: 20 links in a day |
