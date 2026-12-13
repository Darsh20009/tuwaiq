---
name: Ambiguous Rajhi responses
description: Safe handling when Al Rajhi payment initiation loses its response.
---

When a payment-initiation POST fails at the transport layer, preserve the donation as pending, return a tracking reference, and do not retry automatically. A connection reset does not prove the gateway failed to process the request.

**Why:** Retrying could create a second payment session or duplicate charge if the bank processed the request before its response was lost.

**How to apply:** Check gateway and donation status before any manual retry; distinguish confirmed provider rejection from an unknown transport outcome.
