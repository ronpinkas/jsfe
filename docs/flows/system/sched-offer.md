# SchedOffer

<!-- generated:start -->
**SchedOffer** · `sched-offer` · version 1.0.0 · worker (called by other flows) · steps · isolated scope

> Before each time question: read the busy times (unless the customer's time is accepted) and offer up to three open times.

- **Parameters:** 
  - `form`: form
  - `input`: input
- **Calls:** no other flow
- **Tools:** `iag:calendar`
- **Called by:** nothing (unreachable)

### Steps

```mermaid
flowchart TD
   START(("start"))
   n0["set cfg, d, svc, vals, cals, keys, days"]
   START --> n0
   c1{"case"}
   n0 --> c1
   b2[/"tool: iag:calendar"/]
   class b2 toolstep
   c1 -- "svc.avail !== 'accept' && cals.length #gt; 0" --> b2
   b2f["set busy"]
   b2 -- "fails" --> b2f
   n3["set slots"]
   b2 --> n3
   b2f --> n3
   c1 -- "else" --> n3
   c4{"case"}
   n3 --> c4
   DONE(["end (back to caller)"])
   class DONE endstep
   c4 -- "svc.avail !== 'accept' && cals.length #gt; 0 && !Array.isArray(busy)" --> DONE
   c4 -- "else" --> DONE
   classDef endstep fill:#eef,stroke:#669
   classDef toolstep fill:#efe,stroke:#696
   classDef flowstep fill:#fef6e0,stroke:#b80
   classDef inputstep fill:#f3eefc,stroke:#75a
```
<!-- generated:end -->
