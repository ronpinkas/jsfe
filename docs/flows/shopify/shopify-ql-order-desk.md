# ShopifyQLOrderDesk

<!-- generated:start -->
**ShopifyQLOrderDesk** · `shopify-ql-order-desk` · version 3.2.0 · worker (called by other flows) · steps · isolated scope

> Select a verified order, answer one catalog-declared fact, and transfer each contextual follow-up into its owning FORM. A tenant with a late handler (cargo.shopifyOptions.late_flow) that also sets late_check ({days, cutoff, timezone, holidays}) has late orders raised before the caller complains, once per order: one not shipped after that many business days is offered a case, and a package past its estimated date that the carrier, just asked, does not show as delivered is asked about; accepting starts late_flow with agreed true (owner 2026-12-22). Pickup, cancelled, refunded and scheduled orders are left out. A tenant that names a store pickup handler (cargo.shopifyOptions.to_pickup_flow) has a request to pick a delivery order up instead kept as the ask `to_pickup` until the order is known; then that order's facts decide: it is handed over with the order and `part` (some of it already is a pickup), or answered (owner 2026-12-23).

- **Parameters:** 
  - `answer`: Internal contextual order reply
  - `reply_context`: Accepted FORM reading bound to its exact raw reply and verified subject
- **Calls:** [shopify-ql-order-gate](shopify-ql-order-gate.md) (call), [shopify-ql-orders-fetch](shopify-ql-orders-fetch.md) (call), [live-agent-requested](../system/live-agent-requested.md) (system) (reboot), [contact-support](../system/contact-support.md) (system) (reboot), [shopify-ql-order-not-listed](shopify-ql-order-not-listed.md) (replace), [shopify-ql-no-orders](shopify-ql-no-orders.md) (replace), [shopify-ql-order-question](shopify-ql-order-question.md) (replace), [shopify-ql-order-detail](shopify-ql-order-detail.md) (call), [give-up](../system/give-up.md) (system) (reboot), [shopify-ql-order-facts-load](shopify-ql-order-facts-load.md) (call), {{cargo.shopifyOptions.to_pickup_flow}} (reboot), [shopify-ql-order-track](shopify-ql-order-track.md) (call), [shopify-ql-order-delivery](shopify-ql-order-delivery.md) (call), [shopify-ql-order-items](shopify-ql-order-items.md) (call), [shopify-ql-order-pickup](shopify-ql-order-pickup.md) (call), [shopify-ql-order-fulfillment](shopify-ql-order-fulfillment.md) (call), [shopify-ql-order-details](shopify-ql-order-details.md) (call)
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
   c21{"case"}
   c20 -- "cargo.orderAsk==='to_pickup'" --> c21
   c20 -- "else" --> c21
   b22[["call shopify-ql-order-facts-load"]]
   class b22 flowstep
   c21 -- "cargo.orderAsk==='to_pickup'" --> b22
   n23["set to_pickup, to_pickup_part"]
   b22 --> n23
   c21 -- "else" --> n23
   c24{"case"}
   n23 --> c24
   b25(["reboot → #123;#123;cargo.shopifyOptions.to_pickup_flow#125;#125;"])
   class b25 endstep
   c24 -- "!!to_pickup && !!(cargo.shopifyOptions && cargo.shopifyOptions.to_pic…" --> b25
   c26{"case"}
   c24 -- "else" --> c26
   b27[["call shopify-ql-order-track"]]
   class b27 flowstep
   c26 -- "cargo.orderAsk==='track'" --> b27
   b28[["call shopify-ql-order-delivery"]]
   class b28 flowstep
   c26 -- "cargo.orderAsk==='delivery'" --> b28
   b29[["call shopify-ql-order-items"]]
   class b29 flowstep
   c26 -- "cargo.orderAsk==='items'" --> b29
   b30[["call shopify-ql-order-pickup"]]
   class b30 flowstep
   c26 -- "cargo.orderAsk==='pickup'" --> b30
   b31[["call shopify-ql-order-fulfillment"]]
   class b31 flowstep
   c26 -- "cargo.orderAsk==='fulfillment'" --> b31
   b32[["call shopify-ql-order-details"]]
   class b32 flowstep
   c26 -- "else" --> b32
   n33["set offers, question, question_es"]
   b27 --> n33
   b28 --> n33
   b29 --> n33
   b30 --> n33
   b31 --> n33
   b32 --> n33
   n34(["replace → shopify-ql-order-question"])
   class n34 endstep
   n33 --> n34
   classDef endstep fill:#eef,stroke:#669
   classDef toolstep fill:#efe,stroke:#696
   classDef flowstep fill:#fef6e0,stroke:#b80
   classDef inputstep fill:#f3eefc,stroke:#75a
```
<!-- generated:end -->
