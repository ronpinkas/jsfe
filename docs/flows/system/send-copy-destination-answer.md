# SendCopyDestinationAnswer

<!-- generated:start -->
**SendCopyDestinationAnswer** · `send-copy-destination-answer` · version 1.0.0 · worker (called by other flows) · steps · shared scope

> Worker: answer_key 'email' when the answer holds an email address, 'text' when it is a phone number, else nothing.

- **Parameters:** 
  - `answer`: The answer
- **Calls:** no other flow
- **Tools:** none
- **Called by:** [send-copy](send-copy.md) (answer_precheck of ask-choice, answer_precheck)

### Steps

```mermaid
flowchart TD
   START(("start"))
   n0["set answer_key"]
   START --> n0
   DONE(["end (back to caller)"])
   class DONE endstep
   n0 --> DONE
   classDef endstep fill:#eef,stroke:#669
   classDef toolstep fill:#efe,stroke:#696
   classDef flowstep fill:#fef6e0,stroke:#b80
   classDef inputstep fill:#f3eefc,stroke:#75a
```
<!-- generated:end -->
