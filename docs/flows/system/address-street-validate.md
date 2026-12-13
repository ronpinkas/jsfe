# AddressStreetValidate

<!-- generated:start -->
**AddressStreetValidate** · `address-street-validate` · version 1.0.0 · worker (called by other flows) · steps · isolated scope

> Validate a proposed street against its ZIP; retain unverified wording when geocoding is inconclusive.

- **Parameters:** 
  - `form`: form
  - `value`: value
  - `values`: values
  - `reading`: reading
- **Calls:** [address-check-declined](address-check-declined.md) (by name)
- **Tools:** `geocode-street`, `validate-address`
- **Called by:** [collect-geocoded-address](collect-geocoded-address.md) (validator)

### Steps

```mermaid
flowchart TD
   START(("start"))
   n0["set value"]
   START --> n0
   c1{"case"}
   n0 --> c1
   c2{"case"}
   c1 -- "!/^\d#123;1,6#125;\s+(?:\d#123;1,3#125;(?:st#124;nd#124;rd#124;th)?\s+)?[A-Za-z\xC0-\xFF]/i.test(…" --> c2
   c1 -- "else" --> c2
   b3(["end (back to caller)"])
   class b3 endstep
   c2 -- "!/^\d#123;1,6#125;\s+(?:\d#123;1,3#125;(?:st#124;nd#124;rd#124;th)?\s+)?[A-Za-z\xC0-\xFF]/i.test(…" --> b3
   n4["set components, held"]
   c2 -- "else" --> n4
   c5{"case"}
   n4 --> c5
   b6[/"tool: geocode-street"/]
   class b6 toolstep
   c5 -- "!held" --> b6
   b6f["set result"]
   b6 -- "fails" --> b6f
   c7{"case"}
   b6 --> c7
   b6f --> c7
   c5 -- "else" --> c7
   b8["set location"]
   c7 -- "!held" --> b8
   c9{"case"}
   b8 --> c9
   c7 -- "else" --> c9
   n10["set unit, line"]
   c9 -- "!held" --> n10
   c9 -- "else" --> n10
   c11{"case"}
   n10 --> c11
   b12[/"tool: validate-address"/]
   class b12 toolstep
   c11 -- "!held" --> b12
   b12f["set checked"]
   b12 -- "fails" --> b12f
   n13["set verdict"]
   b12 --> n13
   b12f --> n13
   c11 -- "else" --> n13
   DONE(["end (back to caller)"])
   class DONE endstep
   n13 --> DONE
   classDef endstep fill:#eef,stroke:#669
   classDef toolstep fill:#efe,stroke:#696
   classDef flowstep fill:#fef6e0,stroke:#b80
   classDef inputstep fill:#f3eefc,stroke:#75a
```
<!-- generated:end -->
