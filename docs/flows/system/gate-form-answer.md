# GateFormAnswer

<!-- generated:start -->
**GateFormAnswer** · `gate-form-answer` · version 1.1.0 · worker (called by other flows) · steps · isolated scope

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
   n0["set gate, stay, choices, adds, ranked, params, rank_params"]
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
   n8["set added"]
   b7 --> n8
   c6 -- "else" --> n8
   c9{"case"}
   n8 --> c9
   b10["set assignment_side_effect"]
   c9 -- "added.length" --> b10
   c11{"case"}
   b10 --> c11
   c9 -- "else" --> c11
   b12["set assignment_side_effect"]
   c11 -- "contact && reply && !reply.asks && !reply.key && reply.irrelevant !==…" --> b12
   c13{"case"}
   b12 --> c13
   c11 -- "else" --> c13
   b14["set chain"]
   c13 -- "params.length && reply && !reply.asks && !reply.key && reply.irreleva…" --> b14
   c15{"case"}
   b14 --> c15
   c13 -- "else" --> c15
   b16["set args"]
   c15 -- "chain" --> b16
   c17{"case"}
   b16 --> c17
   c15 -- "else" --> c17
   b18["set assignment_side_effect"]
   c17 -- "args && args.hits.length" --> b18
   DONE(["end (back to caller)"])
   class DONE endstep
   b18 --> DONE
   c17 -- "else" --> DONE
   classDef endstep fill:#eef,stroke:#669
   classDef toolstep fill:#efe,stroke:#696
   classDef flowstep fill:#fef6e0,stroke:#b80
   classDef inputstep fill:#f3eefc,stroke:#75a
```
<!-- generated:end -->
