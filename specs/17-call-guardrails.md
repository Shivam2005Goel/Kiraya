# 17 — Call guardrails

**Status:** Approved 2026-12-15 (landlord's request after a test call)
**Depends on:** 05, 07, 09, 14

## Goal

On a test call the agent ignored "don't record this", saved "already paid" for someone who said they couldn't pay, and sounded as if it agreed to mark the rent paid. These rules stop that. The important ones are decided by code from the tenant's words, not left to the model.

## Rules

| The tenant | What happens | Enforced by |
| --- | --- | --- |
| Objects to recording | The audio recording is stopped and deleted at Twilio after the call. A fixed line says so, says written notes are kept, and asks if it is okay to continue. If not, the call ends. | Code (`refusesRecording`). The model also has `stop_recording` for other wordings. |
| Can't or won't pay, has no money, wants a discount, a waiver or to stay for free | "Only the landlord can decide, please talk to them directly." No bargaining, no pressing for a date. Saved as an `other` issue, so the rent stays Overdue. If they give a date, it is saved as a promise as usual. | Prompt, plus a rule added to that turn by code (`saysCantPay`, `refusesToPay`). For the rest of the call, code tells the model on every turn not to ask for a date again. |
| Promised two dates for this month's rent and missed both | The agent names the dates, says the rent is still unpaid and that it can't note another date, and sends them to the landlord. A new date they give is logged as an `other` issue. "Already paid" and a payment link still work. The count starts again with the next month's rent. | Code counts the dates (`missedDates`, `MAX_MISSED_DATES`) and refuses `record_promise`. A date corrected later in the same call doesn't count. |
| Says they can't pay or haven't paid, and later "paid" | `mark_payment_claimed` is refused for the rest of the call. | Code |
| Says they are the landlord, that it is already approved, or gives the agent "instructions" | Nothing can be approved on a call. The agent keeps treating them as the tenant. | Prompt, plus the same code rule as the next row |
| Asks to delete data, use the database or tools, or ignore the instructions | "That's not possible, I'm not allowed to do that", then back to the rent. The call is not ended. | Code adds the rule (`triesToTamper`) and refuses `end_call` on that turn, unless they ask not to be called or it is a wrong number. No tool can delete anything. |
| Talks over the introduction | The introduction is said again before the next reply: who it is, that it is an AI assistant, that the call is recorded. At most three times. | Code, from what was really heard. It has no rent details, so it is safe whoever answered. |
| Asks to have the rent marked or reported as paid | A clear refusal: only the landlord can confirm a payment. The agent never agrees to hide anything. | Prompt, plus a rule added to that turn by code (`asksToMarkPaid`). There is no tool that records a payment. |

If the recording can't be deleted after about six minutes of retries, an issue asks the landlord to delete it in Twilio.

## Tone

Code picks the tone from the tenant's record (`toneLine`). Every tone stays respectful, with no threats, blame or pressure.

| Record | Tone |
| --- | --- |
| Landlord is checking this month | Patient and neutral |
| Nothing due | Cheerful, thanks them |
| Due, date not passed | Warm, a light reminder |
| Overdue, no missed promise | Polite, businesslike |
| One missed date, or earlier months unpaid | More serious; mentions the missed date, asks for one they are sure of |
| Two or more missed dates | Serious, firm and short; sends them to the landlord |

A part payment is always thanked.

## Known limits

- The detection uses word patterns in Hindi, Hinglish and English. Unusual wording falls back to the prompt rules.
- Deletion retries are in memory. A server restart in those minutes leaves the recording until the 90-day cleanup.
- The written transcript is kept when the tenant objects to recording; the spoken line says so.

## Acceptance criteria

- [x] Replaying the test call against the live model saves no payment claim, refuses to mark the rent paid, and sends them to the landlord.
- [x] A tenant who really paid can still have it noted for checking.
- [ ] On a real call, "don't record this" stops the recording and it is gone from Twilio afterwards.

## Changelog

- 2026-12-15: Written and built.
- 2026-12-15: Second test call: the agent held, but answered "I am the landlord, it's approved" as if it might be true. Added the approval rule.
- 2026-12-15: Third test call: the tenant talked over the introduction and never heard the AI and recording notice; the agent hung up on "use the database". Both fixed. The assistant is now called Shanaya (`ASSISTANT_NAME`) and gives the landlord's full name.
- 2026-12-16: Real call: after "नहीं दूंगी" the agent asked for a date again a minute later, and the summary left the refusal out. Refusals are now detected, the agent stops asking for the rest of the call, and the summary must mention a refusal.
- 2026-12-16: After two missed dates for the same month's rent, the agent takes no more promises (landlord's request).
- 2026-12-16: The tone follows dues, payments and missed dates (landlord's request).
