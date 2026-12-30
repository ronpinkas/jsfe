# SchedPrepare

<!-- generated:start -->
**SchedPrepare** · `sched-prepare` · version 1.0.0 · worker (called by other flows) · steps · isolated scope

> The exact request for the confirmed booking, move or cancellation, and its read-back.

- **Parameters:** 
  - `form`: form
- **Calls:** [collect-geocoded-address](collect-geocoded-address.md) (by name), [sched-zip-validate](sched-zip-validate.md) (call), [resume-form](resume-form.md) (reboot)
- **Tools:** none
- **Called by:** nothing (unreachable)

### Steps

```mermaid
flowchart TD
   START(("start"))
   n0["set correction"]
   START --> n0
   c1{"case"}
   n0 --> c1
   b2[["call sched-zip-validate"]]
   class b2 flowstep
   c1 -- "!!correction" --> b2
   c3{"case"}
   b2 --> c3
   c1 -- "else" --> c3
   c4{"case"}
   c3 -- "!!correction" --> c4
   c3 -- "else" --> c4
   b5(["reboot → resume-form"])
   class b5 endstep
   c4 -- "!!correction" --> b5
   n6["set noop"]
   c4 -- "else" --> n6
   DONE(["end (back to caller)"])
   class DONE endstep
   n6 --> DONE
   classDef endstep fill:#eef,stroke:#669
   classDef toolstep fill:#efe,stroke:#696
   classDef flowstep fill:#fef6e0,stroke:#b80
   classDef inputstep fill:#f3eefc,stroke:#75a
```
<!-- generated:end -->
