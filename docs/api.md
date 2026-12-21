# Keys for other apps

Other apps can read a group's day with a key: a start page for the household such as vorzimma, Home Assistant or a shortcut shows who has the car today and tomorrow, whether a trip is still running, and where the person stands. A key can do nothing else. It cannot log in, record trips or fuel, reserve, see other members' money, the group's settings or the account, or create other keys.

For tools of whoever hosts an instance there is a separate [operator API](operator-api.md); it has nothing to do with these keys.

## Creating a key

In the profile, under **Keys for other apps**: give it a name ("Start page"), choose the group and how long it is valid (30, 90 or 365 days, or until revoked). The key is shown once; copy it into the other app. The server keeps only a hash of it.

| May | Allows |
|---|---|
| read | `GET /api/v1/groups/{id}/today` |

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

## Stability

`GET /health` and `GET …/today` are stable: fields are only added, never removed or changed, and a test compares them with the release that introduced them on every change. Everything else under `/api/v1` serves the web app and may change in any release; a key cannot reach it anyway.

## Errors

Errors come as `{"detail": {"code": "…", "params": {…}, "message": "…"}}`.

| Status | Code | Meaning |
|---|---|---|
| 401 | `token_invalid` | Unknown, revoked or expired key, or the account is deactivated |
| 403 | `token_not_allowed` | A key cannot use this address |
| 403 | `token_missing_scope` | The key may not do this (`params.scope`) |
| 403 | `token_other_group` | The key is for another group |
| 404 | `group_not_found` | The person is not (any more) in this group |
| 422 | `date_out_of_range` | `date` is neither today nor tomorrow (`params.today`) |
| 429 | `too_many_attempts` | Too many wrong keys from this address; wait a quarter of an hour |
