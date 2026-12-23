# ContactSupport

<!-- generated:start -->
**ContactSupport** · `contact-support` · version 1.5.0 · worker (called by other flows) · steps

> Worker: give the tenant's customer-service contact information. Params: support_context(_es), opening_prompt(_es), closing_prompt(_es).

- **Parameters:** 
  - `support_context`: What the caller needed help with (English), e.g. 'payment'
  - `support_context_es`: The same in Spanish, e.g. 'pago'
  - `opening_prompt`: English sentence spoken first; default "Sorry I couldn't help!", or a thank-you when the exit was resolved
  - `opening_prompt_es`: The same in Spanish
  - `closing_prompt`: English sentence spoken after the contact info; default 'Is there anything else I can help you with?'
  - `closing_prompt_es`: Spanish sentence spoken after the contact info; default '¿Hay algo más en lo que pueda ayudarte?'
- **Calls:** no other flow
- **Tools:** none
- **Called by:** [authenticate-user](authenticate-user.md) (by name), [get-cell-or-email](get-cell-or-email.md) (value, by name), [validate-otp-code](validate-otp-code.md) (value, by name), [generic-retry-with-options](generic-retry-with-options.md) (value, by name), [ask-choice](ask-choice.md), [ask-email](ask-email.md), [shopify-ql-tracking-unavailable](../shopify/shopify-ql-tracking-unavailable.md) (shopify), [shopify-ql-track-order](../shopify/shopify-ql-track-order.md) (shopify) (cancel_flow of authenticate-user, cancel_flow), [shopify-ql-order-gate](../shopify/shopify-ql-order-gate.md) (shopify) (cancel_flow of authenticate-user, cancel_flow), [shopify-ql-order-desk](../shopify/shopify-ql-order-desk.md) (shopify), [shopify-ql-no-orders](../shopify/shopify-ql-no-orders.md) (shopify), [shopify-ql-order-reply-check](../shopify/shopify-ql-order-reply-check.md) (shopify), [shopify-ql-order-not-listed](../shopify/shopify-ql-order-not-listed.md) (shopify) (cancel_flow of authenticate-user, cancel_flow)

### Steps

```mermaid
flowchart TD
   START(("start"))
   n0["set assignment_side_effect, contact_info, contact_info_es, support_messag…"]
   START --> n0
   n1["say: #123;#123;support_message#125;#125;"]
   n0 --> n1
   DONE(["end (back to caller)"])
   class DONE endstep
   n1 --> DONE
   classDef endstep fill:#eef,stroke:#669
   classDef toolstep fill:#efe,stroke:#696
   classDef flowstep fill:#fef6e0,stroke:#b80
   classDef inputstep fill:#f3eefc,stroke:#75a
```
<!-- generated:end -->
