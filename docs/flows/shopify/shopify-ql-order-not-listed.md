# ShopifyQLOrderNotListed

<!-- generated:start -->
**ShopifyQLOrderNotListed** · `shopify-ql-order-not-listed` · version 1.0.0 · worker (called by other flows) · form + steps · isolated scope

> The order the customer means is not in their list (owner 2026-12-03; prod 12-01 'None of these' got the same list again): look up another email or phone, verified by its own code, or use a tracking number where the store supports it. The verified contact is released only once another one is chosen; an account it opened waits for the new code (cargo.orderAccountHeld, returned by shopify-ql-track-order), so a code abandoned here and given later for an account question opens that contact's account.

- **Parameters:** 
  - `form_instance`: Internal instance to resume
- **Calls:** [collect-input-accept](../system/collect-input-accept.md) (system) (call), [run-form](../system/run-form.md) (system) (call), [form-done](../system/form-done.md) (system) (call), [shopify-ql-shipstation-track-by-number-verified](shopify-ql-shipstation-track-by-number-verified.md) (replace), [authenticate-user](../system/authenticate-user.md) (system) (call), [shopify-ql-track-order](shopify-ql-track-order.md) (retry_flow of authenticate-user, retry_flow, replace), [contact-support](../system/contact-support.md) (system) (cancel_flow of authenticate-user, cancel_flow)
- **Tools:** none
- **Called by:** [shopify-ql-order-desk](shopify-ql-order-desk.md)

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
   c8 -- "picked.by_number==='tracking'" --> b9
   b10["say: Okay. Is there anything else I can help you with?"]
   c8 -- "picked.way==='done'" --> b10
   b11["set known"]
   c8 -- "else" --> b11
   c12{"case"}
   b10 --> c12
   b11 --> c12
   b13(["end (back to caller)"])
   class b13 endstep
   c12 -- "picked.way==='done'" --> b13
   n14["set new_phone, new_email, no_orders_mode"]
   c12 -- "else" --> n14
   n15["say: #123;#123;new_phone #124;#124; new_email ? '' : 'Sure, the email or phone y…"]
   n14 --> n15
   n16["set noop"]
   n15 --> n16
   n17[["call authenticate-user"]]
   class n17 flowstep
   n16 --> n17
   n18(["replace → shopify-ql-track-order"])
   class n18 endstep
   n17 --> n18
   classDef endstep fill:#eef,stroke:#669
   classDef toolstep fill:#efe,stroke:#696
   classDef flowstep fill:#fef6e0,stroke:#b80
   classDef inputstep fill:#f3eefc,stroke:#75a
```
<!-- generated:end -->
