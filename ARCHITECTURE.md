# Architecture

```
 Claude Desktop, Cursor ──┐
                          ├── /mcp ── MCP server ──┐
 Browser ── Genie agent ──┘                        ├── commerce core ── Postgres
    └────── /api (cart, orders, SSE) ──────────────┘
```

One Next.js app with three layers. All rules live in the commerce core, so the MCP server, the REST API and Genie cannot disagree about them.

| Path | Role |
| --- | --- |
| `src/lib/commerce` | Search, ETA, guardrails, cart, confirmations, orders, auth |
| `src/lib/mcp` | Tool schemas and the stateless HTTP handler |
| `src/lib/genie` | Agent, prompt, and the consent and ask-or-act checks |
| `src/lib/db` | SQL schema, seed, and one adapter for `pg` and PGlite |
| `scripts/eval.ts` | End-to-end evals with an independent judge |

## Why the confirmation id lives in code

A prompt can ask a model to wait for a yes. It cannot make it. So an order can only be created from a `confirmations` row that:

- was issued by `preview_order` to this user
- matches a hash of the exact dishes, quantities, prices and address
- is under 10 minutes old and has never been used

`place_order` checks this, runs every guardrail again and inserts the order in one transaction that holds the cart lock. Two simultaneous calls create one order.

Above ₹2,000 or the user's budget, the first `place_order` uses up the id, places nothing, and returns a second one.

An MCP server cannot see whether a person really said yes; that part depends on the client. Genie closes the gap: its `place_order` is blocked unless the user's latest message is a plain yes and the id was in the reply just before it. "Yes, but make it two" does not count.

## Guardrails

- **Diet and allergens:** checked when adding, previewing and placing. Allergens mentioned in chat stick to the cart, and can only add to the profile. Dish names are checked too, in case a label is missing.
- **Injected text:** the stored restaurant description is never returned. Tools send a line built from structured fields instead, so there is no filter to get around.
- **Delivery address:** no tool accepts one. It always comes from the profile.
- **Isolation:** the MCP server is created per request for one authenticated user, and no tool takes a user id.

## Ask or act

Genie acts whenever there is something to search with: a dish, cuisine, taste, price or time. `mustClarify` catches two openers in code, a vague one ("something nice") and one that refers to nothing ("make it two" with an empty cart). For those turns the model gets no tools, so all it can do is ask. Other cases are left to the model.

## Order simulator

Status is calculated from the time since the order was placed, and saved when someone looks. There is no worker to run or crash, and every serverless instance gives the same answer. The tracking card receives changes over SSE.

## Delivery time

Preparation time plus travel: straight-line distance × 1.3, at 25 km/h. A cart uses its slowest dish.

## Auth

Passwords use scrypt. Session and MCP tokens are random, stored only as SHA-256 hashes, and expire. Genie gets its own token for each reply and revokes it afterwards. Rate limits are kept in Postgres so they hold across instances.

## Model fallback

`src/lib/genie/model.ts` tries models in order. One that answers 429 or 503, or has not started to answer in 8 seconds, is left alone for a minute, or an hour if its daily quota is gone, and the next takes over mid-conversation. Other errors are not hidden. The guardrails do not depend on which model is running.
