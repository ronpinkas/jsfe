# ValidateOtpCode

<!-- generated:start -->
**ValidateOtpCode** · `validate-otp-code` · version 1.0.0 · worker (called by other flows) · steps · shared scope

> Validate a challenge response with explicit bounded retries, alternate-contact handling and tenant callbacks.

- **Parameters:** none
- **Calls:** [contact-support](contact-support.md) (value, by name), {{cargo.authOptions.code_validator}} (call), {{cargo.authOptions.answer_handler}} (call), [get-and-validate-otp-code](get-and-validate-otp-code.md) (replace), [authenticate-user](authenticate-user.md) (replace, retry_flow of generic-retry-with-options, retry_flow, by name), [send-otp-email-too](send-otp-email-too.md) (call), {{otp_cancel}} (reboot), [live-agent-requested](live-agent-requested.md) (reboot), [switch-to-text](switch-to-text.md) (reboot), [resend-otp-code](resend-otp-code.md) (call), [generic-retry-with-options](generic-retry-with-options.md) (replace), [verification-failed](verification-failed.md) (reboot)
- **Tools:** `validate-otp`, `send-whatsapp-invite`
- **Called by:** [get-and-validate-otp-code](get-and-validate-otp-code.md), [generic-retry-with-options](generic-retry-with-options.md)

### Steps

