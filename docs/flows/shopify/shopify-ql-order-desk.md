# ShopifyQLOrderDesk

<!-- generated:start -->
**ShopifyQLOrderDesk** · `shopify-ql-order-desk` · version 3.2.0 · worker (called by other flows) · steps · isolated scope

> Select a verified order, answer one catalog-declared fact, and transfer each contextual follow-up into its owning FORM. A tenant with a late handler (cargo.shopifyOptions.late_flow) that also sets late_check ({days, cutoff, timezone, holidays}) has late orders raised before the caller complains, once per order: one not shipped after that many business days is offered a case, and a package past its estimated date that the carrier, just asked, does not show as delivered is asked about; accepting starts late_flow with agreed true (owner 2026-12-22). Pickup, cancelled, refunded and scheduled orders are left out. A tenant that names a store pickup handler (cargo.shopifyOptions.to_pickup_flow) has a request to pick a delivery order up instead kept as the ask `to_pickup` until the order is known; then that order's facts decide: it is handed over with the order and `part` (some of it already is a pickup), or answered (owner 2026-12-23).

- **Parameters:** 
  - `answer`: Internal contextual order reply
  - `reply_context`: Accepted FORM reading bound to its exact raw reply and verified subject
- **Calls:** [shopify-ql-order-gate](shopify-ql-order-gate.md) (call), [shopify-ql-orders-fetch](shopify-ql-orders-fetch.md) (call), [live-agent-requested](../system/live-agent-requested.md) (system) (reboot), [contact-support](../system/contact-support.md) (system) (reboot), [shopify-ql-order-not-listed](shopify-ql-order-not-listed.md) (replace), [shopify-ql-no-orders](shopify-ql-no-orders.md) (replace), [shopify-ql-order-question](shopify-ql-order-question.md) (replace), [shopify-ql-order-detail](shopify-ql-order-detail.md) (call), [give-up](../system/give-up.md) (system) (reboot), {{cargo.shopifyOptions.late_flow}} (reboot), {{cargo.shopifyOptions.problem_flow}} (reboot), [shopify-ql-order-facts-load](shopify-ql-order-facts-load.md) (call), {{cargo.shopifyOptions.to_pickup_flow}} (reboot), [shopify-ql-order-track](shopify-ql-order-track.md) (call), [shopify-ql-order-delivery](shopify-ql-order-delivery.md) (call), [shopify-ql-order-items](shopify-ql-order-items.md) (call), [shopify-ql-order-pickup](shopify-ql-order-pickup.md) (call), [shopify-ql-order-fulfillment](shopify-ql-order-fulfillment.md) (call), [shopify-ql-order-details](shopify-ql-order-details.md) (call)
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
   c4 -- "answer && !read.ask && read.index#lt;0 && !read.number && !read.several …" --> b10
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
   n19["set report"]
   c17 -- "else" --> n19
   c20{"case"}
   n19 --> c20
   b21(["reboot → #123;#123;cargo.shopifyOptions.late_flow#125;#125;"])
   class b21 endstep
   c20 -- "!!report && report.kind==='late'" --> b21
   b22(["reboot → #123;#123;cargo.shopifyOptions.problem_flow#125;#125;"])
   class b22 endstep
   c20 -- "!!report && !!(cargo.shopifyOptions && cargo.shopifyOptions.problem_f…" --> b22
   b23(["reboot → contact-support"])
   class b23 endstep
   c20 -- "!!report" --> b23
   c24{"case"}
   c20 -- "else" --> c24
   b25["say: #123;#123;(selection.missing #124;#124; []).length ? #quot;I don't see #quot;+(select…"]
   c24 -- "(selection.missing #124;#124; []).length #gt; 0" --> b25
   c26{"case"}
   b25 --> c26
   c24 -- "else" --> c26
   c27{"case"}
   c26 -- "cargo.orderAsk==='to_pickup'" --> c27
   c26 -- "else" --> c27
   b28[["call shopify-ql-order-facts-load"]]
   class b28 flowstep
   c27 -- "cargo.orderAsk==='to_pickup'" --> b28
   n29["set to_pickup, to_pickup_part"]
   b28 --> n29
   c27 -- "else" --> n29
   c30{"case"}
   n29 --> c30
   b31(["reboot → #123;#123;cargo.shopifyOptions.to_pickup_flow#125;#125;"])
   class b31 endstep
   c30 -- "!!to_pickup && !!(cargo.shopifyOptions && cargo.shopifyOptions.to_pic…" --> b31
   c32{"case"}
   c30 -- "else" --> c32
   b33[["call shopify-ql-order-track"]]
   class b33 flowstep
   c32 -- "cargo.orderAsk==='track'" --> b33
   b34[["call shopify-ql-order-delivery"]]
   class b34 flowstep
   c32 -- "cargo.orderAsk==='delivery'" --> b34
   b35[["call shopify-ql-order-items"]]
   class b35 flowstep
   c32 -- "cargo.orderAsk==='items'" --> b35
   b36[["call shopify-ql-order-pickup"]]
   class b36 flowstep
   c32 -- "cargo.orderAsk==='pickup'" --> b36
   b37[["call shopify-ql-order-fulfillment"]]
   class b37 flowstep
   c32 -- "cargo.orderAsk==='fulfillment'" --> b37
   b38[["call shopify-ql-order-details"]]
   class b38 flowstep
   c32 -- "else" --> b38
   n39["set offers, question, question_es"]
   b33 --> n39
   b34 --> n39
   b35 --> n39
   b36 --> n39
   b37 --> n39
   b38 --> n39
   n40(["replace → shopify-ql-order-question"])
   class n40 endstep
   n39 --> n40
   classDef endstep fill:#eef,stroke:#669
   classDef toolstep fill:#efe,stroke:#696
   classDef flowstep fill:#fef6e0,stroke:#b80
   classDef inputstep fill:#f3eefc,stroke:#75a
```
<!-- generated:end -->
