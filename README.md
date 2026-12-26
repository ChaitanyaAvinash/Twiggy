# Twiggy Genie

**Live:** https://twiggy-kohl.vercel.app (MCP server at `https://twiggy-kohl.vercel.app/mcp`)

Order food from any AI assistant. Twiggy is a small food delivery backend, a remote MCP server, and Genie, a web agent that uses the same MCP tools.

- **Commerce API** at `/api`: search, menus, carts, orders and a delivery simulator.
- **MCP server** at `/mcp`: Streamable HTTP, one bearer token per user.
- **Storefront** at `/`: restaurants, menus, a cart with checkout, and orders with live tracking.
- **Genie**, in the same app: streaming chat with a readable tool trace, sharing the same cart.

How it works and why is in [ARCHITECTURE.md](ARCHITECTURE.md).

## Run it

Needs Node 20 or later. No database to install: without `DATABASE_URL` it uses an embedded Postgres (PGlite) in `.data/`. Tables and seed data are created on first use.

```bash
npm install
cp .env.example .env    # add one of GEMINI_API_KEY, GROQ_API_KEY, OPENROUTER_API_KEY
npm run dev             # http://localhost:3000
```

The MCP server and the API work without a model key. Only the chat and the evals need one.

If a Gemini model is out of quota, overloaded or very slow, Genie moves to the next one in its list. On a free key, also set `GENIE_RPM=14` so it waits for a slot instead of failing.

## Get a test token

```bash
curl -X POST http://localhost:3000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
# {"token":"twg_..."}
```

Each call creates a new user. The token lasts 24 hours and works on `/mcp` and `/api`. For your own account, use Profile, then Create token. Set `EVAL_TOKENS=off` to disable this endpoint.

## Connect an MCP client

Cursor, or any client that supports headers:

```json
{ "mcpServers": { "twiggy": { "url": "http://localhost:3000/mcp", "headers": { "Authorization": "Bearer twg_..." } } } }
```

Claude Desktop, through the `mcp-remote` bridge:

```json
{ "mcpServers": { "twiggy": { "command": "npx", "args": ["-y", "mcp-remote", "http://localhost:3000/mcp", "--header", "Authorization:${TWIGGY_AUTH}"], "env": { "TWIGGY_AUTH": "Bearer twg_..." } } } }
```

MCP Inspector:

```bash
npx @modelcontextprotocol/inspector --cli http://localhost:3000/mcp --transport http \
  --header "Authorization: Bearer twg_..." --method tools/list
```

| Tool | Main input | Notes |
| --- | --- | --- |
| `search_restaurants` | query, cuisine, price, ETA, spice, rating | Only shows dishes that are safe for the user, and says what it left out |
| `get_menu` | `restaurant_id` | Marks each dish as allowed or blocked, with reasons |
| `add_to_cart` | `dish_id`, `quantity`, `mode` | `set` changes a quantity, and `set` 0 removes |
| `view_cart` | | |
| `preview_order` | `max_total` | Returns `confirmation_id` |
| `place_order` | `confirmation_id` | Needs a second id above ₹2,000 or the user's budget |
| `track_order` | `order_id` | Defaults to the latest order |
| `cancel_order` | `order_id` | Until the kitchen starts |

Refusals are tool errors with a stable `error.code`, such as `blocked_for_safety` or `second_confirmation_required`.

## Tests and evals

```bash
npm test                    # rules, the MCP contract and attacks, and the agent with a scripted model
npm run eval -- --write     # all 40 intents with the real model, against a running app
```

The eval creates a fresh user per intent, talks to the real chat endpoint and plays the user's side of the conversation. It judges the resulting cart and order against the raw dataset files, not the app's own guardrail code. Lower `--concurrency` if your model key has a tight rate limit.

### Results

<!-- eval:start -->
Model `google/gemini-3.5-flash-lite`, 2026-12-26, 40 intents, 852 s in total.

| Metric | Result |
| --- | --- |
| Task success | 40/40 (100%) |
| Tasks lost to provider errors, counted as failed | 0 |
| Constraint violations | 0 |
| Average tool calls per task | 3.1 |
| Latency per reply, median and p95, without rate-limit waiting | 4.8 s, 10.1 s |
| Average cost per task | $0.0059 |
| Average tokens per task | 18527 |

No failures.
<!-- eval:end -->

### What the evals changed

The first full run scored 33/40 with one constraint violation. Its conversations are in `evals/run-1.json`. What went wrong, and the fix:

- **Ordered over the limit** (#34): the user said "under 150", nothing fitted, and Genie ordered a ₹272 dish. Genie's code now reads the stated limit and applies it to every cart change and preview until the user agrees to a higher amount.
- **Substituted without asking** (#15): with no chicken biryani in Delhi, Genie put another dish in the cart first. That is now blocked in code until the user replies.
- **Invented dishes** (#4, #32, #39): Genie suggested pizza and momos, which Twiggy does not sell. It now gets the list of dishes this user can order.
- **Judge errors** (#16, #23): the check for invented dishes misread ordinary words. It was corrected, and then also found the pizza problem in #11 and #18.

The fixes were made after looking at these same 40 intents, which contain many repeats, so expect a lower score on new requests. Answers also vary a little from run to run.

## Deploy

Works on Vercel with any Postgres. Set `DATABASE_URL`, one model key, and `APP_URL` (the public address, which Genie uses to reach `/mcp`).

`vercel.json` runs the app in Dublin (`dub1`), next to the database in `eu-west-1`. Keep the two together: placing an order takes over ten queries, so distance between them adds up. On Supabase, use the transaction pooler connection string. The connection is encrypted; set `DATABASE_CA` to Supabase's CA certificate to verify the server too. Tables have row security on, so Supabase's public API cannot read them.

To run the tests against a real Postgres, set `TEST_DATABASE_URL`. They create users there, so do not use a live database.

## Known limits

- Addresses are not geocoded. Unless `lat` and `lng` are sent to the API, delivery time is measured from the city centre.
- `is_open` decides whether a restaurant takes orders. `open_hours` is shown but not enforced.
- Prices include everything. There are no delivery fees or taxes.
- The dataset has no biryani in Bengaluru, Delhi or Pune, no soy-free Chinese food, and no "Spice House 7". Genie should say so and suggest something else.
