# AddressUnitValidate

<!-- generated:start -->
**AddressUnitValidate** · `address-unit-validate` · version 1.0.0 · worker (called by other flows) · steps · isolated scope

> Refuse a unit answer that is not a unit; check the address with its unit when Google checked the street.

- **Parameters:** 
  - `form`: form
  - `value`: value
  - `values`: values
- **Calls:** no other flow
- **Tools:** `validate-address`
- **Called by:** [collect-geocoded-address](collect-geocoded-address.md) (validator)

### Steps

```mermaid
flowchart TD
   START(("start"))
   n0["set pre, line, rid"]
   START --> n0
   c1{"case"}
   n0 --> c1
   b2[/"tool: validate-address"/]
   class b2 toolstep
   c1 -- "pre.check === true && !pre.known" --> b2
   b2f["set checked"]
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
