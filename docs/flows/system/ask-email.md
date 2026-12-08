# AskEmail

<!-- generated:start -->
**AskEmail** · `ask-email` · version 1.0.0 · worker (called by other flows) · steps · isolated scope

> Collect an email through shared FORM matching, retaining field-specific spelling and readback behavior.

- **Parameters:** 
  - `question`: English email question
  - `question_es`: Spanish email question
  - `on_file`: Known email offered by OK
  - `attempt`: Retry attempt
  - `why`: invalid, retry or more
  - `confirm`: Read back a caller-supplied known address
  - `parent_form`: Owning task FORM instance
  - `email_state`: Internal field protocol state
- **Calls:** [collect-service-answer](collect-service-answer.md) (call), [live-agent-requested](live-agent-requested.md) (reboot), [contact-support](contact-support.md) (reboot), [ask-email](ask-email.md) (replace)
- **Tools:** none
- **Called by:** [ask-email](ask-email.md), [send-copy](send-copy.md)

### Steps

```mermaid
flowchart TD
   START(("start"))
   n0["set email_state, email_profiles, email_question, email_question_es"]
   START --> n0
   c1{"case"}
   n0 --> c1
   b2[["call collect-service-answer"]]
   class b2 flowstep
   c1 -- "!email_state.readback" --> b2
   n3["set email_raw"]
   b2 --> n3
   c1 -- "else" --> n3
   c4{"case"}
   n3 --> c4
   b5(["reboot → live-agent-requested"])
   class b5 endstep
   c4 -- "isAgentRequest(email_raw)" --> b5
   b6(["reboot → contact-support"])
   class b6 endstep
   c4 -- "isExitRequest(email_raw)" --> b6
   n7["set email_choice"]
   c4 -- "else" --> n7
   c8{"case"}
   n7 --> c8
   c9{"case"}
   c8 -- "!email_choice && !readEmail(email_raw) && isOtherRequest(email_raw,'e…" --> c9
   c8 -- "else" --> c9
   b10(["dispatch: intent detection"])
   class b10 endstep
   c9 -- "!email_choice && !readEmail(email_raw) && isOtherRequest(email_raw,'e…" --> b10
   n11["set email_found"]
   c9 -- "else" --> n11
   c12{"case"}
   n11 --> c12
   c13{"case"}
   c12 -- "!email_found && !email_choice && !!emailWithoutEnding(email_raw)" --> c13
   c12 -- "else" --> c13
   b14(["replace → ask-email"])
   class b14 endstep
   c13 -- "!email_found && !!email_state.ending" --> b14
   n15["set email_spelling"]
   c13 -- "else" --> n15
   c16{"case"}
   n15 --> c16
   c17{"case"}
   c16 -- "email_spelling" --> c17
   c16 -- "else" --> c17
   b18(["replace → ask-email"])
   class b18 endstep
   c17 -- "email_spelling" --> b18
   n19["set email_new, email_readback, email_readback_es"]
   c17 -- "else" --> n19
   c20{"case"}
   n19 --> c20
   b21[["call collect-service-answer"]]
   class b21 flowstep
   c20 -- "email_new" --> b21
   n22["set email_corrected"]
   b21 --> n22
   c20 -- "else" --> n22
   c23{"case"}
   n22 --> c23
   c24{"case"}
   c23 -- "!!email_corrected" --> c24
   c23 -- "else" --> c24
   b25(["replace → ask-email"])
   class b25 endstep
   c24 -- "!!email_corrected" --> b25
   c26{"case"}
   c24 -- "else" --> c26
   c27{"case"}
   c26 -- "email_new && isOtherRequest(cargo.serviceAnswer.raw,'email') && !pick…" --> c27
   c26 -- "else" --> c27
   b28(["dispatch: intent detection"])
   class b28 endstep
   c27 -- "email_new && isOtherRequest(cargo.serviceAnswer.raw,'email') && !pick…" --> b28
   c29{"case"}
   c27 -- "else" --> c29
   b30["set email_found"]
   c29 -- "email_new && pickChoice(cargo.serviceAnswer.raw,[#123;key:'no',phrases:['…" --> b30
   c31{"case"}
   b30 --> c31
   c29 -- "else" --> c31
   c32{"case"}
   c31 -- "!!email_found" --> c32
   c31 -- "else" --> c32
   b33(["end (back to caller)"])
   class b33 endstep
   c32 -- "!!email_found" --> b33
   c34{"case"}
   c32 -- "else" --> c34
   n35["set noop"]
   c34 -- "email_choice === 'another' && !!email_state.on_file" --> n35
   c34 -- "else" --> n35
   c36{"case"}
   n35 --> c36
   b37(["replace → ask-email"])
   class b37 endstep
   c36 -- "email_state.attempt#lt;2" --> b37
   n38["set noop"]
   c36 -- "else" --> n38
   DONE(["end (back to caller)"])
   class DONE endstep
   n38 --> DONE
   classDef endstep fill:#eef,stroke:#669
   classDef toolstep fill:#efe,stroke:#696
   classDef flowstep fill:#fef6e0,stroke:#b80
   classDef inputstep fill:#f3eefc,stroke:#75a
```
<!-- generated:end -->
