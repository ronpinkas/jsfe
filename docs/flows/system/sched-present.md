# SchedPresent

<!-- generated:start -->
**SchedPresent** · `sched-present` · version 1.0.0 · worker (called by other flows) · steps · isolated scope

> Tell the customer what the calendar did.

- **Parameters:** 
  - `form`: form
  - `request`: request
  - `result`: result
- **Calls:** no other flow
- **Tools:** none
- **Called by:** nothing (unreachable)

### Steps

```mermaid
flowchart TD
   START(("start"))
   n0["set line, line_es"]
   START --> n0
   n1["say: #123;#123;line#125;#125; #123;#123;anythingElse('en')#125;#125;"]
   n0 --> n1
   DONE(["end (back to caller)"])
   class DONE endstep
   n1 --> DONE
   classDef endstep fill:#eef,stroke:#669
   classDef toolstep fill:#efe,stroke:#696
   classDef flowstep fill:#fef6e0,stroke:#b80
   classDef inputstep fill:#f3eefc,stroke:#75a
```
<!-- generated:end -->
