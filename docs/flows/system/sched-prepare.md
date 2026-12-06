# SchedPrepare

<!-- generated:start -->
**SchedPrepare** · `sched-prepare` · version 1.0.0 · worker (called by other flows) · steps · isolated scope

> The exact request for the confirmed booking, move or cancellation, and its read-back.

- **Parameters:** 
  - `form`: form
- **Calls:** no other flow
- **Tools:** none
- **Called by:** nothing (unreachable)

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
