# ShopifyQLOrderReplyCheck

<!-- generated:start -->
**ShopifyQLOrderReplyCheck** · `shopify-ql-order-reply-check` · version 3.2.0 · worker (called by other flows) · steps · isolated scope

> Read a contextual order question or selection, using typed semantic continuation only when local field ownership cannot decide. A complaint that the order is late (why it has not shipped or arrived, it has been a week, they said it would arrive by a date) is picked as `late`, which leaves as a new request: intent detection routes it to the tenant's ticket flow, and with none the Guru answers (owner 2026-12-18; until then `other` took it, owner 2026-12-06). A tenant that names a late handler (cargo.shopifyOptions.late_flow) gets the pick instead: the follow-up ends and that flow starts with the order in focus and the reply (owner 2026-12-19; prod 12-19 intent detection sent the complaint back to order tracking). A question about the order that its status, delivery, tracking and items cannot answer (a refund or a complaint) is picked as `other` by the reply ranker and returns '' so the Guru answers from the tenant's knowledge; `other` never takes a request for a person or to open a case, which is a new request (owner 2026-11-19; prod 15:27 'If it doesn't arrive today can I get my money back?' was given the delivery line a third time). A request to cancel or change the order is a new request, routed by intent detection (owner 2026-11-27). When the question asked was the desk's own late-order question (cargo.orderOffer), accepting the case, or not having received the order, starts late_flow with the fact and agreed true (owner 2026-12-22). A tenant that names a store pickup handler (cargo.shopifyOptions.to_pickup_flow) also gets a request to pick a delivery order up instead, read as the ask `to_pickup`; the desk settles the order and decides (owner 2026-12-23).

- **Parameters:** 
  - `value`: Original order question or selection
  - `form`: Owning FORM instance
- **Calls:** [shopify-ql-order-gate](shopify-ql-order-gate.md) (call), [shopify-ql-order-desk](shopify-ql-order-desk.md) (reboot), [shopify-ql-order-question](shopify-ql-order-question.md) (call), {{cargo.shopifyOptions.late_flow}} (reboot), {{cargo.shopifyOptions.problem_flow}} (reboot), [contact-support](../system/contact-support.md) (system) (reboot)
- **Tools:** none
- **Called by:** [shopify-ql-order-question](shopify-ql-order-question.md) (validator, checked_by)

### Steps

```mermaid
flowchart TD
   START(("start"))
   n0["set noop"]
   START --> n0
   n1[["call shopify-ql-order-gate"]]
   class n1 flowstep
   n0 --> n1
   c2{"case"}
   n1 --> c2
   b3(["reboot → shopify-ql-order-desk"])
   class b3 endstep
   c2 -- "cargo.forms[form] && cargo.forms[form].context.subject !== cargo.shop…" --> b3
   n4["set subject, read, offer_reply, late_said, response, shown, order_other"]
   c2 -- "else" --> n4
   c5{"case"}
   n4 --> c5
   b6(["dispatch: intent detection"])
   class b6 endstep
   c5 -- "!offer_reply && !read.invalid && !read.ambiguous && !read.ask && read…" --> b6
   c7{"case"}
   c5 -- "else" --> c7
   b8(["return to host / AI"])
   class b8 endstep
   c7 -- "!!response && response.key === 'other'" --> b8
   n9["set about, complaint"]
   c7 -- "else" --> n9
   c10{"case"}
   n9 --> c10
   b11(["reboot → #123;#123;cargo.shopifyOptions.late_flow#125;#125;"])
   class b11 endstep
   c10 -- "!!cargo.orderOffer && (offer_reply === 'file' #124;#124; !!response && respon…" --> b11
   b12(["reboot → #123;#123;cargo.shopifyOptions.late_flow#125;#125;"])
   class b12 endstep
   c10 -- "!!response && response.key === 'late' && !complaint.ask && !!(cargo.s…" --> b12
   n13["set problem_item, problem_context, problem_context_es"]
   c10 -- "else" --> n13
   c14{"case"}
   n13 --> c14
   b15(["reboot → #123;#123;cargo.shopifyOptions.problem_flow#125;#125;"])
   class b15 endstep
   c14 -- "!!response && response.key === 'problem' && !complaint.ask && !!(carg…" --> b15
   b16(["reboot → contact-support"])
   class b16 endstep
   c14 -- "!!response && response.key === 'problem' && !complaint.ask" --> b16
   n17[["call shopify-ql-order-gate"]]
   class n17 flowstep
   c14 -- "else" --> n17
   c18{"case"}
   n17 --> c18
   b19(["reboot → shopify-ql-order-desk"])
   class b19 endstep
   c18 -- "subject !== cargo.shopifyOrderIdentity #124;#124; !cargo.forms[form] #124;#124; cargo…" --> b19
   n20["set read"]
   c18 -- "else" --> n20
   DONE(["end (back to caller)"])
   class DONE endstep
   n20 --> DONE
   classDef endstep fill:#eef,stroke:#669
   classDef toolstep fill:#efe,stroke:#696
   classDef flowstep fill:#fef6e0,stroke:#b80
   classDef inputstep fill:#f3eefc,stroke:#75a
```
<!-- generated:end -->
