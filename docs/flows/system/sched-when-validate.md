# SchedWhenValidate

<!-- generated:start -->
**SchedWhenValidate** · `sched-when-validate` · version 1.0.0 · worker (called by other flows) · steps · isolated scope

> Read when the customer would like to come; a time with no day keeps the day already asked for; words with no day or time are asked again.

- **Parameters:** 
  - `form`: form
  - `value`: value
- **Calls:** [sched-read-when](sched-read-when.md) (call)
- **Tools:** none
- **Called by:** nothing (unreachable)

### Steps

```mermaid
flowchart TD
   START(("start"))
   n0["set noop"]
   START --> n0
   n1[["call sched-read-when"]]
   class n1 flowstep
   n0 --> n1
   n2["set noop"]
   n1 --> n2
   DONE(["end (back to caller)"])
   class DONE endstep
   n2 --> DONE
   classDef endstep fill:#eef,stroke:#669
   classDef toolstep fill:#efe,stroke:#696
   classDef flowstep fill:#fef6e0,stroke:#b80
   classDef inputstep fill:#f3eefc,stroke:#75a
```
<!-- generated:end -->
