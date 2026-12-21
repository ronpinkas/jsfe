# NearbySoundAlikes

<!-- generated:start -->
**NearbySoundAlikes** · `nearby-sound-alikes` · version 1.0.0 · worker (called by other flows) · steps · isolated scope

> The known places (anchors) a heard place name may really be: those it sounds like, when it is far from every anchor or is no place at all.

- **Parameters:** 
  - `search`: The place name as heard
  - `anchors`: Known places: [{name, lat, lon}]
  - `country`: Two-letter country to locate the name in; any when empty
  - `far_miles`: How far from every anchor the place must be; 25 when not given
- **Calls:** no other flow
- **Tools:** `geocode-street`
- **Called by:** [store-city-check](store-city-check.md)

### Steps

```mermaid
flowchart TD
   START(("start"))
   n0["set alike, components"]
   START --> n0
   c1{"case"}
   n0 --> c1
   b2[/"tool: geocode-street"/]
   class b2 toolstep
   c1 -- "alike.length #gt; 0" --> b2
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
