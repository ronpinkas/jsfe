# SpeakerChoices

<!-- generated:start -->
**SpeakerChoices** · `speaker-choices` · version 1.0.0 · worker (called by other flows) · steps · shared scope

> The reply choices of a question that names the caller from an account, in cargo.speakerChoices: not that person, calling for them, or (once asked) their name.

- **Parameters:** 
  - `named`: The question names the caller from an account
- **Calls:** no other flow
- **Tools:** none
- **Called by:** [validate-otp-code](validate-otp-code.md)

### Steps

```mermaid
flowchart TD
   START(("start"))
   n0["set noop"]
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
