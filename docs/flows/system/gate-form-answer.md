# GateFormAnswer

<!-- generated:start -->
**GateFormAnswer** · `gate-form-answer` · version 1.0.0 · worker (called by other flows) · steps · isolated scope

> Judge an unconfirmed answer with the reply ranker before the form accepts or refuses it.

- **Parameters:** 
  - `form`: 
  - `input`: 
  - `contact`: The reply, when a phone or an email must be extracted from it
- **Calls:** [live-agent-requested](live-agent-requested.md) (reboot)
- **Tools:** none
- **Called by:** [validate-input-batch](validate-input-batch.md)

### Steps

```mermaid
flowchart TD
   START(("start"))
   n0["set gate, stay, choices, ranked, rank_params"]
   START --> n0
   n1(["dispatch: intent detection"])
   class n1 endstep
   n0 --> n1
   c2{"case"}
   b3(["reboot → live-agent-requested"])
   class b3 endstep
   c2 -- "reply && reply.key === '__agent'" --> b3
   c4{"case"}
   c2 -- "else" --> c4
   b5["set assignment_side_effect"]
   c4 -- "reply && reply.asks === true" --> b5
   c6{"case"}
   b5 --> c6
   c4 -- "else" --> c6
   b7["set assignment_side_effect"]
   c6 -- "!reply #124;#124; !reply.asks && (!!reply.key #124;#124; reply.irrelevant === true #124;#124;…" --> b7
   c8{"case"}
   b7 --> c8
   c6 -- "else" --> c8
   b9["set assignment_side_effect"]
   c8 -- "contact && reply && !reply.asks && !reply.key && reply.irrelevant !==…" --> b9
   DONE(["end (back to caller)"])
   class DONE endstep
   b9 --> DONE
   c8 -- "else" --> DONE
   classDef endstep fill:#eef,stroke:#669
   classDef toolstep fill:#efe,stroke:#696
   classDef flowstep fill:#fef6e0,stroke:#b80
   classDef inputstep fill:#f3eefc,stroke:#75a
```
<!-- generated:end -->
