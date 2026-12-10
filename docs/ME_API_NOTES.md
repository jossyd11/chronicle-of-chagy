# Magic Eden API notes (W0)

Recorded on **2026-12-10** by calling the live mainnet API (`https://api-mainnet.magiceden.dev/v2`) from the build
sandbox, with no API key, using the public sample collection `okay_bears` (not ours) and a public wallet found through
the API itself. Nothing here is invented: where a field was not seen, it is not listed. Re-record when the API changes
(`scripts/` has no recorder yet; the calls are the `curl` lines below).

## Limits and headers

| Item | What was seen |
|---|---|
| Rate-limit headers on every response | `x-ratelimit-limit: 180`, `x-ratelimit-remaining`, `x-ratelimit-reset` (a Unix time in seconds). The rest of the headers are Cloudflare's. |
| Documented default | 120 requests a minute (2 a second) per IP ([Solana API Keys](https://docs.magiceden.io/reference/solana-api-keys)). The header said 180 on the day; the code plans for the lower, documented number. |
| `Retry-After` | Not seen (no 429 was triggered; it would be abusive to try). The client honours it if present and falls back to `x-ratelimit-reset`. |
| Auth | None needed for the three calls below. An API key (Bearer) is for the gated instruction endpoints and higher limits. |

## Endpoints used

All three returned HTTP 200 with `content-type: application/json; charset=utf-8`.

### `GET /collections/{symbol}/activities?offset=0&limit=100`

A JSON array, newest first. Every row has `signature`, `type`, `source`, `collection`, `collectionSymbol`, `slot`,
`blockTime` (Unix seconds), `buyerReferral`, `sellerReferral`, `price`. The other fields depend on `type`. In 100 rows
the types and their extra fields were:

| `type` | seen in 100 rows | extra fields |
|---|---|---|
| `bid` | 43 | `buyer`, `priceInfo`, `tokenMint`, `image` |
| `poolUpdate` | 53 | `seller`, `priceInfo` |
| `list` | 2 | `tokenMint`, `seller`, `priceInfo`, `image` |
| `delist` | 1 | `tokenMint`, `seller`, `image` (no `priceInfo`) |
| `buyNow` | 1 | `tokenMint`, `buyer`, `seller`, `priceInfo`, `image` |

`price` is a number **in SOL** (for example `2.7301`). `priceInfo.solPrice` carries the raw amount as a string in lamports
(`"2730100000000000000"`, which is not 1e9 per SOL for that sample; do not use it). Most of the feed is market-maker noise
(`bid`, `poolUpdate`), so the Legion Wall keeps `buyNow` (shown as SOLD), `list` and `delist` only. The page-size cap
is documented as 1000; the code asks for 100.

### `GET /collections/{symbol}/stats`

```json
{"symbol":"okay_bears","floorPrice":3750000000,"listedCount":505,"avgPrice24hr":5873913342.533333,"volume7d":331245987607}
```

`floorPrice`, `avgPrice24hr` and `volume7d` are **lamports** (3,750,000,000 = 3.75 SOL), unlike the activity price.
**An unknown symbol is not an error:** it returns HTTP 200 with `{"symbol":"...","listedCount":0}` and no price fields, so a
mistyped `ME_COLLECTION_SYMBOL` looks like an empty collection, not a failure. Check the symbol by hand before launch.

### `GET /wallets/{wallet}/tokens?offset=0&limit=100&listStatus=both&collection_symbol={symbol}`

An array of tokens (empty `[]` for a wallet that holds none). Each token had `mintAddress`, `owner`, `supply`,
`collection`, `collectionName`, `name`, `updateAuthority`, `primarySaleHappened`, `sellerFeeBasisPoints`, `image`,
`externalUrl`, `attributes[]` (`trait_type`, `value`), `price`, `listStatus` (`"listed"` seen), `tokenAddress`, `priceInfo`.
The `collection_symbol` filter worked (without it the same wallet returned 50 tokens from several collections).
`listStatus=both` is used so a Relic that is listed for sale still counts as held (a listing here is escrowless: `owner` stayed
the wallet).

`GET /tokens/{mint}` gives the same fields for one token, with `owner`; it was used only to find a wallet that holds a token.

## Terms

- The Solana API overview asks users of the free API to **attribute Magic Eden** on the site or in the app and to
  **link to the Magic Eden marketplace** from the NFTs shown ([Solana API Overview](https://docs.magiceden.io/reference/solana-overview)).
  The Legion Wall does both: a "Data from Magic Eden" link under the feed.
- The API Terms of Service are at <https://magiceden.us/legal-policies/api-terms> (they include arbitration terms). **Not read in
  full or assessed by me; this needs your reading, and legal advice if you plan a mainnet launch.**
- An API key comes from Magic Eden's request form; none was requested or used here.

## Still to do by hand (W0, human part)

1. Read the API Terms (above) and decide whether the free tier is enough.
2. Request an API key if you want higher limits or the instruction endpoints; it goes only in the `ME_API_KEY` server setting.
3. The Relic collection symbol is `YAWAZ` (chosen 2026-12-10), unverified: the API returns the same empty answer for it as for any unknown symbol. Confirm the exact spelling on the Magic Eden marketplace page once the collection is listed. Until then, test with a public collection only, never ship the sample.

## Recording again

```
B=https://api-mainnet.magiceden.dev/v2
curl -sS -D - "$B/collections/<symbol>/activities?offset=0&limit=3"
curl -sS -D - "$B/collections/<symbol>/stats"
curl -sS -D - "$B/wallets/<public wallet>/tokens?offset=0&limit=2&listStatus=both&collection_symbol=<symbol>"
```
