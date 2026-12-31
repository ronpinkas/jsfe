# SchedStop

<!-- generated:start -->
**SchedStop** · `sched-stop` · version 1.0.0 · worker (called by other flows) · steps · isolated scope

> Say why scheduling cannot go on here, and end.

- **Parameters:** 
  - `message`: message
  - `message_es`: message_es
  - `outcome`: outcome
  - `reason`: reason
- **Calls:** no other flow
- **Tools:** none
- **Called by:** [sched-start](sched-start.md), [sched-find](sched-find.md), [sched-again-validate](sched-again-validate.md)

### Steps

```mermaid
flowchart TD
   START(("start"))
   n0["set noop"]
   START --> n0
   n1["say: #123;#123;message#125;#125; #123;#123;anythingElse('en')#125;#125;"]
   n0 --> n1
   n2(["end (back to caller)"])
   class n2 endstep
   n1 --> n2
   classDef endstep fill:#eef,stroke:#669
   classDef toolstep fill:#efe,stroke:#696
   classDef flowstep fill:#fef6e0,stroke:#b80
   classDef inputstep fill:#f3eefc,stroke:#75a
```
<!-- generated:end -->
