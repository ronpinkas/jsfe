# SchedAgainValidate

<!-- generated:start -->
**SchedAgainValidate** · `sched-again-validate` · version 1.0.0 · worker (called by other flows) · steps · isolated scope

> A customer who already has this service booked: change that visit, or book another.

- **Parameters:** 
  - `form`: form
  - `value`: value
  - `reading`: reading
- **Calls:** {{change_form}} (reboot), [sched-stop](sched-stop.md) (reboot)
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
   n2["set when_said"]
   c1 -- "String(value) === 'change'" --> n2
   c1 -- "else" --> n2
   c3{"case"}
   n2 --> c3
   b4(["reboot → #123;#123;change_form#125;#125;"])
   class b4 endstep
   c3 -- "String(value) === 'change'" --> b4
   n5["set stop_message, stop_message_es, stop_outcome, stop_reason"]
   c3 -- "else" --> n5
   c6{"case"}
   n5 --> c6
   b7(["reboot → sched-stop"])
   class b7 endstep
   c6 -- "['change','none'].indexOf(String(value)) #gt;= 0" --> b7
   n8["set noop"]
   c6 -- "else" --> n8
   DONE(["end (back to caller)"])
   class DONE endstep
   n8 --> DONE
   classDef endstep fill:#eef,stroke:#669
   classDef toolstep fill:#efe,stroke:#696
   classDef flowstep fill:#fef6e0,stroke:#b80
   classDef inputstep fill:#f3eefc,stroke:#75a
```
<!-- generated:end -->
