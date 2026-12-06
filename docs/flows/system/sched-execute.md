# SchedExecute

<!-- generated:start -->
**SchedExecute** · `sched-execute` · version 1.0.0 · worker (called by other flows) · steps · isolated scope

> Send the confirmed request to the tenant's calendar once; no answer is an unknown result, never a retry.

- **Parameters:** 
  - `request`: request
- **Calls:** no other flow
- **Tools:** `iag:calendar`
- **Called by:** nothing (unreachable)

### Steps

```mermaid
flowchart TD
   START(("start"))
   n0["set noop"]
   START --> n0
   n1[/"tool: iag:calendar"/]
   class n1 toolstep
   n0 --> n1
   n1f["set reply"]
   n1 -- "fails" --> n1f
   n2["set noop"]
   n1 --> n2
   n1f --> n2
   DONE(["end (back to caller)"])
   class DONE endstep
   n2 --> DONE
   classDef endstep fill:#eef,stroke:#669
   classDef toolstep fill:#efe,stroke:#696
   classDef flowstep fill:#fef6e0,stroke:#b80
   classDef inputstep fill:#f3eefc,stroke:#75a
```
<!-- generated:end -->