```mermaid
flowchart TD
   START(("start"))
   n0["set auth_retry_code_message, auth_retry_code_message_es, otp_no_phone_mes…"]
   START --> n0
   c1{"case"}
   n0 --> c1
   b2[/"tool: validate-otp"/]
   class b2 toolstep
   c1 -- "!!otp_last_six" --> b2
   b2f["set otp_last_six_ok"]
   b2 -- "fails" --> b2f
   n3["set normalized_otp_code"]
   b2 --> n3
   b2f --> n3
   c1 -- "else" --> n3
   c4{"case"}
   n3 --> c4
   b5[["call #123;#123;cargo.authOptions.code_validator#125;#125;"]]
   class b5 flowstep
   c4 -- "cargo.authOptions && cargo.authOptions.code_validator && String(user_…" --> b5
   n6["set other_account_given, wants_other_account"]
   b5 --> n6
   c4 -- "else" --> n6
   c7{"case"}
   n6 --> c7
   b8[["call #123;#123;cargo.authOptions.answer_handler#125;#125;"]]
   class b8 flowstep
   c7 -- "cargo.authOptions && cargo.authOptions.answer_handler && normalized_o…" --> b8
   n9["set otp_where, otp_where_es"]
   b8 --> n9
   c7 -- "else" --> n9
   c10{"case"}
   n9 --> c10
   b11[/"tool: validate-otp"/]
   class b11 toolstep
   c10 -- "normalized_otp_code.length === 6 && answer_key !== 'another_account' …" --> b11
   b11f(["replace → get-and-validate-otp-code"])
   class b11f endstep
   b11 -- "fails" --> b11f
   b12(["replace → authenticate-user"])
   class b12 endstep
   c10 -- "wants_other_account" --> b12
   b13[["call send-otp-email-too"]]
   class b13 flowstep
   c10 -- "email_too && normalized_otp_code.length !== 6 && (matchesChoice(user_…" --> b13
   b14(["replace → authenticate-user"])
   class b14 endstep
   c10 -- "!!cargo.otp_cell_number && normalized_otp_code.length !== 6 && matche…" --> b14
   b15(["reboot → #123;#123;otp_cancel#125;#125;"])
   class b15 endstep
   c10 -- "isExitRequest(user_choice)" --> b15
   b16(["reboot → live-agent-requested"])
   class b16 endstep
   c10 -- "isAgentRequest(user_choice)" --> b16
   b17(["reboot → switch-to-text"])
   class b17 endstep
   c10 -- "isAnswer(user_choice,'text')" --> b17
   b18[["call resend-otp-code"]]
   class b18 flowstep
   c10 -- "matchesChoice(user_choice,otp_phrases.resend)" --> b18
   b19["say: #123;#123;otp_where#125;#125;"]
   c10 -- "matchesChoice(user_choice,otp_phrases.cannot_find)" --> b19
   b20["say: #123;#123;otp_where#125;#125;"]
   c10 -- "matchesChoice(user_choice,otp_phrases.another_way)" --> b20
   b21["say: No problem. Say TEXT and I'll continue with you by message …"]
   c10 -- "matchesChoice(user_choice,otp_phrases.later)" --> b21
   b22["say: I was expecting a 6-digit code. Let's try again."]
   c10 -- "normalized_otp_code.length #gt; 0 && Number(cargo.otpFormatMisses #124;#124; 0)#lt;2" --> b22
   b23(["replace → generic-retry-with-options"])
   class b23 endstep
   c10 -- "matchesChoice(user_choice,otp_phrases.noPhone) #124;#124; (function otpPhoneU…" --> b23
   b24["set no_code_given"]
   c10 -- "else" --> b24
   n25["set otp_reply, otp_offers"]
   c10 -- "otp_last_six_ok === true" --> n25
   b11 --> n25
   b13 --> n25
   b18 --> n25
   b19 --> n25
   b20 --> n25
   b21 --> n25
   c10 -- "answer_key === 'code_notice'" --> n25
   b22 --> n25
   c10 -- "normalized_otp_code.length #gt; 0" --> n25
   b24 --> n25
   c26{"case"}
   n25 --> c26
   b27(["dispatch: intent detection"])
   class b27 endstep
   c26 -- "no_code_given" --> b27
   n28["set otp_where, otp_where_es, no_code_given"]
   c26 -- "else" --> n28
   c29{"case"}
   n28 --> c29
   b30[["call send-otp-email-too"]]
   class b30 flowstep
   c29 -- "!no_code_given && email_too && otp_reply && ['email','resend','cannot…" --> b30
   b31(["replace → authenticate-user"])
   class b31 endstep
   c29 -- "!no_code_given && otp_reply && otp_reply.key === 'email'" --> b31
   b32(["replace → authenticate-user"])
   class b32 endstep
   c29 -- "!no_code_given && otp_reply && otp_reply.key === 'another_account'" --> b32
   b33["say: #123;#123;otp_where#125;#125;"]
   c29 -- "!no_code_given && otp_reply && (otp_reply.key === 'where' #124;#124; otp_repl…" --> b33
   b34["say: #123;#123;otp_where#125;#125;"]
   c29 -- "!no_code_given && otp_reply && otp_reply.key === 'another_way'" --> b34
   b35["say: Go ahead. Read me the six digits when you have them."]
   c29 -- "!no_code_given && otp_reply && otp_reply.key === 'has_code'" --> b35
   b36[["call resend-otp-code"]]
   class b36 flowstep
   c29 -- "!no_code_given && otp_reply && otp_reply.key === 'resend'" --> b36
   b37(["replace → generic-retry-with-options"])
   class b37 endstep
   c29 -- "!no_code_given && otp_reply && otp_reply.key === 'no_phone'" --> b37
   b38["say: I understand. We still need to secure access to your accoun…"]
   c29 -- "!no_code_given && otp_reply && otp_reply.key === 'no_other_account'" --> b38
   b39(["reboot → live-agent-requested"])
   class b39 endstep
   c29 -- "!no_code_given && otp_reply && otp_reply.key === '__agent'" --> b39
   n40["set noop"]
   b30 --> n40
   b33 --> n40
   b34 --> n40
   b35 --> n40
   b36 --> n40
   b38 --> n40
   c29 -- "else" --> n40
   c41{"case"}
   n40 --> c41
   b42(["reboot → verification-failed"])
   class b42 endstep
   c41 -- "no_code_given && cargo.otpWordMisses #gt;= 6" --> b42
   c43{"case"}
   c41 -- "else" --> c43
   b44["say: Understood. First we need to finish verifying your identity…"]
   c43 -- "no_code_given && otp_reply && String(otp_reply.key #124;#124; '').indexOf('us…" --> b44
   c45{"case"}
   b44 --> c45
   c43 -- "else" --> c45
   b46["say: Let me explain. I sent you a message with a six-digit code …"]
   c45 -- "no_code_given && !(no_code_given && otp_reply && String(otp_reply.key…" --> b46
   n47["set noop"]
   b46 --> n47
   c45 -- "else" --> n47
   c48{"case"}
   n47 --> c48
   b49(["reboot → verification-failed"])
   class b49 endstep
   c48 -- "normalized_otp_code.length !== 6 && cargo.otpFormatMisses #gt;= 3" --> b49
   c50{"case"}
   c48 -- "else" --> c50
   b51(["replace → get-and-validate-otp-code"])
   class b51 endstep
   c50 -- "normalized_otp_code.length !== 6" --> b51
   n52["set noop"]
   c50 -- "else" --> n52
   c53{"case"}
   n52 --> c53
   c54{"case"}
   c53 -- "!cargo.otpVerified && cargo.otpFailure === 'mismatch' && cargo.otpMis…" --> c54
   c53 -- "else" --> c54
   b55[["call resend-otp-code"]]
   class b55 flowstep
   c54 -- "cargo.otpFailure === 'expired' #124;#124; cargo.otpFailure === 'missing'" --> b55
   b56(["reboot → verification-failed"])
   class b56 endstep
   c54 -- "cargo.otpFailure === 'mismatch' && cargo.otpMismatches #gt;= 3" --> b56
   b57["say: That code didn't match. Let's try again."]
   c54 -- "else" --> b57
   n58["set invite_text"]
   c54 -- "cargo.otpVerified === true" --> n58
   b55 --> n58
   b57 --> n58
   c59{"case"}
   n58 --> c59
   b60[/"tool: send-whatsapp-invite"/]
   class b60 toolstep
   c59 -- "!cargo.otpVerified && cargo.otpFailure === 'mismatch'" --> b60
   b60f["set whatsapp_invite_sent"]
   b60 -- "fails" --> b60f
   c61{"case"}
   b60 --> c61
   b60f --> c61
   c59 -- "else" --> c61
   b62["say: I texted you a WhatsApp link so you can try again on WhatsA…"]
   c61 -- "whatsapp_invite_sent === true" --> b62
   c63{"case"}
   b62 --> c63
   c61 -- "else" --> c63
   b64(["replace → get-and-validate-otp-code"])
   class b64 endstep
   c63 -- "cargo.otpVerified !== true" --> b64
   DONE(["end (back to caller)"])
   class DONE endstep
   c63 -- "else" --> DONE
   classDef endstep fill:#eef,stroke:#669
   classDef toolstep fill:#efe,stroke:#696
   classDef flowstep fill:#fef6e0,stroke:#b80
   classDef inputstep fill:#f3eefc,stroke:#75a
```
<!-- generated:end -->
