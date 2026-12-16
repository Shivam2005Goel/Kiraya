# 16 — SMS instead of WhatsApp

**Status:** Approved 2026-12-15 (landlord's request)
**Depends on:** 10, 11, 12

## Goal

Send reminders, payment links and receipts as normal SMS from `TWILIO_PHONE_NUMBER`, so tenants don't need WhatsApp or the Sandbox. This replaces sending in specs 10 to 12; what is sent, and when, stays the same.

## Out of scope

- Replies by SMS. Twilio lists two-way SMS as not supported in India.
- An Indian sender name (DLT registration).

## Decisions

| Decision | Reason |
| --- | --- |
| **One-way.** Reminders say replies don't reach us and whom to contact to pay later or stop messages. | A tenant must not think that replying STOP worked. They can also ask to stop on a call, and the landlord can pause contact. |
| **Roman Hinglish or English, "Rs" instead of the rupee sign, no long dashes** (`plainSms`) | Twilio charges per part (about $0.083 to India). Devanagari or the rupee sign cuts a part from 160 to 70 characters. Tests keep a reminder with its link within two parts. |
| **The sender is a random Indian short code** | Operators replace foreign numbers, so every text names Shanaya and the landlord. |
| **Saved with `channel = 'whatsapp'`** | Avoids a database change. The dashboard calls them Messages. |
| **The WhatsApp reply agent stays in the code, unused** | Makes a return to WhatsApp easy. |

## Acceptance criteria

- [x] No code path sends over WhatsApp, and `TWILIO_WHATSAPP_FROM` is no longer needed.
- [x] Reminder, link and receipt texts use only the plain SMS alphabet.
- [x] A payment link SMS reaches a real Indian phone (2026-12-15, one part, link included).

## Open questions

- Twilio says shortened links aren't allowed in SMS to India. Razorpay links (`rzp.io`) are short links, so watch for blocked messages (error 30007).

## Changelog

- 2026-12-15: Written and built. A plain test SMS was delivered to the landlord's phone.
