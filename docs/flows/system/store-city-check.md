# StoreCityCheck

<!-- generated:start -->
**StoreCityCheck** · `store-city-check` · version 1.0.0 · worker (called by other flows) · steps · isolated scope

> Ask about a place that sounds like a store city and is far from every store.

- **Parameters:** 
  - `form`: form
  - `reading`: reading
- **Calls:** [store-city-declined](store-city-declined.md) (by name)
- **Tools:** `geocode-street`
- **Called by:** [shopify-ql-product-city-validate](../shopify/shopify-ql-product-city-validate.md) (shopify)

### Steps

```mermaid
flowchart TD
   START(("start"))
   n0["set candidate, components"]
   START --> n0
   c1{"case"}
   n0 --> c1
   b2[/"tool: geocode-street"/]
   class b2 toolstep
   c1 -- "!!candidate" --> b2
   b2f["set place"]
   b2 -- "fails" --> b2f
   n3["set noop"]
   b2 --> n3
   b2f --> n3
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
