# Supplier Qualification — Amazon Bedrock as the AI provider

> Last verified against code: 2026-12-30

## Purpose
The six agents that use AI can run on Amazon Bedrock instead of Google Gemini. One setting switches all of them. The agents, their limits, their evidence checks and the human review steps are the same with both.

## How it works
1. `gemini.py` is still the one shared door to AI. With `AI_PROVIDER=bedrock` it hands out `core/bedrock.py:Client` instead of the Gemini client.
2. The client sends one Converse request and forces one tool call, so the answer is JSON in the shape the agent asked for. Shared parts of a schema (`$ref`) are written out in full first.
3. Sign-in uses the normal AWS chain. On the server that is the EC2 role. There is no AI key to store.
4. There are no retries, because a retry could be charged twice.
5. An answer that was cut off is refused. Its tokens are still recorded, because they were paid for.

## Settings (`.env` or environment)
| Name | Meaning |
|---|---|
| `AI_PROVIDER` | `gemini` (default) or `bedrock` |
| `BEDROCK_PAID_USE_CONFIRMED` | Must be `true`. Bedrock has no free tier, so it stays off without this |
| `BEDROCK_MODEL` | Default `global.amazon.nova-2-lite-v1:0`. Only models with a price in `core/bedrock.py:PRICING` are allowed |
| `BEDROCK_REGION` | Default `ap-southeast-2` |
| `CATALOG_BEDROCK_ENABLED` | Must be `true` to let catalog intake use it |

Each agent also keeps its own switch: `BUYER_DISCOVERY_AI_AUTHORIZED`, `BUYER_INTENT_AI_AUTHORIZED`, `BUYER_MATCH_AI_AUTHORIZED`, `QUALIFICATION_ADDITIONAL_AI_ENABLED`, and `ai_enabled` in the stock settings. Supplier qualification has no extra switch: it uses AI as soon as a provider is configured. `CARDBOARD_DISABLE_PROVIDERS=1` turns Bedrock off too.

## Rules and edge cases
- **Pause:** a 429 from Bedrock pauses AI in all agents, as with Gemini, until `GEMINI_QUOTA_REVIEWED_AT` is set to a later time. Each provider has its own pause.
- **Where data goes:** a `global.` model may process text in any AWS region. An `au.` model stays in Australia. Nova 2 Lite is only offered as `global.` from Sydney.
- **Claude:** someone must accept its agreement in the AWS account first. Our code has not been tested with Claude yet.

## Making Nova's answers pass the checks
The checks did not get weaker. Each quote must still be in the real source, and each value inside its quote. Nova needed clearer instructions, which also go to Gemini.

| What Nova did | What we changed |
|---|---|
| Added its own words to a "fact" | Told it to copy a piece of the quote |
| Repeated a whole page as each quote, ran out of output and lost the answer | Asked for short quotes, also in the description of the `quote` field |
| Used a field name as the evidence source | The schema offers only the real source identity |
| Chose an intent category the rules cannot find | The schema offers only the categories the rules find in that record |
| Dropped commas from numbers (`5,000` became `5000`) | Told it to keep them; we remove them after the check |
| Wrote `Wholesale` or `Pieces` for a fixed label | Case and plural are tidied after the check |

Tidying after the check: market `channel`, `amount`, `pieces_per_unit`, `moq`; stock number fields, `currency`, `quantity_unit`, `form`; intent values.

## Still unreliable
- Answers differ between runs. One bad claim rejects the whole answer, and the agent keeps its non-AI result.
- Nova sometimes returns a broken tool call (`malformed_tool_use`). It shows as an "Invalid JSON" error and reports 0 tokens, so our cost record may be too low.
- A long price list can still run past the output limit (1,000 to 1,400 tokens).
- A request can stall. The client now waits 40 seconds (was 20) and does not retry.
- The value check is a text match, so `20` also matches inside `200`. A person must still review.

## Turning it on for the AWS server
See "AI on the server" in [deploy/aws/README.md](../../../../deploy/aws/README.md).

## Tests
`backend/tests/test_bedrock_provider.py` is offline. `backend/tests/verify_bedrock_live.py` is manual and paid (under two US cents): 12 cases run all six agents on made-up data, including mixed Urdu and English and longer text.
