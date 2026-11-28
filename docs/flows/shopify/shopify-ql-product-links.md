# ShopifyQLProductLinks

<!-- generated:start -->
**ShopifyQLProductLinks** · `shopify-ql-product-links` · version 3.0.1 · worker (called by other flows) · form + steps · isolated scope

> Send only the product links shown, to the explicitly resolved text destination, after a TEXT request.

- **Parameters:** 
  - `form_instance`: Internal instance to resume
- **Calls:** [send-text-action](../system/send-text-action.md) (system) (call), [shopify-ql-product-links-prepare](shopify-ql-product-links-prepare.md) (prepares, call), [shopify-ql-product-links-present](shopify-ql-product-links-present.md) (presents, call), [text-destination](../system/text-destination.md) (system) (call), [collect-input-accept](../system/collect-input-accept.md) (system) (call), [run-form](../system/run-form.md) (system) (call), [send-copy](../system/send-copy.md) (system) (call), [give-up](../system/give-up.md) (system) (reboot), [perform-action](../system/perform-action.md) (system) (call), [form-done](../system/form-done.md) (system) (call)
- **Tools:** none
- **Called by:** [shopify-ql-product-dialog](shopify-ql-product-dialog.md)

### Steps

```mermaid
flowchart TD
   START(("start"))
   n0["set form_internal_resume, form_instance, assignment_side_effect, form_arg…"]
   START --> n0
   n1[["call text-destination"]]
   class n1 flowstep
   n0 --> n1
   n2["set initial_readings"]
   n1 --> n2
   c3{"case"}
   n2 --> c3
   b4[["call collect-input-accept"]]
   class b4 flowstep
   c3 -- "initial_readings.length #gt; 0" --> b4
   n5[["call run-form"]]
   class n5 flowstep
   b4 --> n5
   c3 -- "else" --> n5
   c6{"case"}
   n5 --> c6
   b7(["end (back to caller)"])
   class b7 endstep
   c6 -- "rf_status !== 'complete' #124;#124; !cargo.forms[form_instance]" --> b7
   n8["set noop"]
   c6 -- "else" --> n8
   n9[["call shopify-ql-product-links-prepare"]]
   class n9 flowstep
   n8 --> n9
   n10["set pf_request"]
   n9 --> n10
   c11{"case"}
   n10 --> c11
   c12{"case"}
   c11 -- "pf_request && !pf_request.to" --> c12
   c11 -- "else" --> c12
   b13[["call send-copy"]]
   class b13 flowstep
   c12 -- "pf_request && !pf_request.to" --> b13
   c14{"case"}
   b13 --> c14
   c12 -- "else" --> c14
   b15(["end (back to caller)"])
   class b15 endstep
   c14 -- "pf_request && !pf_request.to" --> b15
   n16["set pf_action"]
   c14 -- "else" --> n16
   c17{"case"}
   n16 --> c17
   b18(["reboot → give-up"])
   class b18 endstep
   c17 -- "!(pf_action === null #124;#124; pf_action && typeof pf_action === 'object' &&…" --> b18
   n19["set pf_record"]
   c17 -- "else" --> n19
   c20{"case"}
   n19 --> c20
   b21[["call perform-action"]]
   class b21 flowstep
   c20 -- "pf_action && typeof pf_action === 'object'" --> b21
   c22{"case"}
   b21 --> c22
   c20 -- "else" --> c22
   n23["set pf_result, pf_receipt, pf_projected"]
   c22 -- "pf_action === null" --> n23
   c22 -- "else" --> n23
   n24[["call shopify-ql-product-links-present"]]
   class n24 flowstep
   n23 --> n24
   n25[["call form-done"]]
   class n25 flowstep
   n24 --> n25
   DONE(["end (back to caller)"])
   class DONE endstep
   n25 --> DONE
   classDef endstep fill:#eef,stroke:#669
   classDef toolstep fill:#efe,stroke:#696
   classDef flowstep fill:#fef6e0,stroke:#b80
   classDef inputstep fill:#f3eefc,stroke:#75a
```
<!-- generated:end -->
