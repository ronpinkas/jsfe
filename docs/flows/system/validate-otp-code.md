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
   n6["set other_account_given, otp_words, wants_other_account"]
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
   c10 -- "email_too && normalized_otp_code.length !== 6 && (pickWholeChoice(otp…" --> b13
   b14(["replace → authenticate-user"])
   class b14 endstep
   c10 -- "!!cargo.otp_cell_number && normalized_otp_code.length !== 6 && pickWh…" --> b14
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
   c10 -- "pickWholeChoice(otp_words,[#123;key:'resend',phrases:otp_phrases.resend#125;]…" --> b18
   b19["say: #123;#123;otp_where#125;#125;"]
   c10 -- "pickWholeChoice(otp_words,[#123;key:'cannot_find',phrases:otp_phrases.can…" --> b19
   b20["say: #123;#123;otp_where#125;#125;"]
   c10 -- "pickWholeChoice(otp_words,[#123;key:'another_way',phrases:otp_phrases.ano…" --> b20
   b21["say: No problem. Say TEXT and I'll continue with you by message …"]
   c10 -- "pickWholeChoice(otp_words,[#123;key:'later',phrases:otp_phrases.later#125;]) …" --> b21
   b22["say: I was expecting a 6-digit code. Let's try again."]
   c10 -- "normalized_otp_code.length #gt; 0 && Number(cargo.otpFormatMisses #124;#124; 0)#lt;2" --> b22
   b23(["replace → generic-retry-with-options"])
   class b23 endstep
   c10 -- "pickWholeChoice(otp_words,[#123;key:'noPhone',phrases:otp_phrases.noPhone…" --> b23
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
   b31["say: #123;#123;otp_where#125;#125;"]
   c29 -- "!no_code_given && otp_reply && otp_reply.key === 'email' && cargo.otp…" --> b31
   b32(["replace → authenticate-user"])
   class b32 endstep
   c29 -- "!no_code_given && otp_reply && otp_reply.key === 'email'" --> b32
   b33(["replace → authenticate-user"])
   class b33 endstep
   c29 -- "!no_code_given && otp_reply && otp_reply.key === 'another_account'" --> b33
   b34["say: #123;#123;otp_where#125;#125;"]
   c29 -- "!no_code_given && otp_reply && (otp_reply.key === 'where' #124;#124; otp_repl…" --> b34
   b35["say: #123;#123;otp_where#125;#125;"]
   c29 -- "!no_code_given && otp_reply && otp_reply.key === 'another_way'" --> b35
   b36["say: Go ahead. Read me the six digits when you have them."]
   c29 -- "!no_code_given && otp_reply && otp_reply.key === 'has_code'" --> b36
   b37[["call resend-otp-code"]]
   class b37 flowstep
   c29 -- "!no_code_given && otp_reply && otp_reply.key === 'resend'" --> b37
   b38(["replace → generic-retry-with-options"])
   class b38 endstep
   c29 -- "!no_code_given && otp_reply && otp_reply.key === 'no_phone'" --> b38
   b39["say: I understand. We still need to secure access to your accoun…"]
   c29 -- "!no_code_given && otp_reply && otp_reply.key === 'no_other_account'" --> b39
   b40["say: No problem. Say TEXT and I'll continue with you by message …"]
   c29 -- "!no_code_given && otp_reply && otp_reply.key === 'later'" --> b40
   b41(["reboot → live-agent-requested"])
   class b41 endstep
   c29 -- "!no_code_given && otp_reply && otp_reply.key === '__agent'" --> b41
   n42["set noop"]
   b30 --> n42
   b31 --> n42
   b34 --> n42
   b35 --> n42
   b36 --> n42
   b37 --> n42
   b39 --> n42
   b40 --> n42
   c29 -- "else" --> n42
   c43{"case"}
   n42 --> c43
   b44(["reboot → verification-failed"])
   class b44 endstep
   c43 -- "no_code_given && cargo.otpWordMisses #gt;= 6" --> b44
   c45{"case"}
   c43 -- "else" --> c45
   b46["say: Understood. First we need to finish verifying your identity…"]
   c45 -- "no_code_given && otp_reply && String(otp_reply.key #124;#124; '').indexOf('us…" --> b46
   c47{"case"}
   b46 --> c47
   c45 -- "else" --> c47
   b48["say: Let me explain. I sent you a message with a six-digit code …"]
   c47 -- "no_code_given && !(no_code_given && otp_reply && String(otp_reply.key…" --> b48
   n49["set noop"]
   b48 --> n49
   c47 -- "else" --> n49
   c50{"case"}
   n49 --> c50
   b51(["reboot → verification-failed"])
   class b51 endstep
   c50 -- "normalized_otp_code.length !== 6 && cargo.otpFormatMisses #gt;= 3" --> b51
   c52{"case"}
   c50 -- "else" --> c52
   b53(["replace → get-and-validate-otp-code"])
   class b53 endstep
   c52 -- "normalized_otp_code.length !== 6" --> b53
   n54["set noop"]
   c52 -- "else" --> n54
   c55{"case"}
   n54 --> c55
   c56{"case"}
   c55 -- "!cargo.otpVerified && cargo.otpFailure === 'mismatch' && cargo.otpMis…" --> c56
   c55 -- "else" --> c56
   b57[["call resend-otp-code"]]
   class b57 flowstep
   c56 -- "cargo.otpFailure === 'expired' #124;#124; cargo.otpFailure === 'missing'" --> b57
   b58(["reboot → verification-failed"])
   class b58 endstep
   c56 -- "cargo.otpFailure === 'mismatch' && cargo.otpMismatches #gt;= 3" --> b58
   b59["say: That code didn't match. Let's try again."]
   c56 -- "else" --> b59
   n60["set invite_text"]
   c56 -- "cargo.otpVerified === true" --> n60
   b57 --> n60
   b59 --> n60
   c61{"case"}
   n60 --> c61
   b62[/"tool: send-whatsapp-invite"/]
   class b62 toolstep
   c61 -- "!cargo.otpVerified && cargo.otpFailure === 'mismatch'" --> b62
   b62f["set whatsapp_invite_sent"]
   b62 -- "fails" --> b62f
   c63{"case"}
   b62 --> c63
   b62f --> c63
   c61 -- "else" --> c63
   b64["say: I texted you a WhatsApp link so you can try again on WhatsA…"]
   c63 -- "whatsapp_invite_sent === true" --> b64
   c65{"case"}
   b64 --> c65
   c63 -- "else" --> c65
   b66(["replace → get-and-validate-otp-code"])
   class b66 endstep
   c65 -- "cargo.otpVerified !== true" --> b66
   DONE(["end (back to caller)"])
   class DONE endstep
   c65 -- "else" --> DONE
   classDef endstep fill:#eef,stroke:#669
   classDef toolstep fill:#efe,stroke:#696
   classDef flowstep fill:#fef6e0,stroke:#b80
   classDef inputstep fill:#f3eefc,stroke:#75a
```
<!-- generated:end -->
