# SchedWhenValidate

<!-- generated:start -->
**SchedWhenValidate** · `sched-when-validate` · version 1.0.0 · worker (called by other flows) · steps · isolated scope

> Read when the customer would like to come; a time with no day keeps the day already asked for; words with no day or time are asked again.

- **Parameters:** 
  - `form`: form
  - `value`: value
- **Calls:** no other flow
- **Tools:** none
- **Called by:** nothing (unreachable)

### Steps

```mermaid
flowchart TD
   START(("start"))
   n0["set pref"]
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
