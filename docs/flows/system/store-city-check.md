# StoreCityCheck

<!-- generated:start -->
**StoreCityCheck** · `store-city-check` · version 1.0.0 · worker (called by other flows) · steps · isolated scope

> Ask "Did you mean <store city>?" about a place that sounds like a store city and is far from every store.

- **Parameters:** 
  - `form`: form
  - `reading`: reading
- **Calls:** [nearby-sound-alikes](nearby-sound-alikes.md) (call), [store-city-declined](store-city-declined.md) (by name)
- **Tools:** none
- **Called by:** [shopify-ql-product-city-validate](../shopify/shopify-ql-product-city-validate.md) (shopify)

### Steps

```mermaid
flowchart TD
   START(("start"))
   n0["set asked, country"]
   START --> n0
   c1{"case"}
   n0 --> c1
   b2[["call nearby-sound-alikes"]]
   class b2 flowstep
   c1 -- "!!asked" --> b2
   n3["set noop"]
   b2 --> n3
   c1 -- "else" --> n3
   DONE(["end (back to caller)"])
   class DONE endstep
   n3 --> DONE
   classDef endstep fill:#eef,stroke:#669
   classDef toolstep fill:#efe,stroke:#696
   classDef flowstep fill:#fef6e0,stroke:#b80
   classDef inputstep fill:#f3eefc,stroke:#75a
```
<!-- generated:end -->
