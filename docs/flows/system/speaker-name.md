# SpeakerName

<!-- generated:start -->
**SpeakerName** · `speaker-name` · version 1.0.0 · worker (called by other flows) · steps · shared scope

> Take a picked speaker choice: call the caller by the name given, or put the name question in cargo.speakerQuestion for the caller's next question.

- **Parameters:** 
  - `kind`: The picked choice
  - `name`: The name given
- **Calls:** no other flow
- **Tools:** `set-user-name`
- **Called by:** [validate-otp-code](validate-otp-code.md)

### Steps

```mermaid
flowchart TD
   START(("start"))
   n0["set first, said"]
   START --> n0
   c1{"case"}
   n0 --> c1
   b2[/"tool: set-user-name"/]
   class b2 toolstep
   c1 -- "!!first #124;#124; !cargo.speakerName" --> b2
   b2f["set stored"]
   b2 -- "fails" --> b2f
   c3{"case"}
   b2 --> c3
   b2f --> c3
   c1 -- "else" --> c3
   b4["say: #123;#123;first ? 'Thank you, ' + first + '.' : 'Understood.'#125;#125;"]
   c3 -- "said" --> b4
   DONE(["end (back to caller)"])
   class DONE endstep
   b4 --> DONE
   c3 -- "else" --> DONE
   classDef endstep fill:#eef,stroke:#669
   classDef toolstep fill:#efe,stroke:#696
   classDef flowstep fill:#fef6e0,stroke:#b80
   classDef inputstep fill:#f3eefc,stroke:#75a
```
<!-- generated:end -->
