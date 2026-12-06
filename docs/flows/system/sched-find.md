# SchedFind

<!-- generated:start -->
**SchedFind** · `sched-find` · version 1.0.0 · worker (called by other flows) · steps · isolated scope

> Before the booking question: prove who the customer is (a one-time code unless their own number identifies them), then list their upcoming bookings.

- **Parameters:** 
  - `form`: form
  - `input`: input
- **Calls:** [authenticate-user](authenticate-user.md) (call), [sched-stop](sched-stop.md) (reboot)
- **Tools:** `iag:calendar`
- **Called by:** nothing (unreachable)

### Steps

```mermaid
flowchart TD
   START(("start"))
   n0["set noop"]
   START --> n0
   c1{"case"}
   n0 --> c1
   b2[["call authenticate-user"]]
   class b2 flowstep
   c1 -- "!(['voice','sms','whatsapp'].indexOf(cargo.channel) #gt;= 0) && cargo.ot…" --> b2
   c3{"case"}
   b2 --> c3
   c1 -- "else" --> c3
   b4[/"tool: iag:calendar"/]
   class b4 toolstep
   c3 -- "['voice','sms','whatsapp'].indexOf(cargo.channel) #gt;= 0 #124;#124; cargo.otpVe…" --> b4
   b4f["set found"]
   b4 -- "fails" --> b4f
   n5["set stop_message, stop_message_es, stop_outcome, stop_reason"]
   b4 --> n5
   b4f --> n5
   c3 -- "else" --> n5
   c6{"case"}
   n5 --> c6
   b7(["reboot → sched-stop"])
   class b7 endstep
   c6 -- "cargo.forms[form].data.no_bookings" --> b7
   DONE(["end (back to caller)"])
   class DONE endstep
   c6 -- "else" --> DONE
   classDef endstep fill:#eef,stroke:#669
   classDef toolstep fill:#efe,stroke:#696
   classDef flowstep fill:#fef6e0,stroke:#b80
   classDef inputstep fill:#f3eefc,stroke:#75a
```
<!-- generated:end -->
