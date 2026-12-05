# AddressFormValidate

<!-- generated:start -->
**AddressFormValidate** · `address-form-validate` · version 1.0.0 · worker (called by other flows) · steps · isolated scope

> The whole address: a card that left the unit blank on a building with units is asked it once.

- **Parameters:** 
  - `form`: form
  - `values`: values
- **Calls:** no other flow
- **Tools:** none
- **Called by:** [collect-geocoded-address](collect-geocoded-address.md)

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
