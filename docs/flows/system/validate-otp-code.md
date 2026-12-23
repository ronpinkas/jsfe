# ValidateOtpCode

<!-- generated:start -->
**ValidateOtpCode** · `validate-otp-code` · version 1.0.0 · worker (called by other flows) · steps · shared scope

> Validate a challenge response with explicit bounded retries, alternate-contact handling and tenant callbacks.

- **Parameters:** none
- **Calls:** [contact-support](contact-support.md) (value, by name), {{cargo.authOptions.code_validator}} (call), {{cargo.authOptions.answer_handler}} (call), [get-and-validate-otp-code](get-and-validate-otp-code.md) (replace), [authenticate-user](authenticate-user.md) (replace, retry_flow of generic-retry-with-options, retry_flow, by name), [send-otp-email-too](send-otp-email-too.md) (call), {{otp_cancel}} (reboot), [live-agent-requested](live-agent-requested.md) (reboot), [switch-to-text](switch-to-text.md) (reboot), [resend-otp-code](resend-otp-code.md) (call), [generic-retry-with-options](generic-retry-with-options.md) (replace), [verification-failed](verification-failed.md) (reboot)
- **Tools:** `validate-otp`, `send-whatsapp-invite`
- **Called by:** [get-and-validate-otp-code](get-and-validate-otp-code.md) (checked_by), [generic-retry-with-options](generic-retry-with-options.md)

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
   b14["say: #123;#123;otp_where#125;#125;"]
   c10 -- "cargo.otpAltSent === true && normalized_otp_code.length !== 6 && pick…" --> b14
   b15(["replace → authenticate-user"])
   class b15 endstep
   c10 -- "!!cargo.otp_cell_number && normalized_otp_code.length !== 6 && pickWh…" --> b15
   b16(["reboot → #123;#123;otp_cancel#125;#125;"])
   class b16 endstep
   c10 -- "isExitRequest(user_choice)" --> b16
   b17(["reboot → live-agent-requested"])
   class b17 endstep
   c10 -- "isAgentRequest(user_choice)" --> b17
   b18(["reboot → switch-to-text"])
   class b18 endstep
   c10 -- "isAnswer(user_choice,'text')" --> b18
   b19[["call resend-otp-code"]]
   class b19 flowstep
   c10 -- "pickWholeChoice(otp_words,[#123;key:'resend',phrases:otp_phrases.resend#125;]…" --> b19
   b20["say: #123;#123;otp_where#125;#125;"]
   c10 -- "pickWholeChoice(otp_words,[#123;key:'cannot_find',phrases:otp_phrases.can…" --> b20
   b21["say: #123;#123;otp_where#125;#125;"]
   c10 -- "pickWholeChoice(otp_words,[#123;key:'another_way',phrases:otp_phrases.ano…" --> b21
   b22["say: No problem. Say TEXT and I'll continue with you by message …"]
   c10 -- "pickWholeChoice(otp_words,[#123;key:'later',phrases:otp_phrases.later#125;]) …" --> b22
   b23["say: I was expecting a 6-digit code. Let's try again."]
   c10 -- "normalized_otp_code.length #gt; 0 && Number(cargo.otpFormatMisses #124;#124; 0)#lt;2" --> b23
   b24(["replace → generic-retry-with-options"])
   class b24 endstep
   c10 -- "pickWholeChoice(otp_words,[#123;key:'noPhone',phrases:otp_phrases.noPhone…" --> b24
   b25["set no_code_given"]
   c10 -- "else" --> b25
   n26["set otp_reply, otp_offers"]
   c10 -- "otp_last_six_ok === true" --> n26
   b11 --> n26
   b13 --> n26
   b14 --> n26
   b19 --> n26
   b20 --> n26
   b21 --> n26
   b22 --> n26
   c10 -- "answer_key === 'code_notice'" --> n26
   b23 --> n26
   c10 -- "normalized_otp_code.length #gt; 0" --> n26
   b25 --> n26
   c27{"case"}
   n26 --> c27
   b28(["dispatch: intent detection"])
   class b28 endstep
   c27 -- "no_code_given" --> b28
   n29["set otp_where, otp_where_es, no_code_given"]
   c27 -- "else" --> n29
   c30{"case"}
   n29 --> c30
   b31[["call send-otp-email-too"]]
   class b31 flowstep
   c30 -- "!no_code_given && email_too && otp_reply && ['email','resend','cannot…" --> b31
   b32["say: #123;#123;otp_where#125;#125;"]
   c30 -- "!no_code_given && otp_reply && otp_reply.key === 'email' && cargo.otp…" --> b32
   b33(["replace → authenticate-user"])
   class b33 endstep
   c30 -- "!no_code_given && otp_reply && otp_reply.key === 'email'" --> b33
   b34(["replace → authenticate-user"])
   class b34 endstep
   c30 -- "!no_code_given && otp_reply && otp_reply.key === 'another_account'" --> b34
   b35["say: #123;#123;otp_where#125;#125;"]
   c30 -- "!no_code_given && otp_reply && (otp_reply.key === 'where' #124;#124; otp_repl…" --> b35
   b36["say: #123;#123;otp_where#125;#125;"]
   c30 -- "!no_code_given && otp_reply && otp_reply.key === 'another_way'" --> b36
   b37["say: Go ahead. Read me the six digits when you have them."]
   c30 -- "!no_code_given && otp_reply && otp_reply.key === 'has_code'" --> b37
   b38[["call resend-otp-code"]]
   class b38 flowstep
   c30 -- "!no_code_given && otp_reply && otp_reply.key === 'resend'" --> b38
   b39(["replace → generic-retry-with-options"])
   class b39 endstep
   c30 -- "!no_code_given && otp_reply && otp_reply.key === 'no_phone'" --> b39
   b40["say: I understand. We still need to secure access to your accoun…"]
   c30 -- "!no_code_given && otp_reply && otp_reply.key === 'no_other_account'" --> b40
   b41["say: No problem. Say TEXT and I'll continue with you by message …"]
   c30 -- "!no_code_given && otp_reply && otp_reply.key === 'later'" --> b41
   b42(["reboot → live-agent-requested"])
   class b42 endstep
   c30 -- "!no_code_given && otp_reply && otp_reply.key === '__agent'" --> b42
   n43["set noop"]
   b31 --> n43
   b32 --> n43
   b35 --> n43
   b36 --> n43
   b37 --> n43
   b38 --> n43
   b40 --> n43
   b41 --> n43
   c30 -- "else" --> n43
   c44{"case"}
   n43 --> c44
   b45(["reboot → verification-failed"])
   class b45 endstep
   c44 -- "no_code_given && cargo.otpWordMisses #gt;= 6" --> b45
   c46{"case"}
   c44 -- "else" --> c46
   b47["say: Understood. First we need to finish verifying your identity…"]
   c46 -- "no_code_given && otp_reply && String(otp_reply.key #124;#124; '').indexOf('us…" --> b47
   c48{"case"}
   b47 --> c48
   c46 -- "else" --> c48
   b49["say: Let me explain. I sent you a message with a six-digit code …"]
   c48 -- "no_code_given && !(no_code_given && otp_reply && String(otp_reply.key…" --> b49
   n50["set noop"]
   b49 --> n50
   c48 -- "else" --> n50
   c51{"case"}
   n50 --> c51
   b52(["reboot → verification-failed"])
   class b52 endstep
   c51 -- "normalized_otp_code.length !== 6 && cargo.otpFormatMisses #gt;= 3" --> b52
   c53{"case"}
   c51 -- "else" --> c53
   b54(["replace → get-and-validate-otp-code"])
   class b54 endstep
   c53 -- "normalized_otp_code.length !== 6" --> b54
   n55["set noop"]
   c53 -- "else" --> n55
   c56{"case"}
   n55 --> c56
   c57{"case"}
   c56 -- "!cargo.otpVerified && cargo.otpFailure === 'mismatch' && cargo.otpMis…" --> c57
   c56 -- "else" --> c57
   b58[["call resend-otp-code"]]
   class b58 flowstep
   c57 -- "cargo.otpFailure === 'expired' #124;#124; cargo.otpFailure === 'missing'" --> b58
   b59(["reboot → verification-failed"])
   class b59 endstep
   c57 -- "cargo.otpFailure === 'mismatch' && cargo.otpMismatches #gt;= 3" --> b59
   b60["say: That code didn't match. Let's try again."]
   c57 -- "else" --> b60
   n61["set invite_text"]
   c57 -- "cargo.otpVerified === true" --> n61
   b58 --> n61
   b60 --> n61
   c62{"case"}
   n61 --> c62
   b63[/"tool: send-whatsapp-invite"/]
   class b63 toolstep
   c62 -- "!cargo.otpVerified && cargo.otpFailure === 'mismatch'" --> b63
   b63f["set whatsapp_invite_sent"]
   b63 -- "fails" --> b63f
   c64{"case"}
   b63 --> c64
   b63f --> c64
   c62 -- "else" --> c64
   b65["say: I texted you a WhatsApp link so you can try again on WhatsA…"]
   c64 -- "whatsapp_invite_sent === true" --> b65
   c66{"case"}
   b65 --> c66
   c64 -- "else" --> c66
   b67(["replace → get-and-validate-otp-code"])
   class b67 endstep
   c66 -- "cargo.otpVerified !== true" --> b67
   DONE(["end (back to caller)"])
   class DONE endstep
   c66 -- "else" --> DONE
   classDef endstep fill:#eef,stroke:#669
   classDef toolstep fill:#efe,stroke:#696
   classDef flowstep fill:#fef6e0,stroke:#b80
   classDef inputstep fill:#f3eefc,stroke:#75a
```
<!-- generated:end -->
