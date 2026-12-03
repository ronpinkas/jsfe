# ShopifyQLOrderNotListed

<!-- generated:start -->
**ShopifyQLOrderNotListed** · `shopify-ql-order-not-listed` · version 1.1.0 · worker (called by other flows) · form + steps · isolated scope

> No order the customer means was found: none for this contact, an order or tracking number that is not theirs, or one missing from the list (owner 2026-12-03). Asks for another email or phone, verified by its own code; a tracking number where the store supports it (cargo.shopifyTrackingByNumber); STORE where the tenant handles store purchases (cargo.shopifyOptions.store_flow, given cell_number and email); an order or tracking number said here is looked up. The verified contact is released only once another one is chosen; an account it opened waits for the new code (cargo.orderAccountHeld, returned by shopify-ql-track-order), so a code abandoned here and given later for an account question opens that contact's account.

- **Parameters:** 
  - `missing` (list / orders / order / tracking): What was not found: 'list' the order is not in the list shown, 'orders' no online orders, 'order' the order number in missing_number, 'tracking' the tracking number; empty is 'list'
  - `missing_number`: The order number that was not found
  - `form_instance`: Internal instance to resume
- **Calls:** [collect-input-accept](../system/collect-input-accept.md) (system) (call), [run-form](../system/run-form.md) (system) (call), [form-done](../system/form-done.md) (system) (call), [shopify-ql-shipstation-track-by-number-verified](shopify-ql-shipstation-track-by-number-verified.md) (replace), [shopify-ql-order-desk](shopify-ql-order-desk.md) (replace), {{cargo.shopifyOptions.store_flow}} (replace), [authenticate-user](../system/authenticate-user.md) (system) (call), [shopify-ql-track-order](shopify-ql-track-order.md) (retry_flow of authenticate-user, retry_flow, replace), [contact-support](../system/contact-support.md) (system) (cancel_flow of authenticate-user, cancel_flow)
- **Tools:** none
- **Called by:** [shopify-ql-order-desk](shopify-ql-order-desk.md), [shopify-ql-no-orders](shopify-ql-no-orders.md)

### Form inputs

```mermaid
flowchart TD
   START(("start"))
   n0[/"choice"\]
   class n0 inputstep
   START --> n0
   DONE(["end (back to caller)"])
   class DONE endstep
   n0 --> DONE
   classDef endstep fill:#eef,stroke:#669
   classDef toolstep fill:#efe,stroke:#696
   classDef flowstep fill:#fef6e0,stroke:#b80
   classDef inputstep fill:#f3eefc,stroke:#75a
```

### Steps

```mermaid
flowchart TD
   START(("start"))
   n0["set form_internal_resume, form_instance, assignment_side_effect, form_arg…"]
   START --> n0
   c1{"case"}
   n0 --> c1
   b2[["call collect-input-accept"]]
   class b2 flowstep
   c1 -- "initial_readings.length #gt; 0" --> b2
   n3[["call run-form"]]
   class n3 flowstep
   b2 --> n3
   c1 -- "else" --> n3
   c4{"case"}
   n3 --> c4
   b5(["end (back to caller)"])
   class b5 endstep
   c4 -- "rf_status !== 'complete' #124;#124; !cargo.forms[form_instance]" --> b5
   n6["set picked"]
   c4 -- "else" --> n6
   n7[["call form-done"]]
   class n7 flowstep
   n6 --> n7
   c8{"case"}
   n7 --> c8
   b9(["replace → shopify-ql-shipstation-track-by-number-verified"])
   class b9 endstep
   c8 -- "picked.tracking_number" --> b9
   b10(["replace → shopify-ql-shipstation-track-by-number-verified"])
   class b10 endstep
   c8 -- "picked.by_number==='tracking'" --> b10
   b11["say: Okay. Is there anything else I can help you with?"]
   c8 -- "picked.way==='done'" --> b11
   b12(["replace → shopify-ql-order-desk"])
   class b12 endstep
   c8 -- "picked.order_number" --> b12
   b13(["replace → #123;#123;cargo.shopifyOptions.store_flow#125;#125;"])
   class b13 endstep
   c8 -- "picked.store==='store'" --> b13
   b14["set known"]
   c8 -- "else" --> b14
   c15{"case"}
   b11 --> c15
   b14 --> c15
   b16(["end (back to caller)"])
   class b16 endstep
   c15 -- "picked.way==='done'" --> b16
   n17["set new_phone, new_email"]
   c15 -- "else" --> n17
   n18["say: #123;#123;new_phone #124;#124; new_email ? '' : 'Sure, the email or phone y…"]
   n17 --> n18
   n19["set noop"]
   n18 --> n19
   n20[["call authenticate-user"]]
   class n20 flowstep
   n19 --> n20
   n21(["replace → shopify-ql-track-order"])
   class n21 endstep
   n20 --> n21
   classDef endstep fill:#eef,stroke:#669
   classDef toolstep fill:#efe,stroke:#696
   classDef flowstep fill:#fef6e0,stroke:#b80
   classDef inputstep fill:#f3eefc,stroke:#75a
```
<!-- generated:end -->
