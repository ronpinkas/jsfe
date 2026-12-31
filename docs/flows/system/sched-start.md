# SchedStart

<!-- generated:start -->
**SchedStart** · `sched-start` · version 1.0.0 · worker (called by other flows) · steps · isolated scope

> Keep the settings the form passes and load the service it books; a service the tenant does not offer ends the form.

- **Parameters:** 
  - `form`: form
  - `service`: service
  - `op`: op
  - `settings`: settings
- **Calls:** [sched-stop](sched-stop.md) (reboot)
- **Tools:** `iag:calendar`
- **Called by:** nothing (unreachable)

### Steps

```mermaid
flowchart TD
   START(("start"))
   n0["set ok, stop_message, stop_message_es, stop_outcome, stop_reason"]
   START --> n0
   c1{"case"}
   n0 --> c1
   b2(["reboot → sched-stop"])
   class b2 endstep
   c1 -- "!ok" --> b2
   n3["set look"]
   c1 -- "else" --> n3
   c4{"case"}
   n3 --> c4
   b5[/"tool: iag:calendar"/]
   class b5 toolstep
   c4 -- "look" --> b5
   b5f["set found"]
   b5 -- "fails" --> b5f
   c6{"case"}
   b5 --> c6
   b5f --> c6
   c4 -- "else" --> c6
   c7{"case"}
   c6 -- "look && op === 'book'" --> c7
   c6 -- "else" --> c7
   DONE(["end (back to caller)"])
   class DONE endstep
   c7 -- "look && op === 'move'" --> DONE
   c7 -- "else" --> DONE
   classDef endstep fill:#eef,stroke:#669
   classDef toolstep fill:#efe,stroke:#696
   classDef flowstep fill:#fef6e0,stroke:#b80
   classDef inputstep fill:#f3eefc,stroke:#75a
```
<!-- generated:end -->
