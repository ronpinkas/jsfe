# OtpTextUndeliverable

<!-- generated:start -->
**OtpTextUndeliverable** · `otp-text-undeliverable` · version 1.1.0 · worker (called by other flows) · steps

> Worker for authenticate-user: the number cannot receive texts; ask for an email or a mobile number. The question is a form question (collect-service-answer): the answer is kept as spoken, so an email with digits in it is never reduced to its digits.

- **Parameters:** 
  - `note`: 'international' when asked again after a number outside the US and Canada: the question says codes reach only US and Canadian numbers
- **Calls:** [collect-service-answer](collect-service-answer.md) (call), [authenticate-user](authenticate-user.md) (replace), [live-agent-requested](live-agent-requested.md) (reboot), {{cargo.authCancelFlow || 'contact-support'}} (reboot), [otp-text-undeliverable](otp-text-undeliverable.md) (replace)
- **Tools:** none
- **Called by:** [otp-send-failed](otp-send-failed.md), [otp-text-undeliverable](otp-text-undeliverable.md)

### Steps

```mermaid
flowchart TD
   START(("start"))
   n0["set undeliverable_last4, other_contact_question, other_contact_question_es"]
   START --> n0
   n1[["call collect-service-answer"]]
   class n1 flowstep
   n0 --> n1
   n2["set user_choice, choice_digits, choice_email, cell_number, email, choice_…"]
   n1 --> n2
   c3{"case"}
   n2 --> c3
   b4(["dispatch: intent detection"])
   class b4 endstep
   c3 -- "/[^\W\d_]/.test(user_choice) && !(choice_email && validateEmail(choic…" --> b4
   c5{"case"}
   c3 -- "else" --> c5
   b6(["replace → authenticate-user"])
   class b6 endstep
   c5 -- "choice_email && validateEmail(choice_email)" --> b6
   b7(["replace → authenticate-user"])
   class b7 endstep
   c5 -- "validatePhone(choice_digits)" --> b7
   b8(["reboot → live-agent-requested"])
   class b8 endstep
   c5 -- "isAgentRequest(user_choice) #124;#124; !!choice_reply && choice_reply.key ===…" --> b8
   b9(["reboot → #123;#123;cargo.authCancelFlow #124;#124; 'contact-support'#125;#125;"])
   class b9 endstep
   c5 -- "isAnswer(user_choice, 'exit') && String(user_choice #124;#124; '').trim().spl…" --> b9
   b10(["replace → otp-text-undeliverable"])
   class b10 endstep
   c5 -- "readInternationalPhone(user_choice)" --> b10
   b11(["replace → authenticate-user"])
   class b11 endstep
   c5 -- "else" --> b11
   classDef endstep fill:#eef,stroke:#669
   classDef toolstep fill:#efe,stroke:#696
   classDef flowstep fill:#fef6e0,stroke:#b80
   classDef inputstep fill:#f3eefc,stroke:#75a
```
<!-- generated:end -->
