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
   c11{"case"}
   c10 -- "normalized_otp_code.length !== 6 && !!cargo.otp_cell_number && pickWh…" --> c11
   c10 -- "else" --> c11
   b12[/"tool: validate-otp"/]
   class b12 toolstep
   c11 -- "normalized_otp_code.length === 6 && answer_key !== 'another_account' …" --> b12
   b12f(["replace → get-and-validate-otp-code"])
   class b12f endstep
   b12 -- "fails" --> b12f
   b13(["replace → authenticate-user"])
   class b13 endstep
   c11 -- "wants_other_account" --> b13
   b14[["call send-otp-email-too"]]
   class b14 flowstep
   c11 -- "email_too && normalized_otp_code.length !== 6 && (pickWholeChoice(otp…" --> b14
   b15["say: #123;#123;otp_where#125;#125;"]
   c11 -- "cargo.otpAltSent === true && normalized_otp_code.length !== 6 && pick…" --> b15
   b16(["replace → authenticate-user"])
   class b16 endstep
   c11 -- "!!cargo.otp_cell_number && normalized_otp_code.length !== 6 && pickWh…" --> b16
   b17(["reboot → #123;#123;otp_cancel#125;#125;"])
   class b17 endstep
   c11 -- "isExitRequest(user_choice)" --> b17
   b18(["reboot → live-agent-requested"])
   class b18 endstep
   c11 -- "isAgentRequest(user_choice)" --> b18
   b19(["reboot → switch-to-text"])
   class b19 endstep
   c11 -- "isAnswer(user_choice,'text')" --> b19
   b20[["call resend-otp-code"]]
   class b20 flowstep
   c11 -- "pickWholeChoice(otp_words,[#123;key:'resend',phrases:otp_phrases.resend#125;]…" --> b20
   b21["say: #123;#123;otp_where#125;#125;"]
   c11 -- "pickWholeChoice(otp_words,[#123;key:'cannot_find',phrases:otp_phrases.can…" --> b21
   b22["say: #123;#123;otp_where#125;#125;"]
   c11 -- "pickWholeChoice(otp_words,[#123;key:'another_way',phrases:otp_phrases.ano…" --> b22
   b23["say: No problem. Say TEXT and I'll continue with you by message …"]
   c11 -- "pickWholeChoice(otp_words,[#123;key:'later',phrases:otp_phrases.later#125;]) …" --> b23
   b24["say: I was expecting a 6-digit code. Let's try again."]
   c11 -- "normalized_otp_code.length #gt; 0 && Number(cargo.otpFormatMisses #124;#124; 0)#lt;2" --> b24
   b25(["replace → generic-retry-with-options"])
   class b25 endstep
   c11 -- "pickWholeChoice(otp_words,[#123;key:'noPhone',phrases:otp_phrases.noPhone…" --> b25
   b26["set no_code_given"]
   c11 -- "else" --> b26
   n27["set otp_reply, otp_offers"]
   c11 -- "otp_last_six_ok === true" --> n27
   b12 --> n27
   b14 --> n27
   b15 --> n27
   b20 --> n27
   b21 --> n27
   b22 --> n27
   b23 --> n27
   c11 -- "answer_key === 'code_notice'" --> n27
   b24 --> n27
   c11 -- "normalized_otp_code.length #gt; 0" --> n27
   b26 --> n27
   c28{"case"}
   n27 --> c28
   b29(["dispatch: intent detection"])
   class b29 endstep
   c28 -- "no_code_given" --> b29
   n30["set otp_where, otp_where_es, no_code_given"]
   c28 -- "else" --> n30
   c31{"case"}
   n30 --> c31
   c32{"case"}
   c31 -- "!no_code_given && !!cargo.otp_cell_number && otp_reply && otp_reply.k…" --> c32
   c31 -- "else" --> c32
   b33[["call send-otp-email-too"]]
   class b33 flowstep
   c32 -- "!no_code_given && email_too && otp_reply && ['email','resend','cannot…" --> b33
   b34["say: #123;#123;otp_where#125;#125;"]
   c32 -- "!no_code_given && otp_reply && otp_reply.key === 'email' && cargo.otp…" --> b34
   b35(["replace → authenticate-user"])
   class b35 endstep
   c32 -- "!no_code_given && otp_reply && otp_reply.key === 'email'" --> b35
   b36(["replace → authenticate-user"])
   class b36 endstep
   c32 -- "!no_code_given && otp_reply && otp_reply.key === 'another_account'" --> b36
   b37["say: #123;#123;otp_where#125;#125;"]
   c32 -- "!no_code_given && otp_reply && (otp_reply.key === 'where' #124;#124; otp_repl…" --> b37
   b38["say: #123;#123;otp_where#125;#125;"]
   c32 -- "!no_code_given && otp_reply && otp_reply.key === 'another_way'" --> b38
   b39["say: Go ahead. Read me the six digits when you have them."]
   c32 -- "!no_code_given && otp_reply && otp_reply.key === 'has_code'" --> b39
   b40[["call resend-otp-code"]]
   class b40 flowstep
   c32 -- "!no_code_given && otp_reply && otp_reply.key === 'resend'" --> b40
   b41(["reboot → verification-failed"])
   class b41 endstep
   c32 -- "!no_code_given && otp_reply && otp_reply.key === 'no_contact'" --> b41
   b42(["replace → generic-retry-with-options"])
   class b42 endstep
   c32 -- "!no_code_given && otp_reply && otp_reply.key === 'no_phone'" --> b42
   b43["say: I understand. We still need to secure access to your accoun…"]
   c32 -- "!no_code_given && otp_reply && otp_reply.key === 'no_other_account'" --> b43
   b44["say: No problem. Say TEXT and I'll continue with you by message …"]
   c32 -- "!no_code_given && otp_reply && otp_reply.key === 'later'" --> b44
   b45(["reboot → live-agent-requested"])
   class b45 endstep
   c32 -- "!no_code_given && otp_reply && otp_reply.key === '__agent'" --> b45
   n46["set noop"]
   b33 --> n46
   b34 --> n46
   b37 --> n46
   b38 --> n46
   b39 --> n46
   b40 --> n46
   b43 --> n46
   b44 --> n46
   c32 -- "else" --> n46
   c47{"case"}
   n46 --> c47
   b48(["reboot → verification-failed"])
   class b48 endstep
   c47 -- "no_code_given && cargo.otpWordMisses #gt;= 6" --> b48
   c49{"case"}
   c47 -- "else" --> c49
   b50["say: Understood. First we need to finish verifying your identity…"]
   c49 -- "no_code_given && otp_reply && String(otp_reply.key #124;#124; '').indexOf('us…" --> b50
   c51{"case"}
   b50 --> c51
   c49 -- "else" --> c51
   b52["say: Let me explain. I sent you a message with a six-digit code …"]
   c51 -- "no_code_given && !(no_code_given && otp_reply && String(otp_reply.key…" --> b52
   n53["set noop"]
   b52 --> n53
   c51 -- "else" --> n53
   c54{"case"}
   n53 --> c54
   b55(["reboot → verification-failed"])
   class b55 endstep
   c54 -- "normalized_otp_code.length !== 6 && cargo.otpFormatMisses #gt;= 3" --> b55
   c56{"case"}
   c54 -- "else" --> c56
   b57(["replace → get-and-validate-otp-code"])
   class b57 endstep
   c56 -- "normalized_otp_code.length !== 6" --> b57
   n58["set noop"]
   c56 -- "else" --> n58
   c59{"case"}
   n58 --> c59
   c60{"case"}
   c59 -- "!cargo.otpVerified && cargo.otpFailure === 'mismatch' && cargo.otpMis…" --> c60
   c59 -- "else" --> c60
   b61[["call resend-otp-code"]]
   class b61 flowstep
   c60 -- "cargo.otpFailure === 'expired' #124;#124; cargo.otpFailure === 'missing'" --> b61
   b62(["reboot → verification-failed"])
   class b62 endstep
   c60 -- "cargo.otpFailure === 'mismatch' && cargo.otpMismatches #gt;= 3" --> b62
   b63["say: That code didn't match. Let's try again."]
   c60 -- "else" --> b63
   n64["set invite_text"]
   c60 -- "cargo.otpVerified === true" --> n64
   b61 --> n64
   b63 --> n64
   c65{"case"}
   n64 --> c65
   b66[/"tool: send-whatsapp-invite"/]
   class b66 toolstep
   c65 -- "!cargo.otpVerified && cargo.otpFailure === 'mismatch'" --> b66
   b66f["set whatsapp_invite_sent"]
   b66 -- "fails" --> b66f
   c67{"case"}
   b66 --> c67
   b66f --> c67
   c65 -- "else" --> c67
   b68["say: I texted you a WhatsApp link so you can try again on WhatsA…"]
   c67 -- "whatsapp_invite_sent === true" --> b68
   c69{"case"}
   b68 --> c69
   c67 -- "else" --> c69
   b70(["replace → get-and-validate-otp-code"])
   class b70 endstep
   c69 -- "cargo.otpVerified !== true" --> b70
   DONE(["end (back to caller)"])
   class DONE endstep
   c69 -- "else" --> DONE
   classDef endstep fill:#eef,stroke:#669
   classDef toolstep fill:#efe,stroke:#696
   classDef flowstep fill:#fef6e0,stroke:#b80
   classDef inputstep fill:#f3eefc,stroke:#75a
```
<!-- generated:end -->
