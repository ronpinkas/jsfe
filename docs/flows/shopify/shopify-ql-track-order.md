# ShopifyQLTrackOrder

<!-- generated:start -->
**ShopifyQLTrackOrder** · `shopify-ql-track-order` · version 3.1.0 · **entry point** (intent detection can start it) · steps · isolated scope

> Asks about an order or package they placed: status, arrival, pickup readiness, tracking, contents, not arrived, or a list of their orders ('mi pedido', 'order #1234', 'rastrear mi paquete'). Also 'I have an order for X', 'I placed an order for X', 'tengo un pedido de X' or 'hice un pedido de X', whatever X is. Not: a charge ('mi último cargo'); finding a product or placing a new order ('quiero hacer un pedido de un televisor'); a return or shipping policy; cancelling an order.

- **Parameters:** 
  - `order_number`: An order number in the message ('#1234', 'S1449567'); all of them when it names several ('S1449567, S1449570').
  - `tracking_number`: A carrier tracking number in the message (8 to 40 letters and digits, e.g. '1Z999AA10123456784').
  - `which` (one / other_item / other_order): one: an order, its packages or its items, or no order said; other_item: the other item, box, package or shipment (my other items, el otro paquete); other_order: their other order or purchase, not saying which (my other order, mi otro pedido).
  - `caller_name`: Internal: the caller's first name for the opening, from a tenant's thin wrapper (wraps) that looked the caller up first; empty for none.
  - `ask` (track / delivery / items / details / list / pickup / fulfillment): What they want to know: 'track' (where it is, its tracking), 'delivery' (when it arrives, whether it was delivered), 'items' (what is in it), 'details' (its status or details), 'list' (their orders), 'pickup' (a will call or store pickup order), 'fulfillment' (which store or location sends it, or its delivery option such as same-day); else leave empty.
  - `asked` (track / delivery / items / details): track: where the package is and its tracking. delivery: when the order arrives or was delivered. items: what is in the order. details: order state, total, items and shipping address
- **Calls:** [shopify-ql-order-gate](shopify-ql-order-gate.md) (call), [shopify-ql-order-facts-load](shopify-ql-order-facts-load.md) (call), [authenticate-user](../system/authenticate-user.md) (system) (call), [shopify-ql-track-order](shopify-ql-track-order.md) (retry_flow of authenticate-user), [contact-support](../system/contact-support.md) (system) (cancel_flow of authenticate-user, cancel_flow), {{cargo.shopifyOptions.verified_flow}} (call), [shopify-ql-shipstation-track-by-number-verified](shopify-ql-shipstation-track-by-number-verified.md) (replace), [shopify-ql-order-desk](shopify-ql-order-desk.md) (replace)
- **Tools:** none
- **Called by:** intent detection, [shopify-ql-track-order](shopify-ql-track-order.md) (retry_flow of authenticate-user), [shopify-ql-order-gate](shopify-ql-order-gate.md) (retry_flow of authenticate-user, retry_flow), [shopify-ql-order-not-listed](shopify-ql-order-not-listed.md) (retry_flow of authenticate-user, retry_flow)

### Steps

```mermaid
flowchart TD
   START(("start"))
   n0["set assignment_side_effect"]
   START --> n0
   n1["say: #123;#123;cargo.otpVerified === true && (cargo.otp_email #124;#124; cargo.o…"]
   n0 --> n1
   c2{"case"}
   n1 --> c2
   b3[["call authenticate-user"]]
   class b3 flowstep
   c2 -- "else" --> b3
   n4["set assignment_side_effect"]
   c2 -- "cargo.otpVerified === true && (cargo.otp_email #124;#124; cargo.otp_cell_numb…" --> n4
   b3 --> n4
   c5{"case"}
   n4 --> c5
   b6[["call #123;#123;cargo.shopifyOptions.verified_flow#125;#125;"]]
   class b6 flowstep
   c5 -- "cargo.otpVerified === true && cargo.shopifyOptions && cargo.shopifyOp…" --> b6
   n7[["call shopify-ql-order-gate"]]
   class n7 flowstep
   b6 --> n7
   c5 -- "else" --> n7
   c8{"case"}
   n7 --> c8
   b9(["replace → shopify-ql-shipstation-track-by-number-verified"])
   class b9 endstep
   c8 -- "cargo.trackingNumberAsked.length #gt;= 8 && cargo.trackingNumberAsked.le…" --> b9
   b10(["replace → shopify-ql-order-desk"])
   class b10 endstep
   c8 -- "else" --> b10
   classDef endstep fill:#eef,stroke:#669
   classDef toolstep fill:#efe,stroke:#696
   classDef flowstep fill:#fef6e0,stroke:#b80
   classDef inputstep fill:#f3eefc,stroke:#75a
```
<!-- generated:end -->
