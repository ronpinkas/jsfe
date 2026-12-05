# AddressStreetAccepted

<!-- generated:start -->
**AddressStreetAccepted** · `address-street-accepted` · version 1.0.0 · worker (called by other flows) · steps · isolated scope

> After the street: the city Google named fills a missing city; otherwise the city is asked.

- **Parameters:** 
  - `form`: form
  - `input`: input
  - `value`: value
- **Calls:** no other flow
- **Tools:** none
- **Called by:** [collect-geocoded-address](collect-geocoded-address.md) (after)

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
