# SchedSlotValidate

<!-- generated:start -->
**SchedSlotValidate** · `sched-slot-validate` · version 1.0.0 · worker (called by other flows) · steps · isolated scope

> Take an offered time; LATER moves the offer past the last time offered.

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
