# ShopifyQLNoOrders

<!-- generated:start -->
**ShopifyQLNoOrders** · `shopify-ql-no-orders` · version 1.0.0 · worker (called by other flows) · steps · isolated scope

> Nothing was found for the customer (no orders, or an order or tracking number that is not theirs): ask the shared question (ShopifyQLOrderNotListed); the third time in a conversation with nothing found between, hand off to support.

- **Parameters:** 
  - `missing` (orders / order / tracking): What was not found
  - `missing_number`: The order number that was not found
- **Calls:** [contact-support](../system/contact-support.md) (system) (reboot), [shopify-ql-order-not-listed](shopify-ql-order-not-listed.md) (replace)
- **Tools:** none
- **Called by:** [shopify-ql-order-desk](shopify-ql-order-desk.md), [shopify-ql-shipstation-track-by-number-verified](shopify-ql-shipstation-track-by-number-verified.md)

### Steps

```mermaid
flowchart TD
   START(("start"))
   n0["set seen"]
   START --> n0
   c1{"case"}
   n0 --> c1
   b2(["reboot → contact-support"])
   class b2 endstep
   c1 -- "seen #gt;= 3" --> b2
   b3(["replace → shopify-ql-order-not-listed"])
   class b3 endstep
   c1 -- "else" --> b3
   classDef endstep fill:#eef,stroke:#669
   classDef toolstep fill:#efe,stroke:#696
   classDef flowstep fill:#fef6e0,stroke:#b80
   classDef inputstep fill:#f3eefc,stroke:#75a
```
<!-- generated:end -->
