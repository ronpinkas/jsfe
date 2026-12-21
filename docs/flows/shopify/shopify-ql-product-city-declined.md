# ShopifyQLProductCityDeclined

<!-- generated:start -->
**ShopifyQLProductCityDeclined** · `shopify-ql-product-city-declined` · worker (called by other flows) · steps

> NO to the store city the caller's place sounded like: the caller's own words are searched, as said.

- **Parameters:** 
  - `form`: form
  - `input`: input
  - `value`: value
  - `reading`: reading
- **Calls:** no other flow
- **Tools:** none
- **Called by:** [shopify-ql-product-city-validate](shopify-ql-product-city-validate.md) (by name)

### Steps

```mermaid
flowchart TD
   START(("start"))
   n0["set noop"]
   START --> n0
   DONE(["end (back to caller)"])
   class DONE endstep
   n0 --> DONE
   classDef endstep fill:#eef,stroke:#669
   classDef toolstep fill:#efe,stroke:#696
   classDef flowstep fill:#fef6e0,stroke:#b80
   classDef inputstep fill:#f3eefc,stroke:#75a
```
<!-- generated:end -->
