# AddressCheckDeclined

<!-- generated:start -->
**AddressCheckDeclined** · `address-check-declined` · version 1.0.0 · worker (called by other flows) · steps · isolated scope

> NO to Google's version of the address: ask that part again once; the next answer is kept as given.

- **Parameters:** 
  - `form`: form
  - `input`: input
  - `value`: value
  - `reading`: reading
- **Calls:** no other flow
- **Tools:** none
- **Called by:** [address-street-validate](address-street-validate.md) (by name)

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
