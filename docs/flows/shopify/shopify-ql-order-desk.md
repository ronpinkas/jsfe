# ShopifyQLOrderDesk

<!-- generated:start -->
**ShopifyQLOrderDesk** · `shopify-ql-order-desk` · version 3.1.0 · worker (called by other flows) · steps · isolated scope

> Select a verified order, answer one catalog-declared fact, and transfer each contextual follow-up into its owning FORM. A tenant with a late handler (cargo.shopifyOptions.late_flow) that also sets late_check ({days, cutoff, timezone, holidays}) has late orders raised before the caller complains, once per order: one not shipped after that many business days is offered a case, and a package past its estimated date that the carrier, just asked, does not show as delivered is asked about; accepting starts late_flow with agreed true (owner 2026-12-22). Pickup, cancelled, refunded and scheduled orders are left out.

- **Parameters:** 
  - `answer`: Internal contextual order reply
  - `reply_context`: Accepted FORM reading bound to its exact raw reply and verified subject
- **Calls:** [shopify-ql-order-gate](shopify-ql-order-gate.md) (call), [shopify-ql-orders-fetch](shopify-ql-orders-fetch.md) (call), [live-agent-requested](../system/live-agent-requested.md) (system) (reboot), [contact-support](../system/contact-support.md) (system) (reboot), [shopify-ql-order-not-listed](shopify-ql-order-not-listed.md) (replace), [shopify-ql-no-orders](shopify-ql-no-orders.md) (replace), [shopify-ql-order-question](shopify-ql-order-question.md) (replace), [shopify-ql-order-detail](shopify-ql-order-detail.md) (call), [give-up](../system/give-up.md) (system) (reboot), [shopify-ql-order-track](shopify-ql-order-track.md) (call), [shopify-ql-order-delivery](shopify-ql-order-delivery.md) (call), [shopify-ql-order-items](shopify-ql-order-items.md) (call), [shopify-ql-order-pickup](shopify-ql-order-pickup.md) (call), [shopify-ql-order-fulfillment](shopify-ql-order-fulfillment.md) (call), [shopify-ql-order-details](shopify-ql-order-details.md) (call)
- **Tools:** none
- **Called by:** [shopify-ql-track-order](shopify-ql-track-order.md), [shopify-ql-order-reply-check](shopify-ql-order-reply-check.md), [shopify-ql-order-question](shopify-ql-order-question.md), [shopify-ql-order-not-listed](shopify-ql-order-not-listed.md), [shopify-ql-tracking-number-check](shopify-ql-tracking-number-check.md)

### Steps

```mermaid
flowchart TD
   START(("start"))
   n0["set noop"]
   START --> n0
   n1[["call shopify-ql-order-gate"]]
   class n1 flowstep
   n0 --> n1
   n2[["call shopify-ql-orders-fetch"]]
   class n2 flowstep
   n1 --> n2
   n3["set read, reply_context, selection, question, question_es"]
   n2 --> n3
   c4{"case"}
   n3 --> c4
   b5(["reboot → live-agent-requested"])
   class b5 endstep
   c4 -- "read.ask==='__agent'" --> b5
   b6(["reboot → contact-support"])
   class b6 endstep
   c4 -- "read.ask==='__exit'" --> b6
   b7["say: Okay. Is there anything else I can help you with?"]
   c4 -- "read.done" --> b7
   b8(["replace → shopify-ql-order-not-listed"])
   class b8 endstep
   c4 -- "read.notListed" --> b8
   b9(["replace → shopify-ql-no-orders"])
   class b9 endstep
   c4 -- "selection.key==='!none'" --> b9
   b10(["dispatch: intent detection"])
   class b10 endstep
   c4 -- "answer && !read.ask && read.index#lt;0 && !read.number" --> b10
   b11(["replace → shopify-ql-order-question"])
   class b11 endstep
   c4 -- "!selection.key" --> b11
   c12{"case"}
   b7 --> c12
   c4 -- "else" --> c12
   b13(["end (back to caller)"])
   class b13 endstep
   c12 -- "read.done" --> b13
   n14[["call shopify-ql-order-detail"]]
   class n14 flowstep
   c12 -- "else" --> n14
   c15{"case"}
   n14 --> c15
   b16(["replace → shopify-ql-no-orders"])
   class b16 endstep
   c15 -- "cargo.orderMissing && cargo.orderFromCaller" --> b16
   c17{"case"}
   c15 -- "else" --> c17
   b18(["reboot → give-up"])
   class b18 endstep
   c17 -- "cargo.orderMissing" --> b18
   n19["set noop"]
   c17 -- "else" --> n19
   c20{"case"}
   n19 --> c20
   b21[["call shopify-ql-order-track"]]
   class b21 flowstep
   c20 -- "cargo.orderAsk==='track'" --> b21
   b22[["call shopify-ql-order-delivery"]]
   class b22 flowstep
   c20 -- "cargo.orderAsk==='delivery'" --> b22
   b23[["call shopify-ql-order-items"]]
   class b23 flowstep
   c20 -- "cargo.orderAsk==='items'" --> b23
   b24[["call shopify-ql-order-pickup"]]
   class b24 flowstep
   c20 -- "cargo.orderAsk==='pickup'" --> b24
   b25[["call shopify-ql-order-fulfillment"]]
   class b25 flowstep
   c20 -- "cargo.orderAsk==='fulfillment'" --> b25
   b26[["call shopify-ql-order-details"]]
   class b26 flowstep
   c20 -- "else" --> b26
   n27["set offers, question, question_es"]
   b21 --> n27
   b22 --> n27
   b23 --> n27
   b24 --> n27
   b25 --> n27
   b26 --> n27
   n28(["replace → shopify-ql-order-question"])
   class n28 endstep
   n27 --> n28
   classDef endstep fill:#eef,stroke:#669
   classDef toolstep fill:#efe,stroke:#696
   classDef flowstep fill:#fef6e0,stroke:#b80
   classDef inputstep fill:#f3eefc,stroke:#75a
```
<!-- generated:end -->
