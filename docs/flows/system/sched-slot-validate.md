# SchedSlotValidate

<!-- generated:start -->
**SchedSlotValidate** · `sched-slot-validate` · version 1.0.0 · worker (called by other flows) · steps · isolated scope

> Take an offered time; LATER moves the offer past the last time offered; another day is read from the reply.

- **Parameters:** 
  - `form`: form
  - `value`: value
  - `reading`: reading
- **Calls:** [sched-read-when](sched-read-when.md) (call)
- **Tools:** none
- **Called by:** nothing (unreachable)

### Steps

```mermaid
flowchart TD
   START(("start"))
   n0["set noop"]
   START --> n0
   c1{"case"}
   n0 --> c1
   b2[["call sched-read-when"]]
   class b2 flowstep
   c1 -- "String(value) === 'another_day' #124;#124; (String(value) === 'later' && !!(r…" --> b2
   n3["set noop"]
   b2 --> n3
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
