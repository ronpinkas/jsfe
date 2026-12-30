# SchedReadWhen

<!-- generated:start -->
**SchedReadWhen** · `sched-read-when` · version 1.0.0 · worker (called by other flows) · steps · isolated scope

> Read when the customer would like to come: every word read, or the day, week or month the ranker picks.

- **Parameters:** 
  - `form`: form
  - `value`: value
- **Calls:** no other flow
- **Tools:** none
- **Called by:** [sched-when-validate](sched-when-validate.md), [sched-slot-validate](sched-slot-validate.md)

### Steps

```mermaid
flowchart TD
   START(("start"))
   n0["set zone, context, pref, options, ranked"]
   START --> n0
   c1{"case"}
   n0 --> c1
   b2(["dispatch: intent detection"])
   class b2 endstep
   c1 -- "!pref && !!value && ranked.length #gt; 0" --> b2
   n3["set noop"]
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
