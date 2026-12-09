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
   n7["set email_choice, email_rank_asked, email_rank_offers, email_rank_reply, …"]
   c4 -- "else" --> n7
   c8{"case"}
   n7 --> c8
   c9{"case"}
   c8 -- "email_ranked" --> c9
   c8 -- "else" --> c9
   b10(["dispatch: intent detection"])
   class b10 endstep
   c9 -- "email_ranked && !!email_state.on_file" --> b10
   c11{"case"}
   c9 -- "else" --> c11
   b12(["dispatch: intent detection"])
   class b12 endstep
   c11 -- "email_ranked && !email_state.on_file" --> b12
   n13["set email_choice, email_found"]
   c11 -- "else" --> n13
   c14{"case"}
   n13 --> c14
   c15{"case"}
   c14 -- "!email_found && !email_choice && !!emailWithoutEnding(email_raw)" --> c15
   c14 -- "else" --> c15
   b16(["replace → ask-email"])
   class b16 endstep
   c15 -- "!email_found && !!email_state.ending" --> b16
   n17["set email_spelling"]
   c15 -- "else" --> n17
   c18{"case"}
   n17 --> c18
   c19{"case"}
   c18 -- "email_spelling" --> c19
   c18 -- "else" --> c19
   b20(["replace → ask-email"])
   class b20 endstep
   c19 -- "email_spelling" --> b20
   n21["set email_new, email_readback, email_readback_es"]
   c19 -- "else" --> n21
   c22{"case"}
   n21 --> c22
   b23[["call collect-service-answer"]]
   class b23 flowstep
   c22 -- "email_new" --> b23
   n24["set email_corrected"]
   b23 --> n24
   c22 -- "else" --> n24
   c25{"case"}
   n24 --> c25
   c26{"case"}
   c25 -- "!!email_corrected" --> c26
   c25 -- "else" --> c26
   b27(["replace → ask-email"])
   class b27 endstep
   c26 -- "!!email_corrected" --> b27
   n28["set email_rb_pick, email_rb_asked, email_rb_offers, email_rb_reply"]
   c26 -- "else" --> n28
   c29{"case"}
   n28 --> c29
   b30(["dispatch: intent detection"])
   class b30 endstep
   c29 -- "email_new && !email_rb_pick && /[a-záéíóúüñ]/i.test(String(cargo.serv…" --> b30
   n31["set email_rb_pick"]
   c29 -- "else" --> n31
   c32{"case"}
   n31 --> c32
   b33["set email_found"]
   c32 -- "email_new && email_rb_pick !== 'yes'" --> b33
   c34{"case"}
   b33 --> c34
   c32 -- "else" --> c34
   c35{"case"}
   c34 -- "!!email_found" --> c35
   c34 -- "else" --> c35
   b36(["end (back to caller)"])
   class b36 endstep
   c35 -- "!!email_found" --> b36
   c37{"case"}
   c35 -- "else" --> c37
   n38["set noop"]
   c37 -- "email_choice === 'another' && !!email_state.on_file" --> n38
   c37 -- "else" --> n38
   c39{"case"}
   n38 --> c39
   b40(["replace → ask-email"])
   class b40 endstep
   c39 -- "email_state.attempt#lt;2" --> b40
   n41["set noop"]
   c39 -- "else" --> n41
   DONE(["end (back to caller)"])
   class DONE endstep
   n41 --> DONE
   classDef endstep fill:#eef,stroke:#669
   classDef toolstep fill:#efe,stroke:#696
   classDef flowstep fill:#fef6e0,stroke:#b80
   classDef inputstep fill:#f3eefc,stroke:#75a
```
<!-- generated:end -->
