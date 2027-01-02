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
   n0["set email_state, email_stay, email_profiles, email_question, email_questi…"]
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
   c9 -- "email_ranked && email_rank_offers.length #gt; 0" --> b10
   c11{"case"}
   c9 -- "else" --> c11
   b12(["dispatch: intent detection"])
   class b12 endstep
   c11 -- "email_ranked && !email_rank_offers.length" --> b12
   n13["set email_choice"]
   c11 -- "else" --> n13
   c14{"case"}
   n13 --> c14
   b15(["reboot → live-agent-requested"])
   class b15 endstep
   c14 -- "email_choice === '__agent'" --> b15
   c16{"case"}
   c14 -- "else" --> c16
   c17{"case"}
   c16 -- "email_stay && email_ranked && !email_choice" --> c17
   c16 -- "else" --> c17
   b18(["replace → ask-email"])
   class b18 endstep
   c17 -- "email_stay && email_ranked && !email_choice" --> b18
   n19["set email_found"]
   c17 -- "else" --> n19
   c20{"case"}
   n19 --> c20
   c21{"case"}
   c20 -- "!email_found && !email_choice && !!emailWithoutEnding(email_raw)" --> c21
   c20 -- "else" --> c21
   b22(["replace → ask-email"])
   class b22 endstep
   c21 -- "!email_found && !!email_state.ending" --> b22
   n23["set email_spelling"]
   c21 -- "else" --> n23
   c24{"case"}
   n23 --> c24
   c25{"case"}
   c24 -- "email_spelling" --> c25
   c24 -- "else" --> c25
   b26(["replace → ask-email"])
   class b26 endstep
   c25 -- "email_spelling" --> b26
   n27["set email_new, email_readback, email_readback_es"]
   c25 -- "else" --> n27
   c28{"case"}
   n27 --> c28
   b29[["call collect-service-answer"]]
   class b29 flowstep
   c28 -- "email_new" --> b29
   n30["set email_corrected"]
   b29 --> n30
   c28 -- "else" --> n30
   c31{"case"}
   n30 --> c31
   c32{"case"}
   c31 -- "!!email_corrected" --> c32
   c31 -- "else" --> c32
   b33(["replace → ask-email"])
   class b33 endstep
   c32 -- "!!email_corrected" --> b33
   n34["set email_rb_pick, email_rb_asked, email_rb_offers, email_rb_reply"]
   c32 -- "else" --> n34
   c35{"case"}
   n34 --> c35
   b36(["dispatch: intent detection"])
   class b36 endstep
   c35 -- "email_new && !email_rb_pick && /[a-záéíóúüñ]/i.test(String(cargo.serv…" --> b36
   n37["set email_rb_pick"]
   c35 -- "else" --> n37
   c38{"case"}
   n37 --> c38
   b39(["reboot → live-agent-requested"])
   class b39 endstep
   c38 -- "email_new && email_rb_pick === '__agent'" --> b39
   c40{"case"}
   c38 -- "else" --> c40
   c41{"case"}
   c40 -- "email_stay && email_new && !email_rb_pick && !!email_rb_reply" --> c41
   c40 -- "else" --> c41
   b42(["replace → ask-email"])
   class b42 endstep
   c41 -- "email_stay && email_new && !email_rb_pick && !!email_rb_reply" --> b42
   c43{"case"}
   c41 -- "else" --> c43
   b44["set email_found"]
   c43 -- "email_new && email_rb_pick !== 'yes'" --> b44
   c45{"case"}
   b44 --> c45
   c43 -- "else" --> c45
   c46{"case"}
   c45 -- "!!email_found" --> c46
   c45 -- "else" --> c46
   b47(["end (back to caller)"])
   class b47 endstep
   c46 -- "!!email_found" --> b47
   c48{"case"}
   c46 -- "else" --> c48
   n49["set noop"]
   c48 -- "email_choice === 'another' && !!email_state.on_file" --> n49
   c48 -- "else" --> n49
   c50{"case"}
   n49 --> c50
   b51(["replace → ask-email"])
   class b51 endstep
   c50 -- "email_state.attempt#lt;2" --> b51
   n52["set noop"]
   c50 -- "else" --> n52
   DONE(["end (back to caller)"])
   class DONE endstep
   n52 --> DONE
   classDef endstep fill:#eef,stroke:#669
   classDef toolstep fill:#efe,stroke:#696
   classDef flowstep fill:#fef6e0,stroke:#b80
   classDef inputstep fill:#f3eefc,stroke:#75a
```
<!-- generated:end -->
