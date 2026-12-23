# ReadFormResponse

<!-- generated:start -->
**ReadFormResponse** · `read-form-response` · version 1.1.0 · worker (called by other flows) · steps · isolated scope

> Judge the reply to an open question: an answer continues as said, a stray reply is asked again, a question about the question returns to the form, a withdrawal or a new request leaves with saved form progress.

- **Parameters:** 
  - `form`: 
  - `input`: 
- **Calls:** [live-agent-requested](live-agent-requested.md) (reboot)
- **Tools:** none
- **Called by:** [validate-input-batch](validate-input-batch.md)

### Steps

```mermaid
flowchart TD
   START(("start"))
   n0["set gate, ranked"]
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
   c6 -- "!reply #124;#124; !reply.asks && (!!reply.key #124;#124; reply.irrelevant === true)" --> b7
   DONE(["end (back to caller)"])
   class DONE endstep
   b7 --> DONE
   c6 -- "else" --> DONE
   classDef endstep fill:#eef,stroke:#669
   classDef toolstep fill:#efe,stroke:#696
   classDef flowstep fill:#fef6e0,stroke:#b80
   classDef inputstep fill:#f3eefc,stroke:#75a
```
<!-- generated:end -->
